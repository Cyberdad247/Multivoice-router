---
id: DOC-WAVE-0
title: Wave 0 Interface Freeze
author: Lady Mnemosyne
date: 2026-10-04
status: frozen
tags: [wave-0, contracts, routes, n002, htmx]
---

# WAVE 0: Interface Freeze

This document defines the canonical HTTP, Front Matter, and verification contracts for the `htmx-docs` hypermedia service.

## N001: HTTP Routes & Dual-Mode Negotiation

| Route | Mode | Behavior |
| :--- | :--- | :--- |
| `GET /` | Full Shell | Serves the offline-ready `index.html` layout with vendored `/static/vendor/htmx.min.js`. |
| `GET /docs/:slug` | Dual SSR / HTMX | Inspects `HX-Request: true`. Returns `<div class="doc-fragment">` on HTMX swaps and wraps inside the full HTML shell on direct visits/reloads, always emitting `Vary: HX-Request`. |
| `POST /api/search` | Fragment / JSON | Queries the lock-free inverted index with `html.EscapeString` output or JSON when `Accept: application/json`. |
| `POST /api/cloudbrain/search` | Unified Dispatcher | Executes `SearchDispatcher` across `LocalProvider` and optional live `CloudBrainProvider`, degrading honestly when offline. |
| `POST /api/mcp` | WebMCP JSON-RPC / HTMX | Dispatches JSON-RPC 2.0 `tools/call` across all 5 tools declared in `/.well-known/mcp.json` and escapes form inputs. |
| `GET /healthz` | Health | Returns `200 OK` with runtime mode (`embed.FS` or `os.DirFS`). |
| `GET /api/vcl` | Verification Ledger | Returns SHA-256 document hashes and corpus aggregate digest with `ETag` / `304`. |

## N002: Front Matter Contract

Every document under `pkg/htmxdocs/docs/*.md` must include YAML front matter with required `id` and `title` fields plus ISO-8601 `date`, `status`, and classification `tags`.
