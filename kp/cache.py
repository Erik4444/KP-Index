import time
from typing import Any


class TTLCache:
    def __init__(self, ttl_seconds: int = 300, max_items: int | None = None):
        self._store: dict[str, tuple[Any, float]] = {}
        self._ttl = ttl_seconds
        self._max_items = max_items

    def get(self, key: str) -> Any | None:
        if key in self._store:
            value, expires_at = self._store[key]
            if time.monotonic() < expires_at:
                return value
            del self._store[key]
        return None

    def set(self, key: str, value: Any) -> None:
        if self._max_items and key not in self._store and len(self._store) >= self._max_items:
            # Drop the entry that would expire first
            del self._store[min(self._store, key=lambda k: self._store[k][1])]
        self._store[key] = (value, time.monotonic() + self._ttl)


# Module-level singletons
gfz_cache = TTLCache(ttl_seconds=300)         # Kp and Hp30 from GFZ
noaa_cache = TTLCache(ttl_seconds=180)        # NOAA estimated Kp
forecast_cache = TTLCache(ttl_seconds=900)    # NOAA issues new forecasts only a few times a day
solar_wind_cache = TTLCache(ttl_seconds=180)  # 1-minute data; the page refreshes every 3 minutes
ovation_cache = TTLCache(ttl_seconds=300)     # NOAA runs the aurora model every few minutes
swarm_cache = TTLCache(ttl_seconds=1800)      # Swarm data are hours old; VirES asks for moderate polling
flux_cache = TTLCache(ttl_seconds=3600)       # one F10.7 value per day, the outlook is issued weekly
# Past periods hardly change; bounded because any date since 1932 can be asked for
archive_cache = TTLCache(ttl_seconds=6 * 3600, max_items=256)
