from datetime import date, datetime
from math import floor

from pydantic import BaseModel


class KpReading(BaseModel):
    timestamp: datetime  # start of the 3-hour interval, UTC
    kp: float
    source: str  # "gfz" or "noaa"
    # GFZ: "def" (definitive) or "pre" (preliminary); NOAA: "estimated" or "predicted" (forecast)
    status: str | None = None


class KpResponse(BaseModel):
    readings: list[KpReading]
    fetched_at: datetime


class IndexValue(BaseModel):
    timestamp: datetime  # start of the interval, UTC
    value: float


class IndexSeries(BaseModel):
    values: list[IndexValue]
    fetched_at: datetime


class SolarWindSample(BaseModel):
    timestamp: datetime  # start of the averaging bucket, UTC
    speed: float | None = None  # km/s
    density: float | None = None  # protons per cm³
    bz: float | None = None  # nT, GSM coordinates; negative = southward
    bt: float | None = None  # nT, total field strength


class AuroraOval(BaseModel):
    observed_at: datetime  # solar wind measurement the model run is based on
    forecast_for: datetime  # time the map is valid for
    points: list[tuple[int, int, int]]  # (longitude, latitude, probability in %), zeros left out
    fetched_at: datetime


class SwarmBoundary(BaseModel):
    timestamp: datetime
    satellite: str  # "A", "B" or "C"
    lat: float  # geographic
    lon: float
    qd_lat: float  # quasi-dipole (magnetic) latitude
    mlt: float  # magnetic local time in hours


class SwarmOval(BaseModel):
    points: list[SwarmBoundary]  # equatorward edges of the northern oval, oldest first
    data_until: dict[str, datetime]  # newest record per satellite
    fetched_at: datetime


class FluxOutlookDay(BaseModel):
    day: date
    f107: float  # solar radio flux at 10.7 cm in sfu
    ap: int  # planetary A index
    kp_max: int  # largest Kp expected that day


class SolarFlux(BaseModel):
    start: date  # day of values[0]
    values: list[float | None]  # observed F10.7 per day in sfu, None where there is none
    outlook_issued: datetime | None
    outlook: list[FluxOutlookDay]  # NOAA's 27-day outlook
    fetched_at: datetime


class SolarWind(BaseModel):
    source: str | None  # spacecraft NOAA currently relies on, e.g. "SOLAR1"
    samples: list[SolarWindSample]
    fetched_at: datetime


# Indexed by Kp class 0–9. The keys double as CSS classes in the web UI and the TUI.
LEVEL_KEYS = (
    "quiet", "quiet", "quiet", "unsettled", "active",
    "minor", "moderate", "strong", "severe", "extreme",
)

_STORM_LABELS = {
    "quiet": "Quiet",
    "unsettled": "Unsettled",
    "active": "Active",
    "minor": "G1 minor storm",
    "moderate": "G2 moderate storm",
    "strong": "G3 strong storm",
    "severe": "G4 severe storm",
    "extreme": "G5 extreme storm",
}

_AURORA_TEXT = {
    "quiet": "No aurora expected outside the polar regions",
    "unsettled": "No aurora expected outside the polar regions",
    "active": "Aurora in northern Scandinavia and Iceland",
    "minor": "Aurora possible in Scandinavia and Scotland",
    "moderate": "Aurora possible as far as the North Sea and Baltic coasts",
    "strong": "Aurora possible across northern Central Europe",
    "severe": "Aurora possible across most of Central Europe",
    "extreme": "Aurora likely across Central Europe, possibly in southern Europe",
}


def kp_class(kp: float) -> int:
    """Kp class 0–9 as used by the NOAA G-scale.

    Kp comes in thirds, and 5− (4.67), 5o (5.00) and 5+ (5.33) all belong to
    class 5. NOAA counts 9− as G4 ("Kp = 8, including a 9-"), so only 9o is class 9.
    """
    if kp >= 9:
        return 9
    return max(0, min(floor(kp + 0.5), 8))


def kp_to_thirds(kp: float) -> str:
    """Kp in the usual thirds notation: 4.67 → "5−", 5.0 → "5", 5.33 → "5+"."""
    thirds = round(kp * 3)
    whole = (thirds + 1) // 3
    suffix = {-1: "−", 0: "", 1: "+"}[thirds - 3 * whole]
    return f"{whole}{suffix}"


def kp_to_g_scale(kp: float) -> str | None:
    """NOAA geomagnetic storm level ("G1" … "G5"), or None below storm level."""
    level = kp_class(kp)
    return f"G{level - 4}" if level >= 5 else None


def kp_to_color(kp: float) -> str:
    """Level key for a Kp value (used as color class by both web CSS and TUI)."""
    return LEVEL_KEYS[kp_class(kp)]


def kp_to_storm_label(kp: float) -> str:
    """Short activity / storm level label."""
    return _STORM_LABELS[kp_to_color(kp)]


def kp_to_aurora_text(kp: float) -> str:
    """Rough aurora visibility hint for Europe."""
    return _AURORA_TEXT[kp_to_color(kp)]
