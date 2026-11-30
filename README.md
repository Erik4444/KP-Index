# Aurora Watch – Kp index monitor

Live geomagnetic activity (Kp index) and what it means for aurora visibility in Germany, as a web dashboard and a terminal UI.

**Live:** [kp.eviere.de](https://kp.eviere.de) (English) · [kp.eviere.de/?lang=de](https://kp.eviere.de/?lang=de) (German)

![Dashboard with the current Kp value, a three-day Kp bar chart and the aurora visibility table](docs/screenshot.png)

## Features

- **Current Kp** in the usual thirds notation (e.g. 5−), with its NOAA storm level (G1–G5) and a plain-language aurora hint for Germany.
- **Kp history** from the last 24 hours up to 30 days, coloured by level, with the storm threshold marked. Every bar shows its source and status (GFZ definitive or preliminary, NOAA estimate).
- **Aurora scale**: how far towards the equator the aurora reaches at each level, in geomagnetic latitude after the NOAA Space Weather Scales, plus a rough guide for Germany.
- **JSON API** with interactive docs at `/docs`, and a **terminal UI** built on the same data package.
- No API keys, cookies or tracking. The page refreshes itself every three minutes.

## Data sources

| Source | Provides | Used for |
|---|---|---|
| [GFZ Potsdam](https://kp.gfz.de/en/) | The official Kp index: preliminary values in near real time, definitive values later | Every interval it covers |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/planetary-k-index) | Estimated planetary Kp from a real-time magnetometer network | Intervals GFZ has not published yet, or all of them if GFZ is unreachable |

Readings are aligned to the 3-hour Kp intervals (00–03 UTC, 03–06 UTC, …). Where both sources have a value, GFZ wins.

Kp data © GFZ German Research Centre for Geosciences, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):

- Matzka, J., Bronkalla, O., Tornow, K., Elger, K. and Stolle, C. (2021): *Geomagnetic Kp index.* V. 1.0. GFZ Data Services. https://doi.org/10.5880/Kp.0001
- Matzka, J., Stolle, C., Yamazaki, Y., Bronkalla, O. and Morschhauser, A. (2021): The geomagnetic Kp index and derived indices of geomagnetic activity. *Space Weather*, 19, e2020SW002641. https://doi.org/10.1029/2020SW002641

NOAA SWPC data are freely available public information from the U.S. government. This project is not affiliated with GFZ or NOAA, and its aurora hints are rough guides, not a forecast.

## The Kp scale

Kp condenses the disturbance of Earth's magnetic field, measured at 13 observatories around the globe, into one number per three-hour interval on a quasi-logarithmic scale from 0 to 9. Values come in thirds (5− = 4.67, 5o = 5.00, 5+ = 5.33), and all three count as Kp 5.

| Kp | NOAA storm level | Aurora seen down to¹ | In Germany (47–55° N) |
|---|---|---|---|
| 0–4 | – | auroral zone only | not visible |
| 5 | G1 minor | high latitudes | coast only, low on the northern horizon (camera) |
| 6 | G2 moderate | ≈ 55° | northern Germany, low in the north |
| 7 | G3 strong | ≈ 50° | northern and central Germany |
| 8, 9− | G4 severe | ≈ 45° | most of Germany |
| 9 | G5 extreme | ≈ 40° | all of Germany, possibly overhead |

¹ Typical equatorward extent in geomagnetic latitude, from the [NOAA Space Weather Scales](https://www.swpc.noaa.gov/noaa-scales-explanation). In Central Europe, geomagnetic latitude is a few degrees lower than geographic latitude, so the Germany column is only a rough guide; darkness, clear skies and local substorms matter as much as Kp.

## How it works

```mermaid
flowchart LR
    gfz["GFZ Kp API"] --> client
    noaa["NOAA SWPC<br/>planetary K-index"] --> client
    client["kp/client.py<br/>fetch · cache · merge"] --> server["web/server.py<br/>FastAPI"]
    client --> tui["tui.py<br/>Textual terminal UI"]
    server --> web["web/static<br/>dashboard (Chart.js)"]
```

- `kp/` is shared by both front-ends. `client.py` fetches both sources concurrently with httpx, caches them in memory (GFZ 5 min, NOAA 3 min) and merges them. `models.py` maps Kp to activity levels, NOAA G-scale and labels; the thresholds live only there, and the web page receives the level with every value.
- `web/server.py` serves the JSON API and the static dashboard: plain HTML, CSS and JavaScript with Chart.js, in English and German.
- If one source fails, the other keeps the monitor running. If both fail, the API answers 503 and the page retries.

## Running it locally

Requires Python 3.12 or newer.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Web dashboard**

```bash
python web.py
```

Then open http://localhost:8000 (German: http://localhost:8000/?lang=de). The interactive API docs are at http://localhost:8000/docs.

**Terminal UI**

```bash
python tui.py
```

| Key | Action |
|---|---|
| `r` | Refresh now |
| `1` / `3` / `7` | Show 24 h / 3 days / 7 days |
| `q` | Quit |

![Terminal UI with the current Kp, a seven-day bar chart and a table of recent intervals](docs/tui.png)

**Docker** (web dashboard only)

```bash
docker build -t kp-monitor .
docker run -p 8000:8000 kp-monitor
```

**Tests**

```bash
python -m unittest
```

## API

| Endpoint | Returns |
|---|---|
| `GET /api/kp/current` | Latest Kp value with level, NOAA G-scale and aurora hint |
| `GET /api/kp/history?days=7` | All 3-hour values of the last 1–30 days |

Example response of `/api/kp/current` during a minor storm:

```json
{
  "kp": 4.667,
  "kp_label": "5−",
  "level": 5,
  "g_scale": "G1",
  "timestamp": "2026-11-28T18:00:00+00:00",
  "source": "gfz",
  "status": "pre",
  "color": "minor",
  "storm_label": "G1 minor storm",
  "aurora_visibility": "Aurora possible low on the northern horizon at the coast",
  "fetched_at": "2026-11-28T20:41:07+00:00"
}
```

`timestamp` is the start of the 3-hour interval in UTC. `status` is `def` (definitive) or `pre` (preliminary) for GFZ values and `estimated` for NOAA values. `fetched_at` is when the oldest source in use was fetched.

## Project structure

```
kp/             shared data package (web + TUI)
  client.py     fetches GFZ and NOAA, caches and merges them
  models.py     data models, Kp classes, NOAA G-scale, labels
  cache.py      minimal TTL cache
web/
  server.py     FastAPI app: JSON API and static files
  static/       dashboard (HTML, CSS, JavaScript; English and German)
tests/          unit tests for scale, parser and merge
tui.py          Textual terminal UI
web.py          Uvicorn launcher
Dockerfile      container image for the web dashboard
docs/           screenshots
```

## License

Code: [MIT](LICENSE). Kp data: GFZ German Research Centre for Geosciences, CC BY 4.0 (see [Data sources](#data-sources)).

---

## Deutsch

Aurora Watch zeigt den aktuellen geomagnetischen Kp-Index und was er für Polarlichter in Deutschland bedeutet, als Web-Dashboard und als Terminal-Oberfläche. Die Daten kommen vom GFZ Potsdam (offizieller Kp-Index, CC BY 4.0); Intervalle, die dort noch fehlen, füllt der geschätzte Kp der NOAA SWPC.

Die Website gibt es auch auf Deutsch: [kp.eviere.de/?lang=de](https://kp.eviere.de/?lang=de) oder über den Umschalter oben rechts. Lokal starten: `pip install -r requirements.txt`, dann `python web.py` (http://localhost:8000) oder `python tui.py`.
