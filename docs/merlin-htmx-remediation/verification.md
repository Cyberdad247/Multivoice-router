# Verification & Governance Contract: `htmx-docs`

- **Contract ID:** `VER-HTMX-DOCS-V1`
- **Applies To:** `BP-HTMX-DOCS-REMEDIATION-V1` (`blueprint.md`) & `TASK-HTMX-DOCS-SRDL-V1` (`task.md`)
- **Enforcement:** Automated server verification checks + Wave 3 Human-in-the-Loop (HITL) Checkpoint

---

## 1. Topological & Structural Invariants (DAG Integrity)

| Check ID | Invariant | Verification Method | Required Outcome |
| :--- | :--- | :--- | :--- |
| `INV-DAG-01` | **Acyclic Dependency Graph** | Kahn's topological sort across all nodes (`T0-1`..`T4-1`) | `visitedCount === totalNodes` (0 cycles) |
| `INV-DAG-02` | **Valid Edge References** | Every `dep` in `node.dependencies` resolves to an existing node in an earlier wave | 0 dangling or backward wave references |
| `INV-DAG-03` | **Contract Cross-Reference Parity** | Every task ID in `task.md` references a valid pillar in `blueprint.md` and a check in `verification.md` | 100% traceability coverage |
| `INV-DAG-04` | **Parallel Lane Isolation** | Wave 1 parallel lanes (`T1-1`/`T1-2` vs `T1-3` vs `T1-4`) declare explicit conflict boundaries before Wave 2 merge | Zero uncoordinated concurrent writes |

---

## 2. Functional & Canonical Parity Checks (`htmx-docs`)

| Check ID | Target Pillar | Test Assertion | Command / Probe |
| :--- | :--- | :--- | :--- |
| `VER-SSR-01` | `BP-A` | Direct `GET /docs/architecture` (no `HX-Request` header) returns HTTP 200 containing `<!DOCTYPE html>`, `<aside class="sidebar">`, rendered doc HTML, and header `Vary: HX-Request`. | `curl -i http://localhost:8484/docs/architecture` |
| `VER-SSR-02` | `BP-A` | HTMX `GET /docs/architecture` with `HX-Request: true` returns HTTP 200 fragment `<div class="doc-fragment">` (no `<html>` wrapper) and matching `ETag`. | `curl -i -H "HX-Request: true" http://localhost:8484/docs/architecture` |
| `VER-NAV-01` | `BP-B` | `GET /docs/wave-0` returns HTTP 200 with `DOC-WAVE-0` front-matter badge instead of `N011` 404. | `go test ./pkg/htmxdocs -run TestWave0Route` |
| `VER-AIR-01` | `BP-C` | `templates/index.html` contains zero `unpkg.com` or `fonts.googleapis.com` script/stylesheet references; `/static/vendor/htmx.min.js` serves HTTP 200. | Static grep + `curl -I /static/vendor/htmx.min.js` |
| `VER-REL-01` | `BP-B` | Bare-metal `cmd/server` reloads modified `pkg/htmxdocs/docs/*.md` via `fsnotify` without restarting binary; `deploy/build.sh` compiles `./cmd/server` cleanly. | `go test ./pkg/htmxdocs -run TestDirFSReload` |

---

## 3. Security & Resilience Invariants

| Check ID | Target Pillar | Attack / Load Payload | Expected Enforcement |
| :--- | :--- | :--- | :--- |
| `SEC-XSS-01` | `BP-D` | `POST /api/mcp` with `cmd=<img src=x onerror=alert(1)>` | Response body contains `&lt;img` escaped entity; zero raw `<img` or `<script` tags |
| `SEC-XSS-02` | `BP-D` | Front-matter `id` / `title` containing `"><script>alert(1)</script>` | Escaped via `html.EscapeString` in both `LoadAndRenderDoc` and `searchHandler` |
| `SEC-RL-01` | `BP-D` | Burst 150 concurrent requests from single IP to `/api/search?q=dag` | Excess requests rejected with HTTP `429 Too Many Requests` and `Retry-After` header |
| `SEC-HDR-01` | `BP-D` | Any `/docs/*` or `/api/*` response | Includes `X-Content-Type-Options: nosniff` and `Content-Security-Policy` |

---

## 4. SearchDispatcher & WebMCP Protocol Verification

| Check ID | Target Pillar | Test Assertion | Expected Outcome |
| :--- | :--- | :--- | :--- |
| `VER-CB-01` | `BP-E` | Unset `CLOUDBRAIN_URL` -> `GET /api/cloudbrain/status` and `POST /api/cloudbrain/search` | Returns `status: "DEGRADED_LOCAL_ONLY"`, `degraded: true`, zero synthetic `CB-ARCH-404` / `MEM-VEC-109` mocks |
| `VER-MCP-01` | `BP-E` | `POST /api/mcp` JSON-RPC 2.0 `tools/call` for all 5 tools in `/.well-known/mcp.json` | Each tool (`search_docs`, `get_doc`, `verify_doc_hash`, `search_cloudbrain`, `cloudbrain_status`) returns valid JSON-RPC `result` |

---

## 5. Human-in-the-Loop (HITL) Approval Gate Policy

- **Trigger:** Wave 3 (`T3-2`) automatically pauses orchestration after `T3-1` completes whenever security (`BP-D`) or routing (`BP-A`) diffs are included.
- **Required Evidence Before Approval:**
  1. Zero failed automated verification checks (`INV-DAG-*`, `VER-*`, `SEC-*`).
  2. Valid SHA-256 checksums across `blueprint.md`, `task.md`, `verification.md`, and `bootstrap-dag.md`.
- **Operator Actions:**
  - `Approve & Continue` → Unlocks Wave 4 (`T4-1`) and seals final provenance receipt.
  - `Flag for Revision` → Halts Wave 4, records operator notes, and marks target nodes for re-execution.
