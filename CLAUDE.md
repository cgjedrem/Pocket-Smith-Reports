# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

Self-hosted personal-finance reporting for PocketSmith. A Python 3.13 FastAPI backend (`src/budget_api/`)
syncs PocketSmith data into local JSON snapshots under the git-ignored `data/private/`. A React 19 + Vite
client (`client/`) shows monthly and 12-month ("Mega") reports with PDF export, plus Bills, Budget/Runway
and Lifestyle Creep dashboards. The repository is published as open source; the data never leaves the machine.

## Commands

Development is on Windows PowerShell: no `&&`/`||`; capture `$LASTEXITCODE` right after each native command
(`uv`, `pnpm`, `git`, `gh`) and gate the next step on it. Write files as UTF-8 without BOM.

```powershell
uv sync                                   # backend deps (CI uses: uv sync --locked)
.\scripts\run_api.ps1 -Port 8100          # API on 127.0.0.1; the script default is 8000
cd client; pnpm install --frozen-lockfile # pnpm only (pinned via packageManager, use corepack)
pnpm dev                                  # Vite on port 5200, client calls http://localhost:8100
pnpm build                                # tsc -b && vite build (the only type check)
pnpm test                                 # vitest run
docker compose up --build -d              # API + nginx frontend on http://127.0.0.1:8080
```

Python tests (the CI command; `pythonpath = ["src"]` comes from `pyproject.toml`):

```powershell
uv run pytest src/mega/tests src/v4_pipeline/tests src/mom/tests src/budget_api/tests -q
uv run pytest src/mega/tests src/v4_pipeline/tests src/mom/tests src/budget_api/tests -m "not pdf_renderer" -q
uv run pytest src/budget_api/tests/test_sync.py -q     # one file; add -k <name> for one test
cd client; pnpm test tests/SyncPage.test.tsx           # one client test file
```

- The second form is what CI runs on Windows: `pdf_renderer` tests need native WeasyPrint libraries (Pango,
  Cairo, GDK-PixBuf). Install them on Windows only with `scripts\install-weasyprint-msys2.ps1
  -ExpectedSha256 <official sha>`.
- There is no lint script on either side. `pre-commit` (trailing whitespace, large files, private keys,
  gitleaks) is the local guard; CI also runs CodeQL, and gitleaks only when the repository is public.
- CI (`.github/workflows/ci.yml`) must pass on Ubuntu and Windows (Python 3.13) and for the client (Node 22).
- The README still names ports 8001/5174 and omits `src/budget_api/tests`; `client/vite.config.ts`,
  `client/src/api/client.ts` and CI are the source of truth.

## Architecture

- **Backend layers** (`src/budget_api/`): `routers/` parse requests and delegate, with no business logic;
  `services/` own sync, report, bills, runway, lifestyle-creep and PDF logic; `models/` hold the pydantic
  request/response contracts. `main.py` flattens validation errors (422 to 400 with one `detail` string,
  and a fixed message on runway routes so caller values are never echoed) and holds the CORS allow-list.
- **Report pipelines are shared libraries.** `src/v4_pipeline/` (single month accounting and HTML),
  `src/mega/` (12-month) and `src/mom/` (month-over-month sections and charts) started as CLIs. The API
  services (`report_builder`, `mega_builder`, `report_pdf`, `mega_pdf`) import them through `sys.path`
  injection, so a change in a pipeline changes both API output and PDFs. `src/legacy/` is the old v7 code.
- **Data flow:** `ps_client` (GET-only) -> `sync_runner` -> monthly raw snapshots and derived bills/economy
  history in `data/private/` via `storage` (atomic replace) -> builders -> report JSON with a
  `contract_version` marker -> client. Config also lives there (`account_mappings.json`,
  `category_roles.json`, `partner_labels.json`, `split_config.json`, `runway_config.json`).
- **Input contract** (`src/input_contract.py`): exact filenames only, live `YYYY-MM_ps_raw.json` and
  synthetic `sample_<mon>_<year>.json`. No glob, fallback or partial-period build.
- **Shared styling:** backend HTML/PDF rendering reads `client/src/styles/report-shared.scss`; the API
  Docker image copies that one client file. Changing it changes the PDFs.
- **Client:** data fetching lives in `client/src/api/*.ts`; components stay thin. The client never
  reclassifies categories or computes totals the server did not send. Money fields added by newer features
  are decimal strings. The global "Hide amounts" toggle must mask every monetary value without refetching.
- **Docker:** only the nginx frontend is published, bound to loopback, and it proxies `/api/` (the build
  sets `VITE_API_URL` to empty). Private data sits in a named volume, separate from the working tree.

## Rules that span files

- **Tracked files are synthetic-only** (`docs/DATA_POLICY.md`, constitution principle I). Never commit
  PocketSmith exports, sync output, `.env`, keys, generated reports (`out/`, `/reports/`) or anything from
  `data/private/` or `data/raw/`. Fixtures use `Partner A`/`Partner B`, reserved synthetic ID ranges and
  deterministic payees. Keep real data and credentials out of evidence, logs and PR text too.
- **No personal identifiers anywhere in the tracked tree**, in content, paths or base64 literals.
  `src/mom/tests/test_lg002_identifier_containment.py` fails CI otherwise. Its only carve-outs are
  `.charter/`, `.specify/`, `LICENSE`, `docs/open-source-launch-gates.md` and
  `docs/specs/001-depersonalize-identifiers/`. Agent files, docs and this file are scanned like source,
  so write no owner names, handles or user-profile paths in them.
- **Before publishing anything**, sweep `out/`, `data/private/` and `docs/specs/**/out/` as described in
  `docs/open-source-launch-gates.md`.
- **Fail closed.** Missing, partial, legacy or ambiguous data returns an explicit unavailable reason. Never
  zero-fill, shift windows or fabricate history; GET and Retry routes never sync or repair. Readers reject
  stored reports with an absent or unknown `contract_version`.
- **PocketSmith client stays hardened** (`services/ps_client.py`, `src/live_sync.py`): GET only, redirects
  rejected, exact `https://api.pocketsmith.com/v2/` URLs, capped pagination, 30 s timeouts. The API key
  lives only in the git-ignored `.env` (`API_KEY`) or the Docker private volume.
- **Local-first:** the API has no authentication. Keep uvicorn on `127.0.0.1` and CORS on the localhost
  allow-list; do not expose it without an explicit decision.
- **Do not run live sync without authorization.** `GET /api/sync` calls the real PocketSmith API. Missing
  credentials or renderer means a check is `blocked`, not a reason to substitute other evidence.
  `docker compose down -v` deletes all private data and the stored key.
- **Evidence is reported separately** as static review, build, automated tests, runtime integration and user
  acceptance (`CONTRIBUTING.md`). A passing build or unit test does not prove browser, live or PDF
  behaviour. After any fix, affected rows reopen as `not-run`.
- **Approvals:** evidence never authorizes commit, push, merge or release; stop at the agreed approval
  boundary. Single maintainer, so self-merge is allowed, but constitution amendments need a PR, a version
  bump and a Sync Impact Report.
- **Workflow:** feature work goes through Spec Kit (specify -> plan -> tasks -> implement) with artifacts
  in `docs/specs/`, governed by `.specify/memory/constitution.md`. Conventional Commits
  (`<type>(<scope>): <subject>`). One change per PR; new code comes with tests; dependency pins move only
  in deliberate changes (the constitution's version numbers are stale, `pyproject.toml` wins).
- **pnpm only** in `client/`, one lockfile, `pnpm dlx` instead of `npx`.

## Claude Code agent team

- `.claude/agents/`: `architect`, `coordinator`, `backend-dev`, `frontend-dev`, `code-explorer`,
  `qa-reviewer`, `tasker`, `editor`. `architect` is the default main agent (`.claude/settings.json`): intake,
  Spec Kit authoring and multi-spec work. It does not write code itself: it delegates implementation to
  `coordinator`, which delegates to the specialists. `claude --agent coordinator` starts a session directly
  on the coordinator.
- `.claude/skills/`: the ENSO shared skills and workflow skills the agents reference, plus
  `mega-recommendations` and `dream` (memory consolidation). `dream` runs on Sonnet in a forked context, and
  `.claude/settings.json` wires its session hooks. `memory.md`, `docs/memory/` and
  `docs/dreams/` are local only and git-ignored: this repository is public, so never commit them.
- Agents and skills are installed by APM from ENSO (`enso-skills-and-scripts`,
  `packages/pocket-smith-reports`). Change the ENSO package and run `apm install`; do not hand-edit the
  installed files.
