import asyncio
import json
import logging
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from statistics import fmean

import httpx

from .cache import archive_cache, flux_cache, forecast_cache, gfz_cache, noaa_cache, ovation_cache, solar_wind_cache, swarm_cache
from .models import (
    AuroraOval,
    FluxOutlookDay,
    IndexSeries,
    IndexValue,
    KpReading,
    KpResponse,
    SolarFlux,
    SolarWind,
    SolarWindSample,
    SwarmBoundary,
    SwarmOval,
)

log = logging.getLogger("kp.client")

GFZ_URL = "https://kp.gfz.de/app/json/"
NOAA_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_FORECAST_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json"
RTSW_WIND_URL = "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"
RTSW_MAG_URL = "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"
OVATION_URL = "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"
NOAA_F107_URL = "https://services.swpc.noaa.gov/json/f107_cm_flux.json"
NOAA_OUTLOOK_URL = "https://services.swpc.noaa.gov/text/27-day-outlook.txt"
# Some months before the solar minimum of December 2019, when ESA's OPS-SAT was launched
F107_START = date(2019, 9, 1)
_MONTHS = {m: i for i, m in enumerate(("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1)}
# ESA Swarm via VirES; the HAPI endpoint needs no token
VIRES_HAPI_URL = "https://vires.services/hapi"
SWARM_SATELLITES = ("A", "B", "C")

_client: httpx.AsyncClient | None = None


async def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=15.0)
    return _client


def _parse_time(value: str) -> datetime:
    timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=timezone.utc)


async def _fetch_gfz_index(index: str, days_back: int) -> dict:
    """Raw JSON of one GFZ index (Kp, Hp30, …) for the last `days_back` days."""
    end = datetime.now(timezone.utc)
    return await _fetch_gfz_range(index, end - timedelta(days=days_back), end)


async def _fetch_gfz_range(index: str, start: datetime, end: datetime) -> dict:
    """Raw JSON of one GFZ index between `start` and `end` (both included)."""
    params = {
        "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "index": index,
    }
    client = await _get_client()
    response = await client.get(GFZ_URL, params=params)
    response.raise_for_status()
    return response.json()


async def fetch_gfz(days_back: int = 7) -> KpResponse:
    """Fetch Kp from GFZ Potsdam, definitive and preliminary values (no auth required)."""
    cache_key = f"gfz_{days_back}"
    cached = gfz_cache.get(cache_key)
    if cached:
        return cached

    data = await _fetch_gfz_index("Kp", days_back)
    result = KpResponse(readings=parse_gfz_kp(data), fetched_at=datetime.now(timezone.utc))
    gfz_cache.set(cache_key, result)
    return result


def parse_gfz_kp(data: dict) -> list[KpReading]:
    """Kp readings from GFZ's JSON, skipping missing (negative) and malformed values."""
    statuses = data.get("status") or [None] * len(data["datetime"])
    readings: list[KpReading] = []
    for ts, kp_val, status in zip(data["datetime"], data["Kp"], statuses):
        try:
            kp = float(kp_val)
            timestamp = _parse_time(ts)
        except (ValueError, TypeError, AttributeError):
            continue
        if kp >= 0:
            readings.append(KpReading(timestamp=timestamp, kp=kp, source="gfz", status=status))
    return readings


def parse_gfz_values(data: dict, index: str) -> list[IndexValue]:
    """Values of another GFZ index (Hp30, …), skipping missing and malformed ones."""
    values: list[IndexValue] = []
    for ts, value in zip(data.get("datetime", []), data.get(index, [])):
        try:
            item = IndexValue(timestamp=_parse_time(ts), value=float(value))
        except (ValueError, TypeError, AttributeError):
            continue
        if item.value >= 0:
            values.append(item)
    return values


def parse_noaa(raw: list) -> list[KpReading]:
    """Parse NOAA's planetary K-index product.

    SWPC currently serves a list of objects ({"time_tag": ..., "Kp": ...}); older
    versions served plain rows behind a header row. Both shapes are accepted.
    """
    readings: list[KpReading] = []
    for row in raw:
        try:
            if isinstance(row, dict):
                time_tag, kp_val = row["time_tag"], row["Kp"]
            else:
                time_tag, kp_val = row[0], row[1]
            kp = float(kp_val)
            timestamp = _parse_time(time_tag)
        except (KeyError, IndexError, ValueError, TypeError, AttributeError):
            continue  # header row or malformed entry
        if kp < 0:  # NOAA uses -1 for missing data
            continue
        readings.append(KpReading(timestamp=timestamp, kp=kp, source="noaa", status="estimated"))
    return readings


async def fetch_noaa_realtime() -> KpResponse:
    """Fetch NOAA SWPC's estimated planetary Kp for roughly the last week (3-hour intervals)."""
    cached = noaa_cache.get("noaa_realtime")
    if cached:
        return cached

    client = await _get_client()
    response = await client.get(NOAA_URL)
    response.raise_for_status()

    result = KpResponse(readings=parse_noaa(response.json()), fetched_at=datetime.now(timezone.utc))
    noaa_cache.set("noaa_realtime", result)
    return result


def _round_to_3h(dt: datetime) -> datetime:
    """Round a datetime down to the nearest 3-hour boundary (UTC)."""
    hour = (dt.hour // 3) * 3
    return dt.replace(hour=hour, minute=0, second=0, microsecond=0)


def merge_readings(gfz: KpResponse | None, noaa: KpResponse | None, since: datetime) -> list[KpReading]:
    """Combine both sources into one series of 3-hour intervals starting at `since`.

    GFZ produces the official Kp, while NOAA's planetary K-index is an estimate
    from a smaller real-time network. GFZ therefore wins wherever both have a
    value; NOAA only fills intervals GFZ has not published (yet).
    """
    slots: dict[datetime, KpReading] = {}
    for result in (noaa, gfz):  # later sources overwrite earlier ones
        if result is None:
            continue
        for reading in result.readings:
            slots[_round_to_3h(reading.timestamp)] = reading
    return sorted((r for slot, r in slots.items() if slot >= since), key=lambda r: r.timestamp)


async def fetch_merged(days_back: int = 7) -> KpResponse:
    """Kp for the last `days_back` days from GFZ, gaps filled from NOAA.

    Works as long as one of the two sources is reachable.
    """
    results = await asyncio.gather(fetch_gfz(days_back), fetch_noaa_realtime(), return_exceptions=True)
    for name, result in zip(("GFZ", "NOAA"), results):
        if isinstance(result, BaseException):
            # One source failing is survivable, but it must not go unnoticed
            log.warning("%s fetch failed: %r", name, result)
    gfz, noaa = (None if isinstance(r, BaseException) else r for r in results)
    if gfz is None and noaa is None:
        raise results[0]  # the GFZ error is usually the more descriptive one

    since = datetime.now(timezone.utc) - timedelta(days=days_back)
    readings = merge_readings(gfz, noaa, since)
    # Report the age of the oldest source in use, not the time of the merge
    fetched_at = min(r.fetched_at for r in (gfz, noaa) if r is not None)
    return KpResponse(readings=readings, fetched_at=fetched_at)


async def fetch_hp30(days_back: int = 7) -> IndexSeries:
    """GFZ's half-hourly Hp30 index for the last `days_back` days."""
    cache_key = f"hp30_{days_back}"
    cached = gfz_cache.get(cache_key)
    if cached:
        return cached

    data = await _fetch_gfz_index("Hp30", days_back)
    result = IndexSeries(values=parse_gfz_values(data, "Hp30"), fetched_at=datetime.now(timezone.utc))
    gfz_cache.set(cache_key, result)
    return result


def parse_noaa_forecast(raw: list) -> list[KpReading]:
    """Predicted intervals from NOAA's Kp forecast product.

    The product repeats the observed and estimated values of the past week as
    well; only rows marked "predicted" are kept. Objects and legacy rows are accepted.
    """
    readings: list[KpReading] = []
    for row in raw:
        try:
            if isinstance(row, dict):
                time_tag, kp_val, kind = row["time_tag"], row["kp"], row["observed"]
            else:
                time_tag, kp_val, kind = row[0], row[1], row[2]
            if kind != "predicted":
                continue
            kp = float(kp_val)
            timestamp = _parse_time(time_tag)
        except (KeyError, IndexError, ValueError, TypeError, AttributeError):
            continue
        if kp >= 0:
            readings.append(KpReading(timestamp=timestamp, kp=kp, source="noaa", status="predicted"))
    return readings


async def fetch_noaa_forecast() -> KpResponse:
    """NOAA SWPC's Kp forecast for the coming days (3-hour intervals)."""
    cached = forecast_cache.get("forecast")
    if cached:
        return cached

    client = await _get_client()
    response = await client.get(NOAA_FORECAST_URL)
    response.raise_for_status()

    result = KpResponse(readings=parse_noaa_forecast(response.json()), fetched_at=datetime.now(timezone.utc))
    forecast_cache.set("forecast", result)
    return result


# Which fields of NOAA's real-time solar wind files end up in a sample
_WIND_FIELDS = {"speed": "proton_speed", "density": "proton_density"}
_MAG_FIELDS = {"bz": "bz_gsm", "bt": "bt"}


def aggregate_solar_wind(
    wind: list, mag: list, since: datetime, bucket_minutes: int = 5
) -> tuple[str | None, list[SolarWindSample]]:
    """Average the operational spacecraft's 1-minute data into buckets.

    NOAA lists every spacecraft at L1; `active` marks the one in operational use
    at that minute. Returns the name of the latest active spacecraft and the
    buckets, oldest first.
    """
    buckets: dict[datetime, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    source, newest = None, None
    for rows, fields in ((wind, _WIND_FIELDS), (mag, _MAG_FIELDS)):
        for row in rows:
            if not isinstance(row, dict) or not row.get("active"):
                continue
            try:
                timestamp = _parse_time(row["time_tag"])
            except (KeyError, ValueError, TypeError, AttributeError):
                continue
            if timestamp < since:
                continue
            slot = timestamp.replace(
                minute=timestamp.minute - timestamp.minute % bucket_minutes, second=0, microsecond=0
            )
            for name, key in fields.items():
                value = row.get(key)
                if isinstance(value, (int, float)) and not isinstance(value, bool):
                    buckets[slot][name].append(float(value))
            if newest is None or timestamp > newest:
                source, newest = row.get("source"), timestamp

    samples = [
        SolarWindSample(timestamp=slot, **{name: round(fmean(v), 2) for name, v in bucket.items() if v})
        for slot, bucket in sorted(buckets.items())
    ]
    return source, samples


async def fetch_solar_wind(hours: int = 6) -> SolarWind:
    """Real-time solar wind at L1 (speed, density, Bz, Bt) for the last `hours` hours."""
    cache_key = f"rtsw_{hours}"
    cached = solar_wind_cache.get(cache_key)
    if cached:
        return cached

    client = await _get_client()
    wind, mag = await asyncio.gather(client.get(RTSW_WIND_URL), client.get(RTSW_MAG_URL))
    wind.raise_for_status()
    mag.raise_for_status()

    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    # A day of 1-minute data from several spacecraft is a few MB of JSON, so parse it off the event loop
    source, samples = await asyncio.to_thread(
        lambda: aggregate_solar_wind(json.loads(wind.content), json.loads(mag.content), since)
    )
    result = SolarWind(source=source, samples=samples, fetched_at=datetime.now(timezone.utc))
    solar_wind_cache.set(cache_key, result)
    return result


def parse_ovation(raw: dict, min_lat: int = 30) -> tuple[datetime, datetime, list[tuple[int, int, int]]]:
    """Northern-hemisphere cells of NOAA's OVATION aurora model with a probability above zero.

    The product is a 1° grid of [longitude, latitude, probability %] for the whole globe.
    """
    points = []
    for cell in raw["coordinates"]:
        try:
            lon, lat, probability = (int(round(float(v))) for v in cell[:3])
        except (TypeError, ValueError):
            continue
        if lat >= min_lat and probability > 0:
            points.append((lon % 360, lat, probability))
    return _parse_time(raw["Observation Time"]), _parse_time(raw["Forecast Time"]), points


async def fetch_ovation() -> AuroraOval:
    """NOAA SWPC's OVATION model: probability of aurora overhead, about an hour ahead."""
    cached = ovation_cache.get("ovation")
    if cached:
        return cached

    client = await _get_client()
    response = await client.get(OVATION_URL)
    response.raise_for_status()

    observed_at, forecast_for, points = await asyncio.to_thread(lambda: parse_ovation(json.loads(response.content)))
    result = AuroraOval(
        observed_at=observed_at, forecast_for=forecast_for, points=points, fetched_at=datetime.now(timezone.utc)
    )
    ovation_cache.set("ovation", result)
    return result


def parse_swarm_boundaries(rows: list, satellite: str) -> list[SwarmBoundary]:
    """Equatorward edges of the northern auroral oval from Swarm's AOB product.

    Rows are [time, Latitude, Longitude, Latitude_QD, MLT_QD, Boundary_Flag];
    flag 1 marks the equatorward boundary, 2 the poleward one.
    """
    points = []
    for row in rows:
        try:
            time_tag, lat, lon, qd_lat, mlt, flag = row[:6]
            if int(flag) != 1 or float(qd_lat) <= 0:
                continue
            points.append(
                SwarmBoundary(
                    timestamp=_parse_time(time_tag),
                    satellite=satellite,
                    lat=round(float(lat), 2),
                    lon=round(float(lon), 2),
                    qd_lat=round(float(qd_lat), 2),
                    mlt=round(float(mlt), 2),
                )
            )
        except (TypeError, ValueError, AttributeError):
            continue
    return points


async def _fetch_swarm_satellite(satellite: str, hours: int) -> tuple[datetime, list[SwarmBoundary]]:
    dataset = f"SW_FAST_AOB{satellite}FAC_2F"
    client = await _get_client()
    info = await client.get(f"{VIRES_HAPI_URL}/info", params={"dataset": dataset})
    info.raise_for_status()
    meta = info.json()
    # VirES rejects a stop time after the newest record, so ask up to exactly that
    stop = _parse_time(meta["stopDate"])
    start = max(_parse_time(meta["startDate"]), stop - timedelta(hours=hours))
    response = await client.get(
        f"{VIRES_HAPI_URL}/data",
        params={
            "dataset": dataset,
            "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "stop": meta["stopDate"],
            "parameters": "Latitude,Longitude,Latitude_QD,MLT_QD,Boundary_Flag",
            "format": "json",
        },
    )
    response.raise_for_status()
    return stop, parse_swarm_boundaries(response.json()["data"], satellite)


async def fetch_swarm_oval(hours: int = 24) -> SwarmOval:
    """Where Swarm A, B and C crossed the equatorward edge of the northern oval.

    FAST (preliminary) processing, a few hours behind real time.
    """
    cache_key = f"swarm_{hours}"
    cached = swarm_cache.get(cache_key)
    if cached:
        return cached

    results = await asyncio.gather(
        *(_fetch_swarm_satellite(sat, hours) for sat in SWARM_SATELLITES), return_exceptions=True
    )
    points: list[SwarmBoundary] = []
    data_until: dict[str, datetime] = {}
    for satellite, result in zip(SWARM_SATELLITES, results):
        if isinstance(result, BaseException):
            log.warning("Swarm %s fetch failed: %r", satellite, result)
            continue
        data_until[satellite], satellite_points = result
        points += satellite_points
    if not data_until:
        raise results[0]

    result = SwarmOval(
        points=sorted(points, key=lambda p: p.timestamp),
        data_until=data_until,
        fetched_at=datetime.now(timezone.utc),
    )
    swarm_cache.set(cache_key, result)
    return result


def parse_27day_outlook(text: str) -> tuple[datetime | None, list[FluxOutlookDay]]:
    """NOAA's 27-day outlook table: F10.7, planetary A index and largest Kp per day.

    Month names are mapped by hand, since strptime's %b depends on the locale.
    """
    issued: datetime | None = None
    days: list[FluxOutlookDay] = []
    for line in text.splitlines():
        parts = line.split()
        try:
            if line.startswith(":Issued:"):  # ":Issued: 2026 Nov 30 0508 UTC"
                year, month, day, hhmm = parts[1:5]
                issued = datetime(int(year), _MONTHS[month], int(day), int(hhmm[:2]), int(hhmm[2:]), tzinfo=timezone.utc)
            elif len(parts) == 6 and parts[0].isdigit():  # "2026 Dec 04     105          25          5"
                days.append(FluxOutlookDay(
                    day=date(int(parts[0]), _MONTHS[parts[1]], int(parts[2])),
                    f107=float(parts[3]), ap=int(parts[4]), kp_max=int(parts[5]),
                ))
        except (KeyError, ValueError, IndexError):
            continue
    return issued, days


def merge_flux(gfz: dict, noaa_rows: list) -> dict[date, float]:
    """Observed F10.7 per day: GFZ's values, and NOAA's for the days GFZ has not published yet.

    Penticton measures three times a day; the noon reading (20 UTC) is the official daily value.
    """
    daily: dict[date, float] = {}
    for ts, value in zip(gfz.get("datetime", []), gfz.get("Fobs", [])):
        try:
            day, flux = _parse_time(ts).date(), float(value)
        except (ValueError, TypeError, AttributeError):
            continue
        if flux > 0:
            daily[day] = flux
    for row in noaa_rows:
        try:
            if row.get("reporting_schedule") != "Noon":
                continue
            day, flux = _parse_time(row["time_tag"]).date(), float(row["flux"])
        except (KeyError, ValueError, TypeError, AttributeError):
            continue
        if flux > 0:
            daily.setdefault(day, flux)
    return daily


async def _get(url: str) -> httpx.Response:
    client = await _get_client()
    response = await client.get(url)
    response.raise_for_status()
    return response


async def fetch_solar_flux() -> SolarFlux:
    """Daily F10.7 since F107_START plus NOAA's 27-day outlook. GFZ is required, NOAA optional."""
    cached = flux_cache.get("flux")
    if cached:
        return cached

    days_back = (datetime.now(timezone.utc).date() - F107_START).days + 1
    gfz, noaa, outlook = await asyncio.gather(
        _fetch_gfz_index("Fobs", days_back), _get(NOAA_F107_URL), _get(NOAA_OUTLOOK_URL),
        return_exceptions=True,
    )
    if isinstance(gfz, Exception):
        raise gfz
    for name, result in (("NOAA F10.7", noaa), ("NOAA 27-day outlook", outlook)):
        if isinstance(result, Exception):
            log.warning("%s unavailable: %s", name, result)

    daily = merge_flux(gfz, [] if isinstance(noaa, Exception) else noaa.json())
    last = max((d for d in daily if d >= F107_START), default=F107_START)
    values = [daily.get(F107_START + timedelta(days=i)) for i in range((last - F107_START).days + 1)]
    issued, days = (None, []) if isinstance(outlook, Exception) else parse_27day_outlook(outlook.text)

    result = SolarFlux(
        start=F107_START, values=values, outlook_issued=issued, outlook=days,
        fetched_at=datetime.now(timezone.utc),
    )
    flux_cache.set("flux", result)
    return result


async def fetch_archive(start: date, days: int) -> tuple[KpResponse, IndexSeries]:
    """Kp and Hp30 from GFZ for `days` days from `start`. Hp30 exists only since 1985."""
    cache_key = f"archive_{start}_{days}"
    cached = archive_cache.get(cache_key)
    if cached:
        return cached

    begin = datetime(start.year, start.month, start.day, tzinfo=timezone.utc)
    end = min(begin + timedelta(days=days), datetime.now(timezone.utc)) - timedelta(seconds=1)
    kp, hp30 = await asyncio.gather(
        _fetch_gfz_range("Kp", begin, end), _fetch_gfz_range("Hp30", begin, end), return_exceptions=True,
    )
    if isinstance(kp, Exception):
        raise kp
    if isinstance(hp30, Exception):
        log.warning("GFZ Hp30 archive unavailable: %s", hp30)

    now = datetime.now(timezone.utc)
    result = (
        KpResponse(readings=parse_gfz_kp(kp), fetched_at=now),
        IndexSeries(values=[] if isinstance(hp30, Exception) else parse_gfz_values(hp30, "Hp30"), fetched_at=now),
    )
    archive_cache.set(cache_key, result)
    return result
