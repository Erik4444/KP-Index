import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from kp.client import fetch_merged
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Pre-warm cache so the first web request is not cold
    try:
        await fetch_merged(days_back=7)
    except Exception:
        pass
    yield


app = FastAPI(
    title="Kp Index Monitor",
    description="Geomagnetic Kp index from GFZ Potsdam (CC BY 4.0), gaps filled with NOAA SWPC estimates.",
    lifespan=lifespan,
)


@app.middleware("http")
async def revalidate_page_and_assets(request: Request, call_next):
    response = await call_next(request)
    if not request.url.path.startswith("/api/"):
        # Browsers revalidate via ETag (cheap 304s), so a deploy never mixes old and new files
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


# --- API routes (must be defined BEFORE the static file mount) ---


@app.get("/api/kp/current")
async def get_current():
    """Most recent Kp value with activity level, NOAA G-scale and an aurora hint for Germany."""
    try:
        data = await fetch_merged(days_back=2)
    except Exception as e:
        log.error("fetch_merged failed: %s", e, exc_info=True)
        raise HTTPException(status_code=503, detail=str(e))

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
    try:
        data = await fetch_merged(days_back=days)
    except Exception as e:
        log.error("fetch_merged failed: %s", e, exc_info=True)
        raise HTTPException(status_code=503, detail=str(e))

    return {
        "readings": [
            {
                "timestamp": r.timestamp.isoformat(),
                "kp": r.kp,
                "source": r.source,
                "status": r.status,
                "color": kp_to_color(r.kp),
            }
            for r in data.readings
        ],
        "fetched_at": data.fetched_at.isoformat(),
        "count": len(data.readings),
    }


# --- Static files and page fallback (must come AFTER API routes) ---

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
async def serve_page(full_path: str):
    """Serve the dashboard for every path outside the API."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(STATIC_DIR / "index.html")
