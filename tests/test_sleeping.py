from app import config
from app.sleeping import detect_cell

N = 576
BIG = 500_000_000   # bytes per interval: meaningful Day-1 volume (threshold is 50 MB/interval)


def series(day1, day2_fn, rrc1=30, rrc2=30, avail=300):
    """Build per-slot lists. day1/day2_fn(i)-> traffic per slot; counter accumulates."""
    dl, rrc, av, c = [], [], [], 1000
    for i in range(N):
        c += day1(i) if i < 288 else day2_fn(i)
        dl.append(c)
        rrc.append(rrc1 if i < 288 else rrc2(i) if callable(rrc2) else rrc2)
        av.append(avail)
    return dl, av, rrc, [False] * N


def test_active_cell_going_silent_is_flagged_high():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG, rrc2=lambda i: 0 if 360 <= i < 380 else 30)
    res = detect_cell(dl, av, rrc, m)
    assert len(res) == 1 and res[0]["tier"] == "high" and res[0]["intervals"] == 20 and res[0]["day2_traffic_bytes"] == 0


def test_naturally_quiet_cell_is_not_flagged():
    dl, av, rrc, m = series(lambda i: 0 if i % 4 else 5, lambda i: 0, rrc1=1, rrc2=0)
    assert [r for r in detect_cell(dl, av, rrc, m) if r["tier"] == "high"] == []


def test_outage_is_not_sleeping():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG)
    for i in range(360, 380):
        av[i] = 0
    assert detect_cell(dl, av, rrc, m) == []


def test_missing_readings_break_the_streak():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG)
    for i in range(360, 380, 4):
        dl[i] = av[i] = rrc[i] = None
    assert all(r["intervals"] < 6 for r in detect_cell(dl, av, rrc, m))


def test_counter_reset_is_not_frozen_traffic():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG)
    dl[370] = 3                       # reset in the middle of the silent stretch
    res = detect_cell(dl, av, rrc, m)
    assert all(r["intervals"] < 12 for r in res)


def test_active_every_interval_but_tiny_volume_is_not_high():
    # active in 100% of Day-1 intervals, but only 1 KB per interval: frequency alone is not meaningful volume
    dl, av, rrc, m = series(lambda i: 1000, lambda i: 0 if 360 <= i < 380 else 1000,
                            rrc2=lambda i: 0 if 360 <= i < 380 else 30)
    assert detect_cell(dl, av, rrc, m) == []


def test_boundaries_are_consistent_and_day1_window_is_24h_earlier():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG,
                            rrc2=lambda i: 0 if 360 <= i < 380 else 30)
    e = detect_cell(dl, av, rrc, m, t0=0)[0]
    assert e["end_ts"] - e["start_ts"] == e["duration_seconds"] == e["intervals"] * config.SLOT_SEC
    assert e["day1_window_start_ts"] == e["start_ts"] - 86400 and e["day1_window_end_ts"] == e["end_ts"] - 86400


def test_short_silence_below_threshold_ignored():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 364 else BIG)
    assert detect_cell(dl, av, rrc, m) == []


def test_maintenance_window_excludes_streak():
    dl, av, rrc, m = series(lambda i: BIG, lambda i: 0 if 360 <= i < 380 else BIG)
    for i in range(355, 385):
        m[i] = True
    assert detect_cell(dl, av, rrc, m) == []

