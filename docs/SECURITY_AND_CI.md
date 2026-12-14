# Security, Quality and CI

## GitHub Actions
Two workflows in `.github/workflows/`. **They have not yet run on GitHub**; they must not be described as passing
until a real run succeeds after the push.

### `ci.yml` (build and test, mandatory)
* Triggers: `push` and `pull_request`. Permissions: `contents: read` only.
* Steps in order: checkout (`actions/checkout@v7`), Python 3.14 (`actions/setup-python@v7`, pip cache), install
  `requirements-dev.txt`, Node 24 (`actions/setup-node@v7`, npm cache), `npm ci` in `frontend/`, `npm run build`,
  then `pytest --cov=app`.
* The React build completes before pytest because the API integration test serves the built console.
* Uses only the synthetic fixtures; the original assessment CSVs are not needed.

### `security.yml` (additional checks, separate so they do not gate build/test)
* Python: `ruff check .`, `bandit -r app run.py`, `pip-audit -r requirements.txt`.
* Frontend: `npm audit --audit-level=moderate`.
* Secrets: `gitleaks/gitleaks-action@v2` with full history.
* Also runs weekly (Monday 06:00 UTC).

Action major versions were looked up from the actions' repositories (checkout, setup-python, setup-node: v7;
gitleaks-action: v2).

## Findings and fixes
| Tool | Result | Action |
|---|---|---|
| pip-audit | starlette 1.0.0 had 10 known vulnerabilities | pinned `starlette==1.3.1`; full test suite re-run and passing; pip-audit now reports none |
| Ruff | 17 findings at first | fixed real issues (zip without `strict`, lambda assignment, semicolons, long lines, import order); ruff is configured for Python 3.10, so `timezone.utc` stays and the 3.10+ requirement holds; configured FastAPI's `Depends()` default as an intended idiom; two broad `except Exception` handlers are intentional (a worker failure must be recorded and retried) and carry an explanatory `noqa` |
| Bandit | one medium (B608, SQL string building) | all interpolated parts of the UPSERT text are module constants (column names, CASE expressions); row values are bound as `?` parameters. Marked `# nosec B608` with a comment; now "No issues identified" |
| npm audit | 0 vulnerabilities | none needed |
| Resource warnings | unclosed SQLite connections in tests and in one append error path | closed them |
| gitleaks | not run locally | runs in the security workflow |

No business logic was changed to satisfy a linter.

## Dependency pinning
`requirements.txt` pins `fastapi==0.136.1`, `starlette==1.3.1`, `pydantic==2.13.4`, `uvicorn==0.47.0`,
`httpx==0.28.1`, `pytest==9.1.1` (verified on Python 3.14.5). `requirements-dev.txt` adds `pytest-cov==7.1.0`,
`ruff==0.17.7`, `bandit==1.9.4`, `pip-audit==2.10.1`. The frontend uses the committed `package-lock.json`; install with
`npm ci`. Node.js 20.19+ is the Vite 8 minimum (tested with 24.16.0; CI uses 24).

## What is and is not published
* Git-ignored: `data/*.csv` (confidential assessment data), `output/` (generated database, answers, benchmark),
  `static/` (build output), `frontend/node_modules/`, `.venv/`, `*.db*`, `.env`, `.coverage`, `PROGRESS.md`.
* No credentials or tokens exist in the repository; the only secret-like input is the assessment receipt, which is
  pasted manually by the owner.
* The API is read-only: every request uses its own read-only SQLite connection, closed after the response. There is no
  authentication by design (local assessment tool).

## Run the checks locally
```powershell
py -3 -m pip install -r requirements-dev.txt
py -3 -m ruff check .
py -3 -m bandit -r app run.py
py -3 -m pip_audit -r requirements.txt
cd frontend ; npm ci ; npm audit --audit-level=moderate ; npm run build ; cd ..
py -3 -m pytest -q --cov=app
```
