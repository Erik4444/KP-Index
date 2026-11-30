import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import fmean

import httpx

from .cache import forecast_cache, gfz_cache, noaa_cache, solar_wind_cache
from .models import IndexSeries, IndexValue, KpReading, KpResponse, SolarWind, SolarWindSample

log = logging.getLogger("kp.client")

GFZ_URL = "https://kp.gfz.de/app/json/"
NOAA_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_FORECAST_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json"
RTSW_WIND_URL = "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"
RTSW_MAG_URL = "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"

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
    start = end - timedelta(days=days_back)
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
    statuses = data.get("status") or [None] * len(data["datetime"])
    readings: list[KpReading] = []
    for ts, kp_val, status in zip(data["datetime"], data["Kp"], statuses):
        try:
            kp = float(kp_val)
            timestamp = _parse_time(ts)
        except (ValueError, TypeError, AttributeError):
            continue
        if kp < 0:
            continue
        readings.append(KpReading(timestamp=timestamp, kp=kp, source="gfz", status=status))

    result = KpResponse(readings=readings, fetched_at=datetime.now(timezone.utc))
    gfz_cache.set(cache_key, result)
    return result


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
    values: list[IndexValue] = []
    for ts, value in zip(data["datetime"], data["Hp30"]):
        try:
            item = IndexValue(timestamp=_parse_time(ts), value=float(value))
        except (ValueError, TypeError, AttributeError):
            continue
        if item.value >= 0:
            values.append(item)

    result = IndexSeries(values=values, fetched_at=datetime.now(timezone.utc))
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
