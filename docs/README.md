# Nightwatch documentation

Reports for the Night Shift Handover assessment. The project README (repository root) has the quick start; these
documents hold the detail.

| Document | Contents |
|---|---|
| [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) | goals, data, architecture, components, key decisions, data model, console |
| [BUSINESS_RULES.md](BUSINESS_RULES.md) | R1 to R7 as implemented, decommissioning, the PRB data dictionary discrepancy |
| [RESULTS_AND_ANSWERS.md](RESULTS_AND_ANSWERS.md) | answers A1 to A7, data profile, before/after the change, verification |
| [SLEEPING_CELLS.md](SLEEPING_CELLS.md) | detector method, thresholds, calibration, full evidence for the four cells |
| [PIPELINE_AND_BENCHMARK.md](PIPELINE_AND_BENCHMARK.md) | pipeline behaviour, timing boundaries, benchmark, bottlenecks, batch and sync experiments |
| [CHANGE_REQUEST.md](CHANGE_REQUEST.md) | late rows and the 3-interval rule: implementation, effect, verification |
| [TESTING_AND_QA.md](TESTING_AND_QA.md) | 56 tests, coverage, runtime and browser verification |
| [SECURITY_AND_CI.md](SECURITY_AND_CI.md) | GitHub Actions, scan findings and fixes, dependency pinning, what is not published |
| [API_REFERENCE.md](API_REFERENCE.md) | REST endpoints and parameters |
| [LIMITATIONS_AND_DECISIONS.md](LIMITATIONS_AND_DECISIONS.md) | decision log and honest limitations |

Live demo (read-only snapshot on Vercel): https://nightwatch-deploy.vercel.app

## Status at the time of writing
* Code, tests (56 passing), lint, Bandit, pip-audit and npm audit are clean.
* Answers A1 to A7 are calculated; A1 to A5 are pre-change, A6 and A7 follow the change request.
* **Open for the owner:** paste the assessment receipt on README line 1, enter the answers on the platform, and check
  that the GitHub Actions run passes after the push (it has not run yet).

Numbers in these documents are measured or calculated from the data; benchmark timings are specific to the test
machine.
