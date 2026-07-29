# Postmortem: ai-pinochle async/WebSocket test-suite deadlock in CI

- **Component:** `apps/ai-pinochle/server` (FastAPI backend test suite)
- **Symptom window:** ~2026-05-21
- **Severity:** CI blocker (one run hung ~6 hours before being killed)
- **Status of the fix:** Diagnosed and fixed on the branch `security/infra-hardening-fix`;
  **the fix was never merged.** `main` currently passes ai-pinochle CI but still ships the
  at-risk configuration described below. This document exists so the root-cause analysis
  is not lost when that stale branch is deleted.

---

## Summary

The ai-pinochle backend test suite (302 async tests, many exercising WebSocket and
`TestClient` flows) intermittently **hung forever** in CI. Pytest would print
`302 tests collected` and then go completely silent until the job timed out. In the worst
observed case CI ran for roughly **6 hours** before being killed.

There were **three independent, layered causes**, each of which had to be found and fixed
before the suite would complete:

1. **Unpinned test dependencies** resolved to a pytest / pytest-asyncio / aiosqlite combo
   that deadlocks.
2. **Two competing async pytest plugins** (`anyio` + `pytest-asyncio`) each spun up their
   own event loop.
3. A **background `maintenance_loop` task** contending with the test event loop over a
   single shared SQLite connection.

After all three were addressed, the suite ran in **~87 seconds** (301/302 passing; the one
remaining failure was a pre-existing, unrelated test race).

---

## Impact

- ai-pinochle CI (`test-ai-pinochle` job) could not complete; PRs touching ai-pinochle
  were blocked.
- A hung job consumed CI minutes for hours before timing out.
- Because the deadlock was dependency-resolution- and plugin-ordering-sensitive, it was
  **intermittent** — it did not reproduce on every run, which made it hard to trust a
  "green" result.

---

## The issue in detail

The suite deadlocked (no progress, no error) rather than failing. Symptoms:

- `302 tests collected`, then silence until timeout.
- The pytest banner showed **both** async plugins active:
  `plugins: anyio-4.13.0, asyncio-0.24.0`.
- With per-test timeouts added, the hang was always at the **first test file that uses the
  `sync_client` fixture** (`test_websocket.py`).

---

## Investigation

The investigation proceeded as a sequence of hypotheses, each fixing one layer and
revealing the next. (Chronological, matching the commit history on
`security/infra-hardening-fix`.)

### 1. Unpinned dependency versions → known-bad combo
`apps/ai-pinochle/server/pyproject.toml` used loose lower bounds (`pytest>=8.3`,
`pytest-asyncio>=0.24`, `aiosqlite>=0.20`). Pip was free to resolve to
`pytest==8.4.2`, `pytest-asyncio==0.25.3`, `aiosqlite==0.22.1` — a combination known to
deadlock the WebSocket tests. This is what produced the ~6-hour hang.

**Action:** pin to the same known-good versions backgammon uses
(`pytest==8.3.4`, `pytest-asyncio==0.24.0`, `aiosqlite==0.20.0`) and add
`timeout-minutes: 15` to the CI job as a safety net so a future hang fails fast instead of
running for hours.

### 2. Dual event loops: `pytest.mark.anyio` alongside `pytest-asyncio`
Every ai-pinochle test file declared `pytestmark = pytest.mark.anyio`. With
`asyncio_mode = "auto"` already set for `pytest-asyncio`, **two plugins each created their
own event loop**: async fixtures ran on anyio's loop while test functions ran on
pytest-asyncio's loop. Passing an async object (e.g. a DB session) from a fixture into a
test then crossed event loops and deadlocked.

Backgammon's tests — which work fine — use `pytest-asyncio` with `asyncio_mode = "auto"`
and **no** anyio markers.

**Action:** remove `pytestmark = pytest.mark.anyio` from all 15 affected test files.

### 3. The anyio plugin registers itself even without markers
Removing the markers was **not** sufficient. `anyio` is a transitive dependency of
`httpx`/`starlette`, so its pytest plugin still auto-registers globally and kept
interfering with pytest-asyncio's loop management (the banner still listed `anyio-4.13.0`).

**Action:** disable the anyio plugin outright via pytest `addopts = "-p no:anyio"` in
`pyproject.toml`. `pytest-asyncio` with `asyncio_mode = "auto"` handles all async test
execution on its own.

### 4. Pinpointing the remaining hang
Even with the plugin disabled, some hang remained. To locate it, `pytest-timeout` was
temporarily installed and the suite run with `--timeout=30 --timeout-method=thread -v`.
Verbose output showed the suite always froze at **`test_websocket.py`**, the first file to
use the `sync_client` fixture.

### 5. Root cause of the `sync_client` hang: background `maintenance_loop`
`sync_client` builds a Starlette `TestClient`, which starts the ASGI **lifespan in a
background thread**. That lifespan launches `maintenance_loop()`, which does
`asyncio.sleep(30)` and then touches the database via the shared `StaticPool` connection.
That background thread's event loop **contended with pytest-asyncio's event loop for the
single shared SQLite connection**, deadlocking.

**Action:** in the `sync_client` fixture, monkey-patch `maintenance_loop` to a no-op
coroutine so the lifespan's background task never touches the shared DB connection during
tests (restored after the fixture).

---

## Final resolution

The combined fix (as developed on `security/infra-hardening-fix`):

1. **Pin test deps** in `pyproject.toml`: `pytest==8.3.4`, `pytest-asyncio==0.24.0`,
   `aiosqlite==0.20.0`.
2. **Disable the anyio pytest plugin**: `addopts = "-p no:anyio"` in
   `[tool.pytest.ini_options]` (belt-and-suspenders: also pass `-p no:anyio` on the CI
   command line).
3. **Remove all `pytest.mark.anyio` markers** (15 files) — rely solely on
   `pytest-asyncio` `asyncio_mode = "auto"`.
4. **No-op `maintenance_loop`** in the `sync_client` fixture so the lifespan background
   thread never contends for the shared SQLite connection.
5. **CI timeout guard**: `timeout-minutes: 15` on the `test-ai-pinochle` job.

**Result:** the suite completed in **~87 s**, 301/302 passing. The single failure
(`test_leave_to_lobby_closes_socket`) is a pre-existing race in that test, unrelated to
the deadlock.

---

## Current status on `main` (important)

This fix **was not merged**. The infrastructure-security work shipped via PR #59 from a
sibling branch (`security/infra-hardening`) that did **not** contain these test fixes, and
`main` today still has:

- Loose version bounds (`pytest>=8.3`, `pytest-asyncio>=0.24`, `aiosqlite>=0.20`).
- `pytestmark = pytest.mark.anyio` in all 15 test files.
- `anyio` installed, `asyncio_mode = "auto"`, and **no** `-p no:anyio`.
- No `maintenance_loop` guard in `sync_client`.

`main`'s last ai-pinochle CI run (PR #59) happened to pass in ~114 s because pip resolved
to compatible versions at that moment, and CI's per-game change detection means the
`test-ai-pinochle` job only runs when `apps/ai-pinochle/**` changes. **The latent deadlock
is therefore un-exercised, not fixed.** A future dependency resolution or a change that
re-runs the job could reintroduce the multi-hour hang.

**Recommendation:** apply resolution steps 1–5 to `main` proactively (a small, low-risk
change that matches backgammon's known-good setup), rather than waiting for the deadlock to
resurface.

---

## Lessons learned

1. **Pin test-tooling versions.** Loose `>=` bounds on `pytest`/`pytest-asyncio`/`aiosqlite`
   turned a green suite into a time bomb. Test infrastructure should be pinned (and kept in
   sync across the FastAPI apps) so CI is reproducible.
2. **Don't run two async pytest plugins at once.** `anyio` + `pytest-asyncio` with
   `asyncio_mode = "auto"` is a deadlock trap. Pick one (`pytest-asyncio` here), remove
   `pytest.mark.anyio`, and disable the anyio plugin (`-p no:anyio`) since it auto-registers
   as a transitive dep of httpx/starlette.
3. **A hang is a bug, not "slow." Add a timeout so it fails fast.** `timeout-minutes` on the
   CI job and a per-test `--timeout` during diagnosis turn a 6-hour silent hang into a quick,
   localizable failure. Add the CI timeout permanently.
4. **Beware background tasks started by the ASGI lifespan in tests.** `TestClient` runs the
   lifespan in a background thread; long-lived loops (`maintenance_loop`) that touch a shared
   test DB connection contend with the test event loop. Neutralize such background work in
   test fixtures.
5. **Copy the setup from an app that already works.** Backgammon's async test setup was the
   reference for "known-good" versions and plugin configuration — reaching for it earlier
   would have shortened the investigation.
6. **A "green" run can hide an intermittent deadlock,** especially with unpinned deps and
   change-detection that skips the job. Passing once is not proof the class of bug is gone.
7. **Capture hard-won diagnoses before deleting the branch that holds them.** This root
   cause lived only in the commit messages and inline comments of an unmerged branch; without
   this writeup it would have been lost. Prefer landing the fix (or at least the note) on
   `main`.

---

## References

- Fix branch (unmerged): `security/infra-hardening-fix` — commits `2569e00`, `a2ff759`,
  `78e1110`, `53ac69d`, `afd7937`, `7a94df5`.
- Related merged work: PR #59 (`security/infra-hardening`) — infra hardening only, without
  these test fixes.
- Reference-good async test setup: `apps/backgammon/backend` (pytest-asyncio, no anyio).
