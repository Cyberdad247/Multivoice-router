# Blueprint: `htmx-docs` Canonical Alignment & Hardening

- **Blueprint ID:** `BP-HTMX-DOCS-REMEDIATION-V1`
- **Target Module:** `Cyberdad247/Camelot-Ecosystem/tools/htmx-docs`
- **Canonical Baselines:** `bigskysoftware/htmx/www` (`htmx.org`) · Camelot `WAVE_0_FREEZE.md` · `ARCHITECTURE_AUDIT.md`
- **Architect:** Merlin (`MERLIN_Ω`)
- **Governance Mode:** 5-Wave Topological DAG with Parallel Bio-Kinetic Swarm & Wave-3 HITL Gate

---

## 1. Executive Architectural Objective

Close every verified structural, security, and operational divergence between `tools/htmx-docs` (Go 1.23 serverless + bare-metal hypermedia server deployed on Vercel) and the canonical `htmx.org` / Camelot specifications—preserving zero-framework hypermedia speed while achieving full deep-link resilience, offline Profile C compliance, XSS/DDoS protection, and genuine CloudBrain/WebMCP execution.

## 2. Target Architecture Remediation Pillars

### Pillar A: Dual-Mode SSR & HTMX Deep-Link Negotiation (`BP-A`)
- **Problem:** `templates/index.html` uses `hx-get="/docs/:slug"` with `hx-push-url="true"`, but `docsHandler` (`pkg/htmxdocs/handlers.go`) unconditionally returns a bare HTML fragment (`<div class="doc-fragment">`). Direct URL visits or hard browser reloads render unstyled fragments without CSS, navigation, or HTMX.
- **Specification:**
  - Inspect `r.Header.Get("HX-Request") == "true"`.
  - When `HX-Request: true`: return the cached `<div class="doc-fragment">` HTML fragment with `Vary: HX-Request` and `ETag`.
  - When absent (direct navigation, crawler, or browser refresh): compose the full `templates/index.html` shell via `html/template` with the rendered document injected inside `<main id="content">` and a matching dynamic `<title>`.
  - Always include `Vary: HX-Request` on `/docs/*` responses so Vercel Edge / CDN caches never serve a fragment to a full-page request or vice versa.

### Pillar B: Single-Source Asset Tree, `wave-0.md`, & Dual Loader (`BP-B`)
- **Problem:** `docs/`, `templates/`, and `static/` are duplicated at both `tools/htmx-docs/` and `tools/htmx-docs/pkg/htmxdocs/`. The sidebar link `/docs/wave-0` 404s because `WAVE_0_FREEZE.md` is outside `pkg/htmxdocs/docs/`. `loader.go` reads from immutable `//go:embed` (`DocsFS`), making `fsnotify` hot-reload in `watcher.go` ineffective, and `deploy/build.sh` targets `.` instead of `./cmd/server`.
- **Specification:**
  - Establish `tools/htmx-docs/pkg/htmxdocs/{docs,templates,static}` as the sole canonical asset root; remove duplicated root copies.
  - Embed `wave-0.md` (normalized with valid `N002` YAML front matter: `id`, `title`, `author`, `date`, `status`, `tags`) inside `pkg/htmxdocs/docs/`.
  - Introduce a configurable `fs.FS` source in `pkg/htmxdocs/loader.go` (`os.DirFS` when running bare-metal via `cmd/server/main.go`; embedded `DocsFS` when running on Vercel Serverless via `api/index.go`) so `fsnotify` invalidates `docCache` and truly hot-reloads modified Markdown files on bare metal.
  - Fix `deploy/build.sh` to compile `./cmd/server`.

### Pillar C: Offline Profile C Vendoring (`BP-C`)
- **Problem:** `templates/index.html` loads `htmx.org@1.9.10` from `unpkg.com` and typography from `fonts.googleapis.com`, breaking air-gapped Profile C operation.
- **Specification:**
  - Vendor `htmx.min.js` (with SHA-384 integrity hash) into `pkg/htmxdocs/static/vendor/htmx.min.js` and load it from `/static/vendor/htmx.min.js`.
  - Provide self-hosted font fallbacks / local font rules in `static/styles.css` with zero blocking third-party CDN dependencies.

### Pillar D: Security Hardening — XSS Escaping & Token Bucket Rate Limiter (`BP-D`)
- **Problem:** `mcpHandler` echoes raw `r.FormValue("cmd")` directly into `text/html`; `search.go` and `loader.go` interpolate front-matter fields without `html.EscapeString`; no HTTP rate-limiting middleware protects `/api/search`, `/api/cloudbrain/search`, or `/api/agent/dump`.
- **Specification:**
  - Enforce `html.EscapeString` (or `html/template` auto-escaping) on every dynamic interpolation across `handlers.go`, `loader.go`, and `search.go`.
  - Add per-IP Token Bucket rate-limiting middleware (`pkg/htmxdocs/ratelimit.go`, default 50 req/sec, burst 100, returning `429 Too Many Requests` + `Retry-After`) wrapped around `/api/*` in `NewApp()`, plus standard security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Content-Security-Policy`).

### Pillar E: Wired `SearchDispatcher`, Live/Degraded CloudBrain, & Real WebMCP JSON-RPC (`BP-E`)
- **Problem:** `SearchDispatcher`, `LocalProvider`, and `CloudBrainProvider` in `search_provider.go` are dead code never wired into `app.go`; `cloudbrain_search.go` returns hardcoded synthetic fixtures (`CB-ARCH-404`, `MEM-VEC-109`, `CB-KNIGHT-01`) and static `"ONLINE"` telemetry; `/api/mcp` does not dispatch the 5 tools advertised in `/.well-known/mcp.json`.
- **Specification:**
  - Wire `NewSearchDispatcher(NewLocalProvider(), NewCloudBrainProvider(os.Getenv("CLOUDBRAIN_URL")))` inside `NewApp()`.
  - Remove synthetic hardcoded hits: when `CLOUDBRAIN_URL` is configured, execute bounded HTTP search with timeout and SHA-256 Gate-G2 hash validation; when unset or unreachable, degrade cleanly to `LocalProvider` and report `degraded: true` / `status: "DEGRADED_LOCAL_ONLY"` on `/api/cloudbrain/status`.
  - Implement a real JSON-RPC 2.0 dispatcher on `/api/mcp` executing all 5 tools declared in `/.well-known/mcp.json` (`search_docs`, `get_doc`, `verify_doc_hash`, `search_cloudbrain`, `cloudbrain_status`).

---

## 3. Bio-Kinetic Developer Role Allocation

| Developer Lane | Archetype | Assigned Pillars | Target Boundary |
| :--- | :--- | :--- | :--- |
| **Sir Boris** | Hypermedia UI & SSR Architect | `BP-A`, `BP-C` | `handlers.go`, `templates/index.html`, `static/vendor/` |
| **Sir Codex** | Go Core & Zero-Trust Security | `BP-D`, `BP-B` (loader/build) | `ratelimit.go`, `handlers.go`, `loader.go`, `search.go`, `deploy/build.sh` |
| **Sir Helio** | Distributed Search & MCP Synthesis | `BP-E` | `app.go`, `search_provider.go`, `cloudbrain_search.go`, `mcp_manifest.go` |
| **Lady Mnemosyne** | Canonical Docs & Verification Steward | `BP-B` (docs tree) & Audits | `pkg/htmxdocs/docs/wave-0.md`, `verification.md`, SHA-256 VCL ledger |
