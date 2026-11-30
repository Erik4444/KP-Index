"""Build web/static/data/land.json, the coastlines of the aurora map.

Input is Natural Earth's 1:50m land layer (public domain), for example
geojson/ne_50m_land.geojson from https://github.com/nvkelso/natural-earth-vector

    python tools/build_land.py ne_50m_land.geojson
"""
import json
import sys
from pathlib import Path

# The map shows 35–90° N; the margin keeps coastlines whole at the edge
MIN_LAT = 20
# Douglas–Peucker tolerance in degrees; below a pixel at the map's size
TOLERANCE = 0.08
OUT = Path(__file__).resolve().parent.parent / "web" / "static" / "data" / "land.json"


def simplify(points: list[list[float]], tolerance: float) -> list[list[float]]:
    """Douglas–Peucker on lon/lat pairs (planar distances are fine at this scale)."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        (x1, y1), (x2, y2) = points[start], points[end]
        dx, dy = x2 - x1, y2 - y1
        norm = (dx * dx + dy * dy) ** 0.5
        best, index = 0.0, None
        for i in range(start + 1, end):
            x, y = points[i]
            if norm:
                distance = abs(dy * (x - x1) - dx * (y - y1)) / norm
            else:
                distance = ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
            if distance > best:
                best, index = distance, i
        if index is not None and best > tolerance:
            keep[index] = True
            stack += [(start, index), (index, end)]
    return [p for p, k in zip(points, keep) if k]


def main(source: str) -> None:
    rings = []
    for feature in json.loads(Path(source).read_text())["features"]:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
        for polygon in polygons:
            outer = polygon[0]  # holes are not needed at this scale
            if max(lat for _, lat in outer) < MIN_LAT:
                continue
            ring = simplify(outer, TOLERANCE)
            if len(ring) >= 4:
                # Flat [lon, lat, lon, lat, …] keeps the file small
                rings.append([round(v, 1) for point in ring for v in point])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {"source": "Natural Earth 1:50m land, public domain", "rings": rings}
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    print(f"{len(rings)} rings, {OUT.stat().st_size // 1024} KB -> {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
