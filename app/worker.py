"""Worker-side parsing, validation and in-batch deduplication (runs in worker processes)."""
from . import config
from .database import parse_ts

_KNOWN = set()
_IDX = tuple(range(9))   # positions of ingest_seq, ts, cell_id, dl_bytes_total, prb_util, rrc_conn, drop_calls, call_attempts, avail_sec


def init_worker(known, idx):
    global _KNOWN, _IDX
    _KNOWN, _IDX = known, idx


def _int(v, reason):
    try:
        return int(v)
    except ValueError:
        raise ValueError(reason) from None


def _opt_int(v, reason):
    return None if v == "" else _int(v, reason)


def process_batch(batch):
    """batch: [(line_no, [fields])] -> (records, rejects, raw_count).

    records match readings columns: cell, ts, seq, dl, prb, rrc, drops, attempts, avail, dup_n, conflict.
    Duplicates inside the batch are folded (highest ingest_seq wins) with dup/conflict counters.
    """
    best, rejects = {}, []
    i_seq, i_ts, i_cell, i_dl, i_prb, i_rrc, i_drop, i_att, i_av = _IDX
    for line_no, row in batch:
        try:
            if len(row) != 9:
                raise ValueError("field_count")
            cell = row[i_cell].strip()
            if cell not in _KNOWN:
                raise ValueError("unknown_cell")
            seq = _int(row[i_seq], "bad_ingest_seq")
            ts = parse_ts(row[i_ts])
            if ts % config.SLOT_SEC:
                raise ValueError("off_grid_ts")
            dl = _int(row[i_dl], "bad_dl_bytes")
            if dl < 0:
                raise ValueError("bad_dl_bytes")
            p = row[i_prb]
            if p == "":
                prb = None
            else:
                try:
                    prb = float(p)
                except ValueError:
                    raise ValueError("bad_prb") from None
                if not (0.0 <= prb < float("inf")):
                    raise ValueError("bad_prb")
            avail = _int(row[i_av], "bad_avail")
            if not 0 <= avail <= config.SLOT_SEC:
                raise ValueError("bad_avail")
            rec = (cell, ts, seq, dl, prb, _opt_int(row[i_rrc], "bad_rrc"), _opt_int(row[i_drop], "bad_drops"),
                   _opt_int(row[i_att], "bad_attempts"), avail, 0, 0)
        except ValueError as e:
            rejects.append((line_no, str(e), ",".join(row)[:200]))
            continue
        key = (cell, ts)
        old = best.get(key)
        if old is None:
            best[key] = rec
        else:
            diff = old[3:9] != rec[3:9]
            win = rec if rec[2] > old[2] else old
            best[key] = win[:9] + (old[9] + rec[9] + 1, 1 if (old[10] or rec[10] or diff) else 0)
    return list(best.values()), rejects, len(batch)
