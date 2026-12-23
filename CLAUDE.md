# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Web Shortcut Manager — a self-hosted personal productivity panel (SPA + REST API) combining: link shortcuts by category, a local documentation browser/editor, a Markdown notepad with Mermaid, a Kanban board, an EPUB library/reader, and a task scheduler with sound alarms + push notifications. Single-user, session-cookie auth, no multi-tenancy.

## Commands

**Backend** (FastAPI, Python 3.12)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8001
```
Swagger UI at `http://localhost:8001/docs`. No test suite or linter is configured for the backend.

**Frontend** (Vue 3 + Vite)
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build
npm run preview
```
No test suite or linter is configured for the frontend. `vite.config.js` proxies `/api` to `http://localhost:${VITE_BACKEND_PORT:-8001}` (strips the `/api` prefix); set `VITE_BACKEND_PORT` if the backend runs elsewhere.

**Docker (full stack)**
```bash
docker compose up --build   # http://localhost:3000
docker compose down         # stop
docker compose down -v      # stop + wipe volumes (destroys SQLite db and uploads)
```
Nginx serves the SPA and reverse-proxies `/api/*` to `backend:8000` (internal only, not exposed on the host).

## Architecture

**Two-service split**: `frontend/` (Vue 3 SPA, Nginx in prod) talks to `backend/` (FastAPI) only via `/api/*`. All frontend HTTP calls are plain `fetch('/api/...')` — no axios, no generated client.

**Auth is a single hardcoded user + in-memory sessions** (`backend/routes/auth.py`): credentials come from env vars `WS_USER_NAME`/`WS_USER_EMAIL`/`WS_PASSWORD_HASH` (salted PBKDF2-SHA256, generate with `python -m routes.auth`), loaded from the real environment or the git-ignored `backend/.env` (see `backend/.env.example`; mounted read-only in `docker-compose.yml`) — never put credentials back in code; login returns 503 if unset, sessions live in an in-process dict (`_sessions`), not the database — they reset on backend restart, don't scale across workers. Auth uses an `httponly` cookie (`ws_session`), not a bearer token. `app.py` wires every router except `auth_router` behind `Depends(get_current_user)` — any new backend route must be added to `app.py`'s `include_router` with that same dependency to stay protected. Frontend mirrors this in `router/index.js`'s `beforeEach` guard + `store/auth.js` (`checked` flag avoids re-hitting `/auth/me` on every navigation).

**Persistence is split between SQLite and localStorage by design** (see `docs/SDD.md` §8 for rationale): categories/shortcuts/ebooks/projects/wiki pages live in SQLite via SQLAlchemy (`backend/database.py`); Kanban, the global Markdown notepad, the JSON viewer and the task scheduler are `localStorage`-only (`kanban-data`/`kanban-board-title`, `md-editor-content`, `ws_json_viewer`, `ws_scheduled_tasks`) with no backend involvement at all. Don't assume a feature has an API just because others do — check whether it's a localStorage-only module first.

**Local Documentation Browser (`/docs`, `backend/routes/projects.py`) is the only feature that touches the host filesystem directly.** A `Project` row just stores a `local_path` string; the backend reads/writes real files on disk under that path. This is the one place path-traversal matters in this codebase:
- `_resolve_safe_path()` in `projects.py` resolves the requested path against the project's `local_path` via `os.path.realpath` and rejects anything that escapes it (400). Any new endpoint touching project files must route through it.
- `_to_fs_path()` translates Windows-style paths (`D:\...`) to WSL mount paths (`/mnt/d/...`) *only* when touching disk — the stored/displayed path stays exactly as the user typed it. Translation happens before the safe-path check, so both path styles get traversal protection.
- Only `.md`/`.markdown` files can be read or written (400 otherwise); the directory tree walk skips `.git`, `node_modules`, `__pycache__`, `.venv`, `dist`, `build`, and dotfolders.
- This feature assumes the backend runs with direct host filesystem access (dev mode) — `docker-compose.yml` does not mount arbitrary host folders, so it won't work as-is in the current Docker setup.

**Two independent Markdown renderers exist on purpose, not by accident**: `MarkdownEditor.vue` (global notepad, `Ctrl+M`, localStorage-backed) and `DocMarkdownPanel.vue` (per-file editor for the `/docs` feature, disk-backed via `projects.py`, explicit save/`Ctrl+S`, no autosave). They were kept separate because their persistence models differ enough to not be worth unifying (see `docs/SDD.md` / `docs/PR-007-documentacao-local.md` "Decisões de Design"). Both use `marked` for parsing and lazy-load `mermaid` (`import('mermaid')`) to render ` ```mermaid ` fences as SVG after render. `DocMarkdownPanel.vue` additionally lazy-loads `highlight.js`, registering only `csharp`, `python`, `javascript`, `json`, `yaml`, `sql` (plus common aliases) to keep the initial bundle small — each language is its own Rollup chunk (see `manualChunks` in `vite.config.js`).

**Kanban, Markdown notepad and JSON viewer are routed pages** (`/kanban` → `components/KanbanBoard.vue`, `/markdown` → `components/MarkdownEditor.vue`, `/json` → `views/JsonTools.vue`), linked from `SideMenu.vue`; `Ctrl+K`/`Ctrl+M`/`Ctrl+J` navigate there (pressing again on the same page goes back to `/shortcuts`). Only `TaskScheduler`, `TaskAlarm`, `EpubFlipReader` and the card/value modals still use `Teleport → body` overlays (`Ctrl+A` toggles the scheduler, `Esc` closes modals). Don't assume everything reachable from the UI has a route — check `SideMenu.vue` and `App.vue` for teleported panels first.

**Theme system** (`store/theme.js`) sets CSS custom properties on `document.documentElement` plus a `data-theme` attribute; three themes (`light` — the default teal/navy design —, `dark`, `code`) persisted to `localStorage` (`app-theme`), not tied to `prefers-color-scheme`. Component CSS must use the tokens (`--bg`, `--bg2`, `--bg3`, `--text`, `--text2`, `--accent`, `--accent-soft`, `--border`, `--hover`, `--side-*` for the always-dark sidebar) instead of hardcoded colors, and reuse the UI primitives in `style.css` (`.btn`, `.btn-primary`, `.seg`, `.card`, `.page-head`/`.page-title`/`.page-actions`, `.input`).

**Scheduler alarm sound is synthesized, not sampled**: `composables/useAlarmSound.js` generates tones via Web Audio `OscillatorNode`/`GainNode` (three patterns: `gentle`, `default`, `urgent`) — there are no audio files to swap out. Recurrence math (`calcNext` in `store/scheduler.js`) loops interval steps until the next future fire time (weekdays skip Sat/Sun); `catchUpRecurrence` on init/save rolls past occurrences forward without firing. A `_fired` Set within `checkAlarms()`'s 30s poll interval prevents double-firing in the same cycle.

**JSON viewer** (`views/JsonTools.vue`, `components/JsonTreeNode.vue`) keeps all logic in pure, Vue-free functions in `utils/json.js` (testable with plain `node`): a strict → NDJSON → hand-written lenient parser chain (reports applied fixes and exact line/column errors), table discovery (`findTableSources`) that turns nested collections into dependent tables via wildcard paths (`WILD = Symbol('*')`, e.g. `$.users[*].orders`), and row keys joined with ` › ` so "go to parent row" is just a `=key` filter on the parent's key column. Parsed data is held with `markRaw`/`shallowRef` on purpose (multi-MB documents). The tree node component injects its state from the page via `provide('jvTree')`, and the `jv-*` styles in `JsonTools.vue` are intentionally unscoped so the recursive child can use them. See `docs/PR-008-visualizador-json.md`.

**Wiki (`/wiki`, `views/Wiki.vue`, `backend/routes/wiki.py`) stores manual pages as sanitized HTML in SQLite** (`wiki_pages`, hierarchical via `parent_id`/`position`; images in `upload/wiki/` as `wiki_images`). Key invariants (see `docs/PR-010-wiki-manuais.md`):
- All HTML goes through the whitelist in `utils/wikiHtml.js` (`sanitizeWikiHtml`) on paste, save *and* render — if you allow a new tag/class/attribute in the editor, add it there or it is silently stripped. Callout labels come from CSS (`styles/wiki-content.css`), not markup.
- Flows are `<figure class="wiki-flow" data-flow="{json}">`; the SVG is never stored — `hydrateFlows()` regenerates it from JSON via `utils/flow.js` (pure, node-testable), shared by the editor (`WikiFlowEditor.vue`), reading view and export.
- Images are resized client-side to ≤ 2 MB (`utils/image.js`); the backend only re-checks size + magic bytes (no Pillow). Image URLs use the UUID filename (`/api/wiki/images/{uuid}.{ext}`), not the DB id — SQLite reuses ids and the response is cached `immutable`. Orphan cleanup scans *all* pages' content for references before deleting.
- `WikiEditor.vue` builds lists, tables, callouts and flows by hand: Chrome's `execCommand('insertUnorderedList')` inside a `<p>` yields `<p><ul>` and breaks the document. The editor `stopPropagation`s Ctrl+K/M/J/A so `SideMenu.vue`'s global shortcuts don't fire while typing.
- `styles/wiki-content.css` is also embedded via `?raw` into exported HTML — keep it app-independent (tokens with fallbacks only).

**Wiki MCP server (`mcp/`, see `mcp/README.md` and `docs/PR-011-mcp-wiki.md`)** lets Claude on Windows/WSL write wiki manuals. It is dependency-free Node (hand-rolled stdio JSON-RPC in `wiki-mcp.mjs`; no `npm install`) so Windows `node` can run it straight from `\\wsl.localhost\...`. `mcp/markdown.mjs` converts Markdown (+ `> [!WARNING]` callouts, `[[Page]]` links, ```mermaid flowchart → wiki flow) into the exact HTML dialect `sanitizeWikiHtml` accepts — keep the two in sync when adding wiki markup. It imports `frontend/src/utils/flow.js` for `autoLayout`, which is why `frontend/package.json` has `"type": "module"` (don't remove it). Auth: the `/wiki` router uses `get_wiki_user` (cookie **or** `Authorization: Bearer`, checked against `WS_WIKI_TOKEN_SHA256`); the bearer token must never be accepted on other routers. Images > 2 MB are shrunk via `powershell.exe` System.Drawing (works from WSL through interop).

**EPUB reader** (`EpubFlipReader.vue`, epubjs) relies on the URL ending in `.epub` (`/ebooks/{id}/book.epub`) to make epubjs use archive/zip mode instead of per-resource HTTP fetches — don't change that route shape without checking this dependency. The reader iframe is sandboxed *without* `allow-scripts`, deliberately blocking any embedded EPUB scripts.

**Reference docs worth reading before large changes**: `docs/SDD.md` (architecture, data model, design rationale) and `docs/PR-00N-*.md` (one doc per historical feature PR, each with a "Decisões de Design" and "Limitações Conhecidas" section explaining *why*, not just *what*). These are more current/detailed than the top-level README in places — e.g. `auth`, `theme`, and the `/docs` feature aren't reflected in the README's module table yet.
