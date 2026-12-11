# Merlin Bootstrap DAG: `htmx-docs` Parallel Bio-Kinetic Orchestration

- **DAG ID:** `MERLIN-DAG-HTMX-REMEDIATION-01`
- **Scheduler:** Kahn's Topological Frontier Scheduler with Parallel `Promise.all` Wave Dispatch
- **Critical Path:** `T0-1 -> T0-2 -> T1-1 -> T2-1 -> T3-1 -> T3-2 -> T4-1` (7 hops, 5 waves)
- **Peak Concurrency:** 4 concurrent nodes in Wave 1 across 3 bio-kinetic developer lanes

---

## 1. Visual Topological DAG

```mermaid
flowchart LR
    subgraph W0[Wave 0 · Foundation Freeze]
        T0_1[T0-1: Deduplicate Assets & Fix build.sh\nLady Mnemosyne]
        T0_2[T0-2: Normalize & Embed wave-0.md\nLady Mnemosyne]
        T0_1 --> T0_2
    end

    subgraph W1[Wave 1 · Parallel Bio-Kinetic Tracks]
        T1_1[T1-1: Dual SSR Shell & Vary Header\nSir Boris]
        T1_2[T1-2: Offline Profile C Vendoring\nSir Boris]
        T1_3[T1-3: XSS Escaping & Rate Limiter\nSir Codex]
        T1_4[T1-4: SearchDispatcher & WebMCP RPC\nSir Helio]
    end

    subgraph W2[Wave 2 · Runtime Coherence]
        T2_1[T2-1: Dual DirFS/EmbedFS & fsnotify\nSir Codex]
    end

    subgraph W3[Wave 3 · Verification & HITL Gate]
        T3_1[T3-1: Full Parity & Security Suite\nLady Mnemosyne]
        T3_2[T3-2: HITL Security & Routing Gate\nOperator]
        T3_1 --> T3_2
    end

    subgraph W4[Wave 4 · Provenance Seal]
        T4_1[T4-1: SHA-256 Receipt & Export Bundle\nSir Helio]
    end

    T0_2 --> T1_1
    T0_1 --> T1_2
    T0_1 --> T1_3
    T0_1 --> T1_4
    T1_1 --> T2_1
    T1_3 --> T2_1
    T1_4 --> T2_1
    T1_2 --> T3_1
    T2_1 --> T3_1
    T3_2 --> T4_1
```

---

## 2. Parallel Bio-Kinetic Orchestration Logic

1. **Topological Readiness (`computeFrontier`):**
   - On initialization, the orchestrator validates acyclicity with Kahn's algorithm (`inDegree` map + queue) and refuses to execute if any cycle or dangling dependency exists.
   - A node is eligible for execution if and only if all `dependencies` are in `verified` status.
2. **Parallel Wave Execution (`dispatchWave`):**
   - All eligible nodes in the lowest unfinished wave launch simultaneously via `Promise.all`, grouped by bio-kinetic developer lane (`Sir Boris`, `Sir Codex`, `Sir Helio`, `Lady Mnemosyne`).
   - Each worker streams structured SSE events (`node:started`, `node:log`, `node:verified`, `wave:paused_hitl`, `wave:completed`, `run:completed`) back to connected Camelot Hub clients.
3. **Human-in-the-Loop Gate (`T3-2`):**
   - When the frontier reaches `T3-2`, the scheduler transitions run status to `paused_hitl`, emits `wave:paused_hitl`, and awaits an explicit `POST /api/merlin/dag/hitl` decision (`approve` or `revise`).
4. **Live Disk Synchronization:**
   - Every run reads the live workspace files (`blueprint.md`, `task.md`, `verification.md`, `bootstrap-dag.md`), verifies cross-references and required section coverage, and computes fresh SHA-256 digests so the provenance ledger reflects the exact files on disk.
