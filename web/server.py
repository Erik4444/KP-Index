import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from kp.client import (
    fetch_archive,
    fetch_hp30,
    fetch_merged,
    fetch_noaa_forecast,
    fetch_ovation,
    fetch_solar_flux,
    fetch_solar_wind,
    fetch_swarm_oval,
)
from kp.models import (
    kp_class,
    kp_to_aurora_text,
    kp_to_color,
    kp_to_g_scale,
    kp_to_storm_label,
    kp_to_thirds,
)

log = logging.getLogger("kp.server")

STATIC_DIR = Path(__file__).parent / "static"
KP_INTERVAL = timedelta(hours=3)
ARCHIVE_START = date(1932, 1, 1)  # first day of the Kp series


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Pre-warm the caches so the first page view is not cold; failures surface on request
    await asyncio.gather(
        fetch_merged(days_back=7), fetch_noaa_forecast(), fetch_solar_wind(), fetch_ovation(), fetch_solar_flux(),
        return_exceptions=True,
    )
    yield


app = FastAPI(
    title="Kp Index Monitor",
    description=(
        "Geomagnetic Kp and Hp30 from GFZ Potsdam (CC BY 4.0), gaps filled with NOAA SWPC "
        "estimates, plus NOAA's Kp forecast and real-time solar wind at L1."
    ),
    lifespan=lifespan,
)
# The aurora map and the history endpoints return tens of KB of JSON
app.add_middleware(GZipMiddleware, minimum_size=1024)


async def _load(fetch, *args):
    """Run a fetcher and turn any upstream failure into a 503."""
    try:
        return await fetch(*args)
    except Exception as e:
        log.error("%s failed: %s", fetch.__name__, e, exc_info=True)
        raise HTTPException(status_code=503, detail=str(e))


@app.middleware("http")
async def revalidate_page_and_assets(request: Request, call_next):
    response = await call_next(request)
    if not request.url.path.startswith("/api/"):
        # Browsers revalidate via ETag (cheap 304s), so a deploy never mixes old and new files
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


# --- API routes (must be defined BEFORE the static file mount) ---


def _kp_rows(readings) -> list[dict]:
    return [
        {
            "timestamp": r.timestamp.isoformat(),
            "kp": r.kp,
            "source": r.source,
            "status": r.status,
            "color": kp_to_color(r.kp),
        }
        for r in readings
    ]


@app.get("/api/kp/current")
async def get_current():
    """Most recent Kp value with activity level, NOAA G-scale and an aurora hint for Germany."""
    data = await _load(fetch_merged, 2)
    if not data.readings:
        raise HTTPException(status_code=404, detail="No data available")

    latest = data.readings[-1]
    return {
        "kp": latest.kp,
        "kp_label": kp_to_thirds(latest.kp),
        "level": kp_class(latest.kp),
        "g_scale": kp_to_g_scale(latest.kp),
        "timestamp": latest.timestamp.isoformat(),
        "source": latest.source,
        "status": latest.status,
        "color": kp_to_color(latest.kp),
        "storm_label": kp_to_storm_label(latest.kp),
        "aurora_visibility": kp_to_aurora_text(latest.kp),
        "fetched_at": data.fetched_at.isoformat(),
    }


@app.get("/api/kp/history")
async def get_history(days: int = 7):
    """Kp readings of the last 1–30 days, one per 3-hour interval."""
    days = min(max(days, 1), 30)
    data = await _load(fetch_merged, days)
    return {
        "readings": _kp_rows(data.readings),
        "fetched_at": data.fetched_at.isoformat(),
        "count": len(data.readings),
    }


@app.get("/api/kp/archive")
async def get_archive(
    start: date = Query(description="First day, YYYY-MM-DD, from 1932-01-01"),
    days: int = Query(4, ge=1, le=14),
):
    """Kp and Hp30 from GFZ for `days` days from `start`, e.g. for past storms (Hp30 only since 1985)."""
    if not ARCHIVE_START <= start <= datetime.now(timezone.utc).date():
        raise HTTPException(status_code=422, detail=f"start must lie between {ARCHIVE_START} and today")
    kp, hp30 = await _load(fetch_archive, start, days)
    return {
        "readings": _kp_rows(kp.readings),
        "hp30": [{"timestamp": v.timestamp.isoformat(), "hp30": v.value} for v in hp30.values],
        "fetched_at": kp.fetched_at.isoformat(),
    }


@app.get("/api/kp/forecast")
async def get_forecast():
    """NOAA SWPC's Kp forecast for the coming days, one value per 3-hour interval."""
    data = await _load(fetch_noaa_forecast)
    now = datetime.now(timezone.utc)
    upcoming = [r for r in data.readings if r.timestamp + KP_INTERVAL > now]
    return {
        "readings": [
            {
                "timestamp": r.timestamp.isoformat(),
                "kp": r.kp,
                "g_scale": kp_to_g_scale(r.kp),
                "color": kp_to_color(r.kp),
            }
            for r in upcoming
        ],
        "fetched_at": data.fetched_at.isoformat(),
        "count": len(upcoming),
    }


@app.get("/api/hp30/history")
async def get_hp30_history(days: int = 7):
    """GFZ Hp30 values of the last 1–30 days, one per 30-minute interval (open-ended above 9)."""
    days = min(max(days, 1), 30)
    data = await _load(fetch_hp30, days)
    return {
        "readings": [{"timestamp": v.timestamp.isoformat(), "hp30": v.value} for v in data.values],
        "fetched_at": data.fetched_at.isoformat(),
        "count": len(data.values),
    }


@app.get("/api/solar-wind")
async def get_solar_wind():
    """Solar wind at L1 over the last 6 hours: 5-minute means of NOAA's real-time data."""
    data = await _load(fetch_solar_wind)
    if not data.samples:
        raise HTTPException(status_code=404, detail="No solar wind data available")
    return {
        "source": data.source,
        "samples": [s.model_dump(mode="json") for s in data.samples],
        "fetched_at": data.fetched_at.isoformat(),
    }


@app.get("/api/aurora/oval")
async def get_aurora_oval():
    """NOAA OVATION model for the northern hemisphere: aurora probability per 1° cell, about an hour ahead."""
    data = await _load(fetch_ovation)
    return {
        "observed_at": data.observed_at.isoformat(),
        "forecast_for": data.forecast_for.isoformat(),
        "points": data.points,
        "fetched_at": data.fetched_at.isoformat(),
    }



@app.get("/api/solar-flux")
async def get_solar_flux():
    """Daily solar radio flux F10.7 in sfu since September 2019 (GFZ, latest days from NOAA)
    and NOAA's 27-day outlook of F10.7, planetary A index and largest Kp."""
    return await _load(fetch_solar_flux)


# Swarm data stay out of the public API docs: ESA's terms allow passing them on only
# to users who accept the terms themselves, so the endpoint just feeds the page
@app.get("/api/swarm/oval", include_in_schema=False)
async def get_swarm_oval():
    """Equatorward edges of the northern auroral oval measured by ESA's Swarm satellites."""
    data = await _load(fetch_swarm_oval)
    return {
        "points": [p.model_dump(mode="json") for p in data.points],
        "data_until": {sat: t.isoformat() for sat, t in data.data_until.items()},
        "fetched_at": data.fetched_at.isoformat(),
    }


# --- Static files and page fallback (must come AFTER API routes) ---

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
async def serve_page(full_path: str):
    """Serve the dashboard for every path outside the API."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(STATIC_DIR / "index.html")
