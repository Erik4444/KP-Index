import unittest
from datetime import datetime, timedelta, timezone

from kp.client import (
    aggregate_solar_wind,
    merge_flux,
    merge_readings,
    parse_27day_outlook,
    parse_gfz_kp,
    parse_noaa,
    parse_noaa_forecast,
    parse_ovation,
    parse_swarm_boundaries,
)
from kp.cache import TTLCache
from kp.models import KpReading, KpResponse, kp_class, kp_to_color, kp_to_g_scale, kp_to_thirds

T0 = datetime(2026, 11, 30, 12, tzinfo=timezone.utc)


def series(source: str, status: str, values: list[float]) -> KpResponse:
    readings = [
        KpReading(timestamp=T0 + timedelta(hours=3 * i), kp=kp, source=source, status=status)
        for i, kp in enumerate(values)
    ]
    return KpResponse(readings=readings, fetched_at=T0)


class KpScaleTest(unittest.TestCase):
    def test_thirds_belong_to_their_class(self):
        self.assertEqual([kp_class(v) for v in (4.333, 4.667, 5.0, 5.333, 5.667)], [4, 5, 5, 5, 6])

    def test_thirds_notation_at_both_ends(self):
        self.assertEqual([kp_to_thirds(v) for v in (0.0, 0.333, 0.667, 8.667, 9.0)], ["0", "0+", "1−", "9−", "9"])

    def test_g_scale_follows_noaa(self):
        self.assertIsNone(kp_to_g_scale(4.333))
        self.assertEqual(kp_to_g_scale(4.667), "G1")
        self.assertEqual(kp_to_g_scale(8.667), "G4")  # "Kp = 8, including a 9-"
        self.assertEqual(kp_to_g_scale(9.0), "G5")

    def test_level_keys(self):
        self.assertEqual(kp_to_color(0.0), "quiet")
        self.assertEqual(kp_to_color(2.667), "unsettled")
        self.assertEqual(kp_to_color(9.0), "extreme")

    def test_thirds_notation(self):
        values = (0.0, 0.333, 4.667, 5.0, 5.333, 8.667, 9.0)
        self.assertEqual([kp_to_thirds(v) for v in values], ["0", "0+", "5−", "5", "5+", "9−", "9"])


class NoaaParserTest(unittest.TestCase):
    def test_object_format(self):
        raw = [{"time_tag": "2026-11-30T15:00:00", "Kp": 1.67, "a_running": 6, "station_count": 8}]
        (reading,) = parse_noaa(raw)
        self.assertEqual(reading.timestamp, datetime(2026, 11, 30, 15, tzinfo=timezone.utc))
        self.assertEqual((reading.kp, reading.source, reading.status), (1.67, "noaa", "estimated"))

    def test_legacy_rows_and_missing_values(self):
        raw = [
            ["time_tag", "Kp", "a_running", "station_count"],
            ["2024-05-10 18:00:00.000", "8.67", "300", "8"],
            ["2024-05-10 21:00:00.000", "-1", "0", "0"],
            ["2024-05-11 00:00:00.000", None, "0", "0"],
        ]
        self.assertEqual([r.kp for r in parse_noaa(raw)], [8.67])


class MergeTest(unittest.TestCase):
    def test_gfz_wins_and_noaa_fills_gaps(self):
        gfz = series("gfz", "pre", [1.0, 2.0])
        noaa = series("noaa", "estimated", [1.33, 2.33, 3.0])
        merged = merge_readings(gfz, noaa, since=T0)
        self.assertEqual([(r.source, r.kp) for r in merged], [("gfz", 1.0), ("gfz", 2.0), ("noaa", 3.0)])

    def test_one_source_is_enough(self):
        noaa = series("noaa", "estimated", [1.33, 2.33])
        self.assertEqual(len(merge_readings(None, noaa, since=T0)), 2)

    def test_readings_before_window_are_dropped(self):
        gfz = series("gfz", "def", [1.0, 2.0, 3.0])
        merged = merge_readings(gfz, None, since=T0 + timedelta(hours=1))
        self.assertEqual([r.kp for r in merged], [2.0, 3.0])


class ForecastParserTest(unittest.TestCase):
    def test_keeps_only_predicted_rows(self):
        raw = [
            {"time_tag": "2026-11-30T15:00:00", "kp": 1.67, "observed": "observed", "noaa_scale": None},
            {"time_tag": "2026-11-30T18:00:00", "kp": 1.0, "observed": "estimated", "noaa_scale": None},
            {"time_tag": "2026-12-01T00:00:00", "kp": 5.33, "observed": "predicted", "noaa_scale": "G1"},
        ]
        (reading,) = parse_noaa_forecast(raw)
        self.assertEqual(reading.timestamp, datetime(2026, 12, 1, tzinfo=timezone.utc))
        self.assertEqual((reading.kp, reading.status), (5.33, "predicted"))

    def test_legacy_rows(self):
        raw = [
            ["time_tag", "kp", "observed", "noaa_scale"],
            ["2026-12-01 00:00:00", "2.33", "predicted", None],
        ]
        self.assertEqual([r.kp for r in parse_noaa_forecast(raw)], [2.33])


class SolarWindTest(unittest.TestCase):
    def test_averages_only_the_active_spacecraft(self):
        wind = [
            {"time_tag": "2026-11-30T20:01:00", "active": True, "source": "SOLAR1", "proton_speed": 400.0, "proton_density": 2.0},
            {"time_tag": "2026-11-30T20:03:00", "active": True, "source": "SOLAR1", "proton_speed": 420.0, "proton_density": None},
            {"time_tag": "2026-11-30T20:02:00", "active": False, "source": "ACE", "proton_speed": 900.0, "proton_density": 9.0},
            {"time_tag": "2026-11-30T20:06:00", "active": True, "source": "SOLAR1", "proton_speed": 500.0, "proton_density": 3.0},
        ]
        mag = [
            {"time_tag": "2026-11-30T20:02:00", "active": True, "source": "SOLAR1", "bz_gsm": -4.0, "bt": 5.0},
            {"time_tag": "2026-11-30T20:04:00", "active": True, "source": "SOLAR1", "bz_gsm": -6.0, "bt": 7.0},
        ]
        source, samples = aggregate_solar_wind(wind, mag, since=datetime(2026, 11, 30, 20, tzinfo=timezone.utc))
        self.assertEqual(source, "SOLAR1")
        self.assertEqual([s.timestamp.minute for s in samples], [0, 5])
        first, second = samples
        self.assertEqual((first.speed, first.density, first.bz, first.bt), (410.0, 2.0, -5.0, 6.0))
        self.assertEqual((second.speed, second.bz), (500.0, None))

    def test_window_and_malformed_rows(self):
        wind = [
            {"time_tag": "2026-11-30T19:59:00", "active": True, "source": "SOLAR1", "proton_speed": 400.0},
            {"time_tag": "not a time", "active": True, "proton_speed": 1.0},
            "garbage",
        ]
        self.assertEqual(aggregate_solar_wind(wind, [], since=datetime(2026, 11, 30, 20, tzinfo=timezone.utc)), (None, []))


class OvationParserTest(unittest.TestCase):
    def test_keeps_northern_cells_above_zero(self):
        raw = {
            "Observation Time": "2026-11-30T22:13:00Z",
            "Forecast Time": "2026-11-30T23:27:00Z",
            "coordinates": [[0, -70, 30], [10, 29, 5], [10, 30, 0], [10, 65, 12], [359, 90, 3], ["x", 70, 2]],
        }
        observed, forecast, points = parse_ovation(raw)
        self.assertEqual(observed, datetime(2026, 11, 30, 22, 13, tzinfo=timezone.utc))
        self.assertEqual(forecast - observed, timedelta(minutes=74))
        self.assertEqual(points, [(10, 65, 12), (359, 90, 3)])


class SwarmParserTest(unittest.TestCase):
    def test_keeps_equatorward_northern_edges(self):
        rows = [
            ["2026-11-30T13:25:49.500Z", 70.09, 90.95, 66.31, 19.97, 1],
            ["2026-11-30T13:27:53.500Z", 78.0, 95.71, 73.64, 20.31, 2],
            ["2026-11-30T14:16:44.500Z", -86.51, -59.31, -71.64, 10.8, 1],
            ["broken"],
        ]
        (point,) = parse_swarm_boundaries(rows, "A")
        self.assertEqual(point.timestamp, datetime(2026, 11, 30, 13, 25, 49, 500000, tzinfo=timezone.utc))
        self.assertEqual((point.satellite, point.qd_lat, point.mlt), ("A", 66.31, 19.97))


if __name__ == "__main__":
    unittest.main()


OUTLOOK = """:Product: 27-day Space Weather Outlook Table 27DO.txt
:Issued: 2026 Nov 30 0508 UTC
#   UTC      Radio Flux   Planetary   Largest
#  Date       10.7 cm      A Index    Kp Index
2026 Nov 30     105           8          3
2026 Dec 04     105          25          5
"""


class SolarFluxTest(unittest.TestCase):
    def test_outlook_table(self):
        issued, days = parse_27day_outlook(OUTLOOK)
        self.assertEqual(issued, datetime(2026, 11, 30, 5, 8, tzinfo=timezone.utc))
        self.assertEqual([(str(d.day), d.f107, d.ap, d.kp_max) for d in days],
                         [("2026-11-30", 105.0, 8, 3), ("2026-12-04", 105.0, 25, 5)])

    def test_gfz_first_noaa_noon_fills_the_rest(self):
        gfz = {"datetime": ["2026-11-28T00:00:00Z", "2026-11-29T00:00:00Z"], "Fobs": [100.6, -1]}
        noaa = [
            {"time_tag": "2026-11-28T20:00:00", "flux": 99.0, "reporting_schedule": "Noon"},
            {"time_tag": "2026-11-29T20:00:00", "flux": 102.0, "reporting_schedule": "Noon"},
            {"time_tag": "2026-11-30T17:00:00", "flux": 103.0, "reporting_schedule": "Morning"},
        ]
        daily = merge_flux(gfz, noaa)
        self.assertEqual({str(d): v for d, v in daily.items()}, {"2026-11-28": 100.6, "2026-11-29": 102.0})


class ArchiveTest(unittest.TestCase):
    def test_gfz_kp_skips_missing_values(self):
        data = {"datetime": ["1989-03-13T21:00:00Z", "1989-03-14T00:00:00Z", "bad"], "Kp": [9.0, -1, 5.0], "status": ["def"] * 3}
        readings = parse_gfz_kp(data)
        self.assertEqual([(r.kp, r.status) for r in readings], [(9.0, "def")])

    def test_cache_drops_the_entry_expiring_first(self):
        cache = TTLCache(ttl_seconds=60, max_items=2)
        for key in ("a", "b", "c"):
            cache.set(key, key)
        self.assertIsNone(cache.get("a"))
        self.assertEqual((cache.get("b"), cache.get("c")), ("b", "c"))
