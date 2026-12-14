"""CLI: python run.py <ingest|analyze|all|benchmark|serve|profile> [options]"""
import argparse
import json
import sys

from app import config


def main(argv=None):
    ap = argparse.ArgumentParser(prog="run.py")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def base(p, data=False):
        p.add_argument("--db", default=str(config.DB_PATH))
        if data:
            p.add_argument("--data-dir", default=str(config.DATA_DIR))

    p = sub.add_parser("ingest")

    base(p, True)
    p.add_argument("--workers", type=int, default=config.DEFAULT_WORKERS, help="0 = inline baseline")
    p.add_argument("--batch-size", type=int, default=config.DEFAULT_BATCH_SIZE)
    p = sub.add_parser("analyze")
    base(p)
    p = sub.add_parser("all")
    base(p, True)
    p.add_argument("--workers", type=int, default=config.DEFAULT_WORKERS)
    p = sub.add_parser("benchmark")
    base(p, True)
    p.add_argument("--runs", type=int, default=3)
    p.add_argument("--workers", type=int, nargs="+", default=[1, 4])
    p = sub.add_parser("change")                      # change request: late rows + 3-interval incident rule
    base(p, True)
    p.add_argument("--late-file", default="kpi_late.csv", help="file name inside --data-dir")
    p = sub.add_parser("serve")
    base(p)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p = sub.add_parser("profile")
    base(p)
    a = ap.parse_args(argv)

    if a.cmd == "ingest":
        from app.pipeline import ingest
        print(json.dumps(ingest(a.data_dir, a.db, a.workers, a.batch_size), indent=2))
    elif a.cmd == "analyze":
        from app.analytics import analyze
        print(json.dumps(analyze(a.db)["answers"], indent=2))
    elif a.cmd == "all":
        from app.analytics import analyze
        from app.pipeline import ingest
        st = ingest(a.data_dir, a.db, a.workers)
        print(json.dumps({k: v for k, v in st.items() if k != "digest"}, indent=2))
        print(json.dumps(analyze(a.db)["answers"], indent=2))
    elif a.cmd == "benchmark":
        from app.benchmark import run_benchmark
        run_benchmark(a.data_dir, a.db, a.workers, a.runs)
    elif a.cmd == "change":
        from app.change import apply_change
        print(json.dumps(apply_change(a.data_dir, a.db, a.late_file), indent=2))
    elif a.cmd == "serve":
        if not (config.STATIC_DIR / "index.html").exists():
            sys.exit("Console not built: static/index.html is missing.\n"
                     "Build it first (Node.js 24 + npm):  cd frontend && npm ci && npm run build")
        if not config.DB_PATH.exists() and a.db == str(config.DB_PATH):
            sys.exit("Database not built: run  python run.py all  first (see README).")
        import uvicorn

        from app.main import create_app
        uvicorn.run(create_app(a.db), host=a.host, port=a.port)
    elif a.cmd == "profile":
        from app.sleeping import profile_candidates
        profile_candidates(a.db)


if __name__ == "__main__":
    sys.exit(main())
