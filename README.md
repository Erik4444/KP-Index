# Aurora Watch – Kp index monitor

[![Tests](https://github.com/Erik4444/KP-Index/actions/workflows/tests.yml/badge.svg)](https://github.com/Erik4444/KP-Index/actions/workflows/tests.yml)

Live geomagnetic activity and what it means for aurora visibility in Europe and for spacecraft: the Kp and Hp30 indices, NOAA's Kp forecast and the solar wind upstream of Earth, as a web dashboard and a terminal UI.

**Live:** [kp.eviere.de](https://kp.eviere.de) (English) · [kp.eviere.de/?lang=de](https://kp.eviere.de/?lang=de) (German)

![Dashboard with the current Kp value and a polar map of the auroral oval with Swarm measurements](docs/screenshot.png)

## Features

- **Current Kp** in the usual thirds notation (e.g. 5−), with its NOAA storm level (G1–G5), a plain-language aurora hint for Europe, the latest half-hourly Hp30 value and the forecast peak of the next 24 hours.
- **Auroral oval map**: NOAA's OVATION forecast of aurora probability for the northern hemisphere, about an hour ahead, with the night side shaded and Central Europe marked. On top, the edge of the oval as actually measured by ESA's Swarm satellites in the last 24 hours: model and measurement side by side.
- **Solar wind at L1**: speed, density and the interplanetary magnetic field (Bz, Bt) from NOAA's real-time network, with 6-hour trends and the travel time to Earth at the current speed.
- **Kp history and forecast** from the last 24 hours up to 30 days, coloured quiet, active or storm like NOAA's own Kp plot, with the storm threshold, a "now" marker, NOAA's forecast as hatched bars and GFZ's Hp30 index as an optional line. Every value shows its source and status.
- **Archive of past storms**: one click shows March 1989, the Halloween storms of 2003, the Starlink loss in February 2022 and the G5 storm of May 2024 (or any date since 1932) in the same chart, with a short note on each. Links like [`?archive=2024-05-09`](https://kp.eviere.de/?archive=2024-05-09) open a period directly.
- **Solar activity and drag**: the daily solar radio flux F10.7 since 2019 with its 81-day mean and NOAA's 27-day outlook. The shaded period shows ESA's OPS-SAT in orbit, from its launch at solar minimum in December 2019 to its re-entry in May 2024, which ESA attributes to the unexpectedly strong rise in solar activity.
- **Aurora scale**: how far towards the equator the aurora reaches at each level, in geomagnetic latitude after the NOAA Space Weather Scales, plus a rough guide for Europe.
- **Effects on spacecraft**: what each storm level means for satellite operations, navigation and radio, after the NOAA Space Weather Scales, with the loss of 38 Starlink satellites in a minor storm in February 2022 as an example.
- **JSON API** with interactive docs at `/docs`, and a **terminal UI** for the Kp history built on the same data package.
- No API keys, cookies or tracking. The page refreshes itself every three minutes.

![Kp chart during the G5 storm of May 2024, from the archive of past storms, with night shading for Central Europe](docs/chart.png)

## Data sources

| Source | Provides | Used for |
|---|---|---|
| [GFZ Potsdam](https://kp.gfz.de/en/) | The official Kp index: preliminary values in near real time, definitive values later | Every Kp interval it covers |
| [GFZ Potsdam](https://kp.gfz.de/en/hp30-hp60) | Hp30: a Kp-like index every 30 minutes, open-ended above 9 | Line in the chart, latest value in the status card |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/planetary-k-index) | Estimated planetary Kp from a real-time magnetometer network | Kp intervals GFZ has not published yet, or all of them if GFZ is unreachable |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/3-day-forecast) | Kp forecast for the next three days | Hatched bars and the 24-hour outlook |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast) | OVATION aurora model: probability of aurora overhead on a 1° grid, about an hour ahead | Aurora map |
| [ESA Swarm](https://earth.esa.int/eogateway/missions/swarm) via [VirES](https://vires.services/) | Auroral oval boundaries (`SW_FAST_AOB*FAC_2F`), derived from field-aligned currents, a few hours behind real time | Measured oval edges on the map |
| [Natural Earth](https://www.naturalearthdata.com/) | Coastlines, 1:50m, public domain | Aurora map, reduced to the northern hemisphere by `tools/build_land.py` |
| [GFZ Potsdam](https://kp.gfz.de/en/data) | Observed F10.7 solar radio flux per day, measured at the Dominion Radio Astrophysical Observatory, Penticton | F10.7 chart since 2019 |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/27-day-outlook-107-cm-radio-flux-and-geomagnetic-indices) | Latest F10.7 readings and the weekly 27-day outlook of F10.7, Ap and largest Kp | Days GFZ has not published yet, outlook line and figures |
| [NOAA SWPC](https://www.swpc.noaa.gov/products/real-time-solar-wind) | Real-time solar wind at L1 in 1-minute steps, currently from NOAA's SOLAR-1 (formerly SWFO-L1) with ACE as backup | Solar wind panel, as 5-minute means of whichever spacecraft NOAA marks as active |

Kp readings are aligned to the 3-hour intervals (00–03 UTC, 03–06 UTC, …). Where GFZ and NOAA both have a value, GFZ wins.

Kp and Hp30 data © GFZ German Research Centre for Geosciences, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):

- Matzka, J., Bronkalla, O., Tornow, K., Elger, K. and Stolle, C. (2021): *Geomagnetic Kp index.* V. 1.0. GFZ Data Services. https://doi.org/10.5880/Kp.0001
- Matzka, J., Stolle, C., Yamazaki, Y., Bronkalla, O. and Morschhauser, A. (2021): The geomagnetic Kp index and derived indices of geomagnetic activity. *Space Weather*, 19, e2020SW002641. https://doi.org/10.1029/2020SW002641
- Yamazaki, Y., Matzka, J., da Silva, M. V., Kervalishvili, G., Korte, M. and Rauberg, J. (2024): Assessment of geomagnetic activity for the Kp=9 "Gannon Storm" in May 2024 based on version 3.0 Hpo indices. *ESS Open Archive.* https://doi.org/10.22541/essoar.171838396.68563140/v1
- Matzka, J., Bronkalla, O., da Silva, M. V., Kervalishvili, G., Rauberg, J., Korte, M. and Yamazaki, Y. (2024): *Geomagnetic Hpo index.* V. 3.0. GFZ Data Services. https://doi.org/10.5880/Hpo.0003
- Yamazaki, Y. et al. (2022): Geomagnetic activity index Hpo. *Geophysical Research Letters*, 49, e2022GL098860. https://doi.org/10.1029/2022GL098860 (original method)

Swarm data provided by the European Space Agency (ESA), © ESA, used under ESA's terms and conditions for Earth observation data; the page shows only the derived boundary points, and the data endpoint is not part of the public API. NOAA SWPC data are freely available public information from the U.S. government. This project is not affiliated with GFZ, NOAA or ESA, and its aurora hints are rough guides, not a forecast.

## The Kp scale

Kp condenses the disturbance of Earth's magnetic field, measured at 13 observatories around the globe, into one number per three-hour interval on a quasi-logarithmic scale from 0 to 9. Values come in thirds (5− = 4.67, 5o = 5.00, 5+ = 5.33), and all three count as Kp 5. The scale has 28 steps, from 0o and 0+ to 9− and 9o.

| Kp | NOAA storm level | Aurora seen down to¹ | In Europe |
|---|---|---|---|
| 0–4 | – | auroral zone only | not visible |
| 5 | G1 minor | high latitudes | Scandinavia and Scotland; at the North Sea and Baltic low on the horizon (camera) |
| 6 | G2 moderate | ≈ 55° | down to the North Sea and Baltic coasts, low in the north |
| 7 | G3 strong | ≈ 50° | northern half of Central Europe, from Ireland to Poland |
| 8, 9− | G4 severe | ≈ 45° | most of Central Europe |
| 9 | G5 extreme | ≈ 40° | all of Central Europe, possibly overhead; low in the north as far as southern Europe |

¹ Typical equatorward extent in geomagnetic latitude, from the [NOAA Space Weather Scales](https://www.swpc.noaa.gov/noaa-scales-explanation). In Europe, geomagnetic latitude is a few degrees lower than geographic latitude, so the Europe column is only a rough guide; darkness, clear skies and local substorms matter as much as Kp.

## How it works

```mermaid
flowchart LR
    gfz["GFZ API<br/>Kp · Hp30"] --> client
    noaa["NOAA SWPC<br/>estimated Kp · forecast<br/>solar wind · OVATION"] --> client
    esa["ESA Swarm<br/>via VirES"] --> client
    client["kp/client.py<br/>fetch · cache · merge"] --> server["web/server.py<br/>FastAPI"]
    client --> tui["tui.py<br/>Textual terminal UI"]
    server --> web["web/static<br/>dashboard (Chart.js)"]
```

- `kp/` is shared by both front-ends. `client.py` fetches the sources concurrently with httpx, caches them in memory (Kp, Hp30 and solar wind for 3–5 minutes, the forecast for 15) and merges GFZ and NOAA Kp. The solar wind files hold a day of 1-minute data from several spacecraft, so they are parsed off the event loop and reduced to 5-minute means of the active spacecraft. `models.py` maps Kp to activity levels, NOAA G-scale and labels; the thresholds live only there, and the web page receives the level with every value.
- `web/server.py` serves the JSON API and the static dashboard: plain HTML, CSS and JavaScript with Chart.js, in English and German. Chart.js 4.6.2 is vendored in `web/static/vendor`, so the page loads nothing from third parties.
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
| `GET /api/kp/history?days=7` | All 3-hour Kp values of the last 1–30 days |
| `GET /api/kp/forecast` | NOAA's predicted Kp for the coming 3-hour intervals |
| `GET /api/hp30/history?days=7` | All 30-minute Hp30 values of the last 1–30 days |
| `GET /api/kp/archive?start=2024-05-09&days=4` | Kp (since 1932) and Hp30 (since 1985) for 1–14 days from a given date |
| `GET /api/aurora/oval` | OVATION aurora probability per 1° cell for the northern hemisphere, with model and valid time |
| `GET /api/solar-wind` | Solar wind speed, density, Bz and Bt at L1 over the last 6 hours (5-minute means) |
| `GET /api/solar-flux` | Daily F10.7 in sfu since September 2019 and NOAA's 27-day outlook |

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
  client.py     fetches GFZ and NOAA data, caches and merges it
  models.py     data models, Kp classes, NOAA G-scale, labels
  cache.py      minimal TTL cache
web/
  server.py     FastAPI app: JSON API and static files
  static/       dashboard (HTML, CSS, JavaScript; English and German)
  static/data/  coastlines for the aurora map
tests/          unit tests for scale, parsers, merge and solar wind averaging
tools/          build_land.py: turns Natural Earth land polygons into static/data/land.json
tui.py          Textual terminal UI
web.py          Uvicorn launcher
Dockerfile      container image for the web dashboard
docs/           screenshots
```

## License

Code: [MIT](LICENSE). Kp data: GFZ German Research Centre for Geosciences, CC BY 4.0 (see [Data sources](#data-sources)).

---

## Deutsch

Aurora Watch zeigt den aktuellen geomagnetischen Kp-Index und was er für Polarlichter in Europa und für Raumfahrzeuge bedeutet, als Web-Dashboard und als Terminal-Oberfläche. Kp und der halbstündliche Hp30-Index kommen vom GFZ Potsdam (CC BY 4.0); Intervalle, die dort noch fehlen, füllt der geschätzte Kp der NOAA SWPC. Von der NOAA kommen außerdem die Kp-Prognose und der Echtzeit-Sonnenwind am Lagrange-Punkt L1. Ein Archiv zeigt vergangene Stürme wie März 1989 oder Mai 2024 und jedes Datum seit 1932. Ein eigener Abschnitt zeigt den solaren Radiofluss F10.7 seit 2019, der den Luftwiderstand im niedrigen Erdorbit bestimmt, mit der Zeit, in der ESAs OPS-SAT im Orbit war.

Die Website gibt es auch auf Deutsch: [kp.eviere.de/?lang=de](https://kp.eviere.de/?lang=de) oder über den Umschalter oben rechts. Lokal starten: `pip install -r requirements.txt`, dann `python web.py` (http://localhost:8000) oder `python tui.py`.
