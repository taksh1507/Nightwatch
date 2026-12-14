"""Incident rules R4/R5/R6 as pure functions (unit tested)."""
from . import config


def find_cell_incidents(readings, step=config.SLOT_SEC, min_len=config.MIN_INCIDENT_INTERVALS):
    """readings: [(ts, avail_sec)] chronological. Down only when avail_sec == 0 (R4).

    A run needs exact `step` spacing, so a missing interval, partial or full availability ends it.
    Returns [(start_ts, end_ts_exclusive, n_intervals)], half-open [start, end).
    """
    runs, start, last = [], None, None

    def flush():
        if start is not None:
            n = (last - start) // step + 1
            if n >= min_len:
                runs.append((start, last + step, n))

    for ts, avail in readings:
        if avail == 0:
            if start is not None and ts - last == step:
                last = ts
            else:
                flush()
                start = last = ts
        else:
            flush()
            start = last = None
    flush()
    return runs


def merge_site_incidents(cell_incidents):
    """cell_incidents: [(cell_id, start, end)] of ONE site. Transitive merge of overlapping half-open intervals;
    incidents that only touch (start == current end) stay separate. -> [{"start","end","cells"}]"""
    groups = []
    for cell, s, e in sorted(cell_incidents, key=lambda x: (x[1], x[2], x[0])):
        if groups and s < groups[-1]["end"]:
            g = groups[-1]
            g["end"] = max(g["end"], e)
            if cell not in g["cells"]:
                g["cells"].append(cell)
        else:
            groups.append({"start": s, "end": e, "cells": [cell]})
    return groups


def classify(start, end, windows):
    """R6. windows: [(ticket, start_utc, end_utc)] of the incident's site. Planned only when [start, end) is fully
    inside ONE window (windows are never combined). Returns (classification, ticket_or_None, reason)."""
    for ticket, ws, we in windows:
        if ws <= start and end <= we:
            return "planned", ticket, f"fully contained in maintenance window {ticket}"
    partial = [t for t, ws, we in windows if start < we and ws < end]
    if partial:
        return "unplanned", None, f"only partially overlaps maintenance window {', '.join(partial)}"
    return "unplanned", None, "no maintenance window for this site covers the incident" if not windows \
        else "outside every maintenance window for this site"
