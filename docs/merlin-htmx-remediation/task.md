# Task Queue: `htmx-docs` Bio-Kinetic Swarm Remediation

- **Queue ID:** `TASK-HTMX-DOCS-SRDL-V1`
- **Topology:** 5-Wave Acyclic Topological DAG (`bootstrap-dag.md`)
- **Contract Reference:** `blueprint.md` · `verification.md`

---

## Wave 0 — Canonical Foundation & Tree Deduplication (Sequential Freeze)

- [ ] **T0-1 · Deduplicate Asset Trees & Fix Build Target**
  - **Owner:** Lady Mnemosyne (`lady-mnemosyne`)
  - **Blueprint Pillar:** `BP-B`
  - **Dependencies:** `[]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/{docs,templates,static}`, `tools/htmx-docs/deploy/build.sh`
  - **Deliverable:** Remove duplicate root `docs/`, `templates/`, `static/` folders so `pkg/htmxdocs/` is the single canonical source; update `deploy/build.sh` to build `./cmd/server`.

- [ ] **T0-2 · Normalize & Embed `wave-0.md`**
  - **Owner:** Lady Mnemosyne (`lady-mnemosyne`)
  - **Blueprint Pillar:** `BP-B`
  - **Dependencies:** `["T0-1"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/docs/wave-0.md`, `tools/htmx-docs/pkg/htmxdocs/templates/index.html`
  - **Deliverable:** Add `wave-0.md` with strict `N002` YAML front matter (`id: DOC-WAVE-0`, `title`, `author`, `date`, `status`, `tags`) so the sidebar link `/docs/wave-0` resolves cleanly with HTTP 200.

---

## Wave 1 — Parallel Bio-Kinetic Implementation Tracks (3 Concurrent Lanes)

- [ ] **T1-1 · Dual-Mode SSR Shell & `Vary: HX-Request` Negotiation**
  - **Owner:** Sir Boris (`sir-boris`)
  - **Blueprint Pillar:** `BP-A`
  - **Dependencies:** `["T0-2"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/handlers.go`, `tools/htmx-docs/pkg/htmxdocs/templates/index.html`
  - **Deliverable:** Update `docsHandler` to check `r.Header.Get("HX-Request") == "true"`; return fragment on HTMX calls and full hydrated HTML shell on direct/reload requests, always emitting `Vary: HX-Request`.

- [ ] **T1-2 · Offline Profile C Vendoring (HTMX + Fonts)**
  - **Owner:** Sir Boris (`sir-boris`)
  - **Blueprint Pillar:** `BP-C`
  - **Dependencies:** `["T0-1"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/static/vendor/htmx.min.js`, `tools/htmx-docs/pkg/htmxdocs/templates/index.html`, `tools/htmx-docs/pkg/htmxdocs/static/styles.css`
  - **Deliverable:** Replace `unpkg.com` HTMX script and external Google Fonts links with local `/static/vendor/htmx.min.js` and self-hosted/local font stacks.

- [ ] **T1-3 · XSS Escaping & Token Bucket Rate Limiter Middleware**
  - **Owner:** Sir Codex (`sir-codex`)
  - **Blueprint Pillar:** `BP-D`
  - **Dependencies:** `["T0-1"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/ratelimit.go`, `tools/htmx-docs/pkg/htmxdocs/handlers.go`, `tools/htmx-docs/pkg/htmxdocs/loader.go`, `tools/htmx-docs/pkg/htmxdocs/search.go`
  - **Deliverable:** Escape all HTML interpolations with `html.EscapeString` (or `html/template`), wrap `/api/*` in a per-IP Token Bucket limiter (50 req/s, burst 100, HTTP 429), and add CSP / `nosniff` headers.

- [ ] **T1-4 · Wire `SearchDispatcher`, Live CloudBrain & JSON-RPC WebMCP**
  - **Owner:** Sir Helio (`sir-helio`)
  - **Blueprint Pillar:** `BP-E`
  - **Dependencies:** `["T0-1"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/app.go`, `tools/htmx-docs/pkg/htmxdocs/search_provider.go`, `tools/htmx-docs/pkg/htmxdocs/cloudbrain_search.go`, `tools/htmx-docs/pkg/htmxdocs/mcp_manifest.go`
  - **Deliverable:** Wire `SearchDispatcher` into `NewApp()`, replace hardcoded `queryCloudBrainSynthetic` stubs with live HTTP + graceful `DEGRADED_LOCAL_ONLY` fallback, and route `/api/mcp` JSON-RPC 2.0 calls to all 5 tools declared in `/.well-known/mcp.json`.

---

## Wave 2 — Runtime Loader Coherence & Bare-Metal Sync

- [ ] **T2-1 · Dual `os.DirFS` / `embed.FS` Loader & Live `fsnotify` Reload**
  - **Owner:** Sir Codex (`sir-codex`)
  - **Blueprint Pillar:** `BP-B`
  - **Dependencies:** `["T1-1", "T1-3", "T1-4"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/loader.go`, `tools/htmx-docs/pkg/htmxdocs/watcher.go`, `tools/htmx-docs/cmd/server/main.go`, `tools/htmx-docs/api/index.go`
  - **Deliverable:** Inject `os.DirFS("pkg/htmxdocs")` in `cmd/server/main.go` so `fsnotify` reloads live disk changes cleanly, while keeping zero-I/O `embed.FS` for Vercel serverless `api/index.go`.

---

## Wave 3 — Automated Verification & Human-in-the-Loop (HITL) Gate

- [ ] **T3-1 · Execute Full Contract, Security & Parity Verification Suite**
  - **Owner:** Lady Mnemosyne (`lady-mnemosyne`)
  - **Blueprint Pillar:** `VER-ALL`
  - **Dependencies:** `["T1-2", "T2-1"]`
  - **Target Files:** `tools/htmx-docs/pkg/htmxdocs/*_test.go`, `docs/merlin-htmx-remediation/verification.md`
  - **Deliverable:** Run Kahn's cycle check, deep-link SSR parity tests, XSS injection payload rejection tests, rate-limit burst tests, offline zero-CDN audit, and WebMCP JSON-RPC contract checks.

- [ ] **T3-2 · Human-in-the-Loop (HITL) Security & Routing Approval Gate**
  - **Owner:** Arch-Sovereign Operator (`hitl-gate`)
  - **Blueprint Pillar:** `GOV-HITL`
  - **Dependencies:** `["T3-1"]`
  - **Target Files:** `docs/merlin-htmx-remediation/verification.md`
  - **Deliverable:** Explicit operator sign-off (`Approve & Continue` vs `Flag for Revision`) after inspecting Wave 1–3 diffs and verification assertions.

---

## Wave 4 — Provenance Seal & Portable Release Packaging

- [ ] **T4-1 · Seal SHA-256 Provenance Receipt & Export Remediation Bundle**
  - **Owner:** Sir Helio (`sir-helio`)
  - **Blueprint Pillar:** `REL-SEAL`
  - **Dependencies:** `["T3-2"]`
  - **Target Files:** `docs/merlin-htmx-remediation/*`, `tools/htmx-docs/deploy/build.sh`
  - **Deliverable:** Compute aggregate SHA-256 digests across `blueprint.md`, `task.md`, `verification.md`, and `bootstrap-dag.md`, emit final release receipt, and package deployable artifacts.
