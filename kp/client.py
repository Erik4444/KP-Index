import asyncio
import logging
from datetime import datetime, timedelta, timezone

import httpx

from .cache import gfz_cache, noaa_cache
from .models import KpReading, KpResponse

log = logging.getLogger("kp.client")

GFZ_URL = "https://kp.gfz.de/app/json/"
NOAA_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"

_client: httpx.AsyncClient | None = None


async def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=15.0)
    return _client


async def fetch_gfz(days_back: int = 7) -> KpResponse:
    """Fetch Kp from GFZ Potsdam, definitive and preliminary values (no auth required)."""
    cache_key = f"gfz_{days_back}"
    cached = gfz_cache.get(cache_key)
    if cached:
        return cached

    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days_back)
    params = {
        "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "index": "Kp",
    }
    client = await _get_client()
    response = await client.get(GFZ_URL, params=params)
    response.raise_for_status()
    data = response.json()

    statuses = data.get("status") or [None] * len(data["datetime"])
    readings: list[KpReading] = []
    for ts, kp_val, status in zip(data["datetime"], data["Kp"], statuses):
        try:
            kp = float(kp_val)
            timestamp = datetime.fromisoformat(ts.replace("Z", "+00:00"))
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
            timestamp = datetime.fromisoformat(time_tag)
        except (KeyError, IndexError, ValueError, TypeError):
            continue  # header row or malformed entry
        if kp < 0:  # NOAA uses -1 for missing data
            continue
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)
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
