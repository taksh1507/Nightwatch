"""Sleeping-cell detector: available (avail_sec > 0) but cumulative DL counter frozen for a sustained stretch of
Day 2, at a time of day when the same cell carried real traffic on Day 1.

False-positive guards: naturally quiet cells (Day-1 active fraction), missing readings (needs two real readings
300 s apart), counter resets (never "frozen", excluded from baseline), outages (avail > 0; high tier needs 300),
decommissioned cells (no post-decommission readings), maintenance windows (never frozen), RRC corroboration,
meaningful Day-1 volume (bytes per interval), not only how often the cell was active.

Time boundaries: interval i is the 5 minutes ending at reading i. A streak of n frozen intervals is reported as
start_ts = last reading before the counter froze, end_ts = last frozen reading, so duration = end_ts - start_ts = n * 300 s.
The Day-1 window is the same span shifted back exactly 24 h.
"""
from . import config


def _mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def frozen_flags(dl, avail, maint):
    flags = [False] * len(dl)
    for i in range(1, len(dl)):
        if dl[i] is None or dl[i - 1] is None or maint[i] or avail[i] is None or avail[i] <= 0:
            continue
        if dl[i] == dl[i - 1]:
            flags[i] = True
    return flags


def day1_baseline(dl, rrc, lo, hi):
    valid = active = traffic = 0
    for i in range(lo, hi + 1):
        if i < 1 or dl[i] is None or dl[i - 1] is None:
            continue
        d = dl[i] - dl[i - 1]
        if d < 0:                       # counter reset: unusable
            continue
        valid += 1
        traffic += d
        active += d > 0
    return {"coverage": valid / (hi - lo + 1), "active_frac": active / valid if valid else 0.0,
            "traffic_bytes": traffic, "rrc_mean": _mean(rrc[lo:hi + 1])}


def streaks(flags, first, min_slots):
    out, a = [], None
    for i in range(first, len(flags)):
        if flags[i]:
            a = i if a is None else a
        elif a is not None:
            if i - a >= min_slots:
                out.append((a, i - 1))
            a = None
    if a is not None and len(flags) - a >= min_slots:
        out.append((a, len(flags) - 1))
    return out


def detect_cell(dl, avail, rrc, maint, t0=0, params=None, day_slots=config.DAY_SLOTS):
    """Per-slot lists over the 48 h (None = missing reading). -> list of evidence dicts, tier 'high' or 'low'."""
    p = params or config.SLEEP
    if len(dl) <= day_slots:
        return []
    out = []
    for a, b in streaks(frozen_flags(dl, avail, maint), day_slots, p["low_min_slots"]):
        n = b - a + 1
        lo, hi = a - day_slots, b - day_slots
        base = day1_baseline(dl, rrc, lo, hi)
        bpi = base["traffic_bytes"] / n
        if (base["coverage"] < p["min_day1_coverage"] or base["active_frac"] < p["low_day1_active_frac"]
                or bpi < p["low_day1_bytes_per_interval"]):
            continue
        av = [avail[i] for i in range(a, b + 1)]
        rrc1, rrc2 = base["rrc_mean"], _mean(rrc[a:b + 1])
        rrc_drop = rrc1 is not None and rrc1 > 0 and rrc2 is not None and rrc2 <= p["high_rrc_ratio"] * rrc1
        full = all(x >= config.SLOT_SEC for x in av)
        high = (n >= p["high_min_slots"] and base["active_frac"] >= p["high_day1_active_frac"] and rrc_drop
                and bpi >= p["high_day1_bytes_per_interval"]
                and (full or not p["high_requires_full_avail"]))
        out.append({
            "tier": "high" if high else "low",
            "start_ts": t0 + (a - 1) * config.SLOT_SEC,        # last reading before the counter froze
            "end_ts": t0 + b * config.SLOT_SEC, "duration_seconds": n * config.SLOT_SEC, "intervals": n,
            # Day-1 window = the same n intervals exactly 24 h earlier: [start_ts - 24h, end_ts - 24h]
            "day1_window_start_ts": t0 + (lo - 1) * config.SLOT_SEC, "day1_window_end_ts": t0 + hi * config.SLOT_SEC,
            "day1_traffic_bytes": base["traffic_bytes"], "day1_bytes_per_interval": round(bpi),
            "day2_traffic_bytes": 0,
            "day1_active_fraction": round(base["active_frac"], 3), "day1_coverage": round(base["coverage"], 3),
            "rrc_day1_mean": None if rrc1 is None else round(rrc1, 3),
            "rrc_day2_mean": None if rrc2 is None else round(rrc2, 3),
            "avail_mean_sec": round(sum(av) / len(av), 1), "full_availability": full, "rrc_drop": rrc_drop,
        })
    return out


def profile_candidates(db_path):
    """Read-only calibration report: candidate counts at 30/60 minutes and Day-1 activity distribution."""
    import itertools
    from collections import Counter

    from .database import connect
    conn = connect(db_path)
    t0, t1 = conn.execute("SELECT min(ts), max(ts) FROM readings").fetchone()
    n = (t1 - t0) // config.SLOT_SEC + 1
    decom = dict(conn.execute("SELECT cell_id, decom_ts FROM cells"))
    site = dict(conn.execute("SELECT cell_id, site_id FROM cells"))
    maint = {}
    for s, ws, we in conn.execute("SELECT site_id, start_utc, end_utc FROM maintenance"):
        maint.setdefault(s, []).append((ws, we))
    loose = dict(config.SLEEP, low_day1_active_frac=0.0, min_day1_coverage=0.0)
    found = []
    for cell, grp in itertools.groupby(conn.execute(
            "SELECT cell_id, ts, dl_bytes_total, rrc_conn, avail_sec FROM readings ORDER BY cell_id, ts"),
            key=lambda r: r[0]):
        dl, av, rrc = [None] * n, [None] * n, [None] * n
        for _, ts, d, r, a in grp:
            if decom[cell] is not None and ts >= decom[cell]:
                continue
            i = (ts - t0) // config.SLOT_SEC
            dl[i], av[i], rrc[i] = d, a, r
        mk = [any(ws <= t0 + i * config.SLOT_SEC < we for ws, we in maint.get(site[cell], ())) for i in range(n)]
        found += [(cell, s) for s in detect_cell(dl, av, rrc, mk, t0=t0, params=loose)]
    print(f"frozen Day-2 streaks >=30min (no Day-1 filter): {len(found)} streaks / {len({c for c, _ in found})} cells")
    for thr in (6, 12):
        print(f"  >= {thr * 5} min: {len({c for c, s in found if s['intervals'] >= thr})} cells")
    print("Day-1 active-fraction histogram (streaks):", dict(sorted(Counter(
        int(s['day1_active_fraction'] * 10) / 10 for _, s in found).items())))
    print("Streaks with Day-1 active >= 0.5:")
    for c, s in sorted(found, key=lambda x: -x[1]["day1_active_fraction"]):
        if s["day1_active_fraction"] >= 0.5:
            print(f"  {c:9s} {s['duration_seconds'] // 60:4d}min "
                  f"d1_bytes/interval={s['day1_traffic_bytes'] // s['intervals']:>13,} "
                  f"d1_active={s['day1_active_fraction']:.2f} "
                  f"rrc {s['rrc_day1_mean']}->{s['rrc_day2_mean']} avail={s['avail_mean_sec']} tier-if-config={s['tier']}")
    print("config:", config.SLEEP)
    conn.close()
