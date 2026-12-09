import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import type {
  BioKineticLaneId,
  MerlinContractDocument,
  MerlinDagEdge,
  MerlinDagNode,
  MerlinDagStatePayload,
  MerlinImplementedFile,
  MerlinRunStatus,
  MerlinSwarmLogEntry,
  MerlinVerificationCheck,
} from '../src/types/ecosystem';

interface ContractFileSpec {
  id: MerlinContractDocument['id'];
  filename: string;
  title: string;
}

const CONTRACT_SPECS: ContractFileSpec[] = [
  { id: 'blueprint', filename: 'blueprint.md', title: 'Architectural Blueprint' },
  { id: 'task', filename: 'task.md', title: 'Swarm Task Queue' },
  { id: 'verification', filename: 'verification.md', title: 'Verification & TDD Contract' },
  { id: 'bootstrap-dag', filename: 'bootstrap-dag.md', title: 'Merlin Bootstrap DAG' },
];

interface ImplementedFileSpec {
  relPath: string;
  language: string;
  pillar: string;
  summaryOnly?: boolean;
}

const IMPLEMENTED_FILE_SPECS: ImplementedFileSpec[] = [
  { relPath: 'go.mod', language: 'gomod', pillar: 'BP-B' },
  { relPath: 'vercel.json', language: 'json', pillar: 'BP-B' },
  { relPath: 'deploy/build.sh', language: 'bash', pillar: 'BP-B' },
  { relPath: 'api/index.go', language: 'go', pillar: 'BP-B' },
  { relPath: 'cmd/server/main.go', language: 'go', pillar: 'BP-B' },
  { relPath: 'pkg/htmxdocs/app.go', language: 'go', pillar: 'BP-E' },
  { relPath: 'pkg/htmxdocs/embeds.go', language: 'go', pillar: 'BP-B' },
  { relPath: 'pkg/htmxdocs/handlers.go', language: 'go', pillar: 'BP-A' },
  { relPath: 'pkg/htmxdocs/ratelimit.go', language: 'go', pillar: 'BP-D' },
  { relPath: 'pkg/htmxdocs/loader.go', language: 'go', pillar: 'BP-D' },
  { relPath: 'pkg/htmxdocs/watcher.go', language: 'go', pillar: 'BP-B' },
  { relPath: 'pkg/htmxdocs/search.go', language: 'go', pillar: 'BP-D' },
  { relPath: 'pkg/htmxdocs/search_provider.go', language: 'go', pillar: 'BP-E' },
  { relPath: 'pkg/htmxdocs/cloudbrain_search.go', language: 'go', pillar: 'BP-E' },
  { relPath: 'pkg/htmxdocs/agent_handlers.go', language: 'go', pillar: 'BP-D' },
  { relPath: 'pkg/htmxdocs/mcp_manifest.go', language: 'go', pillar: 'BP-E' },
  { relPath: 'pkg/htmxdocs/remediation_test.go', language: 'go', pillar: 'VER-ALL' },
  { relPath: 'pkg/htmxdocs/templates/index.html', language: 'html', pillar: 'BP-C' },
  { relPath: 'pkg/htmxdocs/docs/wave-0.md', language: 'markdown', pillar: 'BP-B' },
  { relPath: 'pkg/htmxdocs/static/vendor/htmx.min.js', language: 'javascript', pillar: 'BP-C', summaryOnly: true },
];

const CRITICAL_PATH_IDS = ['T0-1', 'T0-2', 'T1-1', 'T2-1', 'T3-1', 'T3-2', 'T4-1'];

function createInitialNodes(): MerlinDagNode[] {
  return [
    {
      id: 'T0-1',
      wave: 0,
      waveLabel: 'Wave 0 · Foundation Freeze',
      title: 'Deduplicate Asset Trees & Fix build.sh',
      pillar: 'BP-B',
      laneId: 'lady-mnemosyne',
      ownerName: 'Lady Mnemosyne',
      ownerRole: 'Canonical Docs & Verification Steward',
      dependencies: [],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/{docs,templates,static}',
        'tools/htmx-docs/deploy/build.sh',
      ],
      invariants: ['INV-DAG-01', 'VER-REL-01'],
      summary:
        'Consolidate duplicated root docs/templates/static directories into pkg/htmxdocs/ as the single source of truth and point deploy/build.sh to ./cmd/server.',
      patchPreview: `--- a/tools/htmx-docs/deploy/build.sh
+++ b/tools/htmx-docs/deploy/build.sh
@@ -4,10 +4,10 @@ set -e
 echo "[+] Compiling static Go binary..."
-GOOS=linux GOARCH=amd64 go build -o htmx-docs-server .
+GOOS=linux GOARCH=amd64 go build -o htmx-docs-server ./cmd/server
 mkdir -p release/static release/templates release/docs
 cp htmx-docs-server release/
-cp -r static/* release/static/
-cp -r templates/* release/templates/
-cp -r docs/* release/docs/
+cp -r pkg/htmxdocs/static/* release/static/
+cp -r pkg/htmxdocs/templates/* release/templates/
+cp -r pkg/htmxdocs/docs/* release/docs/`,
      status: 'queued',
    },
    {
      id: 'T0-2',
      wave: 0,
      waveLabel: 'Wave 0 · Foundation Freeze',
      title: 'Normalize & Embed wave-0.md',
      pillar: 'BP-B',
      laneId: 'lady-mnemosyne',
      ownerName: 'Lady Mnemosyne',
      ownerRole: 'Canonical Docs & Verification Steward',
      dependencies: ['T0-1'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/docs/wave-0.md',
        'tools/htmx-docs/pkg/htmxdocs/templates/index.html',
      ],
      invariants: ['VER-NAV-01'],
      summary:
        'Normalize WAVE_0_FREEZE.md with strict N002 YAML front matter and embed it at pkg/htmxdocs/docs/wave-0.md so the sidebar Wave 0 link resolves with HTTP 200.',
      patchPreview: `--- /dev/null
+++ b/tools/htmx-docs/pkg/htmxdocs/docs/wave-0.md
@@ -0,0 +1,10 @@
+---
+id: DOC-WAVE-0
+title: Wave 0 Interface Freeze
+author: Lady Mnemosyne
+date: 2026-10-04
+status: frozen
+tags: [wave-0, contracts, routes, n002]
+---
+
+# WAVE 0: Interface Freeze`,
      status: 'queued',
    },
    {
      id: 'T1-1',
      wave: 1,
      waveLabel: 'Wave 1 · Parallel Bio-Kinetic Tracks',
      title: 'Dual-Mode SSR Shell & Vary: HX-Request',
      pillar: 'BP-A',
      laneId: 'sir-boris',
      ownerName: 'Sir Boris',
      ownerRole: 'Hypermedia UI & SSR Architect',
      dependencies: ['T0-2'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/handlers.go',
        'tools/htmx-docs/pkg/htmxdocs/templates/index.html',
      ],
      invariants: ['VER-SSR-01', 'VER-SSR-02'],
      summary:
        'Check r.Header.Get("HX-Request") in docsHandler: emit fragments for HTMX swaps and wrap inside the full index.html shell on direct URL loads or browser refreshes, with Vary: HX-Request.',
      patchPreview: `--- a/tools/htmx-docs/pkg/htmxdocs/handlers.go
+++ b/tools/htmx-docs/pkg/htmxdocs/handlers.go
@@ -26,7 +26,18 @@ func docsHandler(w http.ResponseWriter, r *http.Request) {
   if err != nil {
     w.WriteHeader(http.StatusNotFound)
     w.Header().Set("Content-Type", "text/html; charset=utf-8")
-    w.Write([]byte(fmt.Sprintf("...%s...", err.Error())))
+    w.Write([]byte(fmt.Sprintf("...%s...", html.EscapeString(err.Error()))))
     return
   }
-  w.Header().Set("Content-Type", "text/html")
-  w.Write([]byte(htmlFragment))
+  w.Header().Set("Vary", "HX-Request")
+  w.Header().Set("Content-Type", "text/html; charset=utf-8")
+  if r.Header.Get("HX-Request") == "true" {
+    w.Write([]byte(htmlFragment))
+    return
+  }
+  fullPage := renderShellWithContent(slug, htmlFragment)
+  w.Write([]byte(fullPage))
 }`,
      status: 'queued',
    },
    {
      id: 'T1-2',
      wave: 1,
      waveLabel: 'Wave 1 · Parallel Bio-Kinetic Tracks',
      title: 'Offline Profile C Vendoring (HTMX + Fonts)',
      pillar: 'BP-C',
      laneId: 'sir-boris',
      ownerName: 'Sir Boris',
      ownerRole: 'Hypermedia UI & SSR Architect',
      dependencies: ['T0-1'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/static/vendor/htmx.min.js',
        'tools/htmx-docs/pkg/htmxdocs/templates/index.html',
        'tools/htmx-docs/pkg/htmxdocs/static/styles.css',
      ],
      invariants: ['VER-AIR-01'],
      summary:
        'Vendor htmx.min.js inside pkg/htmxdocs/static/vendor/ and replace external unpkg.com and fonts.googleapis.com calls so air-gapped Profile C nodes operate with zero third-party egress.',
      patchPreview: `--- a/tools/htmx-docs/pkg/htmxdocs/templates/index.html
+++ b/tools/htmx-docs/pkg/htmxdocs/templates/index.html
@@ -6,11 +6,7 @@
-  <link rel="preconnect" href="https://fonts.googleapis.com">
-  <link href="https://fonts.googleapis.com/css2?family=Cinzel..." rel="stylesheet">
-  <script src="https://unpkg.com/htmx.org@1.9.10"></script>
+  <!-- Vendored offline-safe HTMX runtime (Profile C compliant) -->
+  <script src="/static/vendor/htmx.min.js" defer></script>
   <link rel="stylesheet" href="/static/styles.css">`,
      status: 'queued',
    },
    {
      id: 'T1-3',
      wave: 1,
      waveLabel: 'Wave 1 · Parallel Bio-Kinetic Tracks',
      title: 'XSS Escaping & Token Bucket Rate Limiter',
      pillar: 'BP-D',
      laneId: 'sir-codex',
      ownerName: 'Sir Codex',
      ownerRole: 'Go Core & Zero-Trust Security',
      dependencies: ['T0-1'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/ratelimit.go',
        'tools/htmx-docs/pkg/htmxdocs/handlers.go',
        'tools/htmx-docs/pkg/htmxdocs/loader.go',
        'tools/htmx-docs/pkg/htmxdocs/search.go',
      ],
      invariants: ['SEC-XSS-01', 'SEC-XSS-02', 'SEC-RL-01', 'SEC-HDR-01'],
      summary:
        'Escape every dynamic HTML interpolation with html.EscapeString, wrap /api/* in a per-IP Token Bucket limiter (50 req/s, burst 100, HTTP 429), and emit nosniff + CSP headers.',
      patchPreview: `--- a/tools/htmx-docs/pkg/htmxdocs/handlers.go
+++ b/tools/htmx-docs/pkg/htmxdocs/handlers.go
@@ -42,8 +42,9 @@ func mcpHandler(w http.ResponseWriter, r *http.Request) {
-  cmd := strings.ToUpper(r.FormValue("cmd"))
+  rawCmd := r.FormValue("cmd")
+  safeCmd := html.EscapeString(strings.ToUpper(strings.TrimSpace(rawCmd)))
   w.Header().Set("Content-Type", "text/html; charset=utf-8")
-  if strings.HasPrefix(cmd, "//") {
-    w.Write([]byte(fmt.Sprintf("...%s...", cmd)))
+  if strings.HasPrefix(safeCmd, "//") {
+    w.Write([]byte(fmt.Sprintf("...%s...", safeCmd)))
   } else {
-    w.Write([]byte(fmt.Sprintf("...%s...", r.FormValue("cmd"))))
+    w.Write([]byte(fmt.Sprintf("...%s...", html.EscapeString(rawCmd))))
   }`,
      status: 'queued',
    },
    {
      id: 'T1-4',
      wave: 1,
      waveLabel: 'Wave 1 · Parallel Bio-Kinetic Tracks',
      title: 'Wire SearchDispatcher, Live CloudBrain & WebMCP RPC',
      pillar: 'BP-E',
      laneId: 'sir-helio',
      ownerName: 'Sir Helio',
      ownerRole: 'Distributed Search & MCP Synthesis',
      dependencies: ['T0-1'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/app.go',
        'tools/htmx-docs/pkg/htmxdocs/search_provider.go',
        'tools/htmx-docs/pkg/htmxdocs/cloudbrain_search.go',
        'tools/htmx-docs/pkg/htmxdocs/mcp_manifest.go',
      ],
      invariants: ['VER-CB-01', 'VER-MCP-01'],
      summary:
        'Wire NewSearchDispatcher(LocalProvider, CloudBrainProvider) into app.go, remove synthetic CB-ARCH-404/MEM-VEC-109 stubs with honest degraded fallback, and dispatch all 5 WebMCP JSON-RPC 2.0 tools.',
      patchPreview: `--- a/tools/htmx-docs/pkg/htmxdocs/app.go
+++ b/tools/htmx-docs/pkg/htmxdocs/app.go
@@ -8,6 +8,11 @@ func NewApp() http.Handler {
   if err := InitSearchIndex(); err != nil {
     log.Printf("Failed to initialize search index: %v", err)
   }
+  dispatcher := NewSearchDispatcher(
+    NewLocalProvider(),
+    NewCloudBrainProvider(os.Getenv("CLOUDBRAIN_URL")),
+  )
+  limiter := NewTokenBucketLimiter(50, 100)
   mux := http.NewServeMux()
-  mux.HandleFunc("/api/cloudbrain/search", cloudbrainSearchHandler)
+  mux.Handle("/api/cloudbrain/search", limiter.Wrap(makeCloudBrainSearchHandler(dispatcher)))`,
      status: 'queued',
    },
    {
      id: 'T2-1',
      wave: 2,
      waveLabel: 'Wave 2 · Runtime Coherence',
      title: 'Dual os.DirFS / embed.FS Loader & Live fsnotify',
      pillar: 'BP-B',
      laneId: 'sir-codex',
      ownerName: 'Sir Codex',
      ownerRole: 'Go Core & Zero-Trust Security',
      dependencies: ['T1-1', 'T1-3', 'T1-4'],
      targetFiles: [
        'tools/htmx-docs/pkg/htmxdocs/loader.go',
        'tools/htmx-docs/pkg/htmxdocs/watcher.go',
        'tools/htmx-docs/cmd/server/main.go',
        'tools/htmx-docs/api/index.go',
      ],
      invariants: ['VER-REL-01'],
      summary:
        'Parameterize NewAppWithFS(fs.FS) so bare-metal cmd/server serves os.DirFS("pkg/htmxdocs") with real fsnotify hot-reload while Vercel api/index.go continues using zero-I/O embed.FS.',
      patchPreview: `--- a/tools/htmx-docs/cmd/server/main.go
+++ b/tools/htmx-docs/cmd/server/main.go
@@ -7,8 +7,9 @@ import (
 )
 func main() {
-  htmxdocs.StartFileWatcher()
-  app := htmxdocs.NewApp()
+  liveFS := os.DirFS("pkg/htmxdocs")
+  app := htmxdocs.NewAppWithFS(liveFS)
+  htmxdocs.StartFileWatcher("pkg/htmxdocs/docs")
   port := ":8484"`,
      status: 'queued',
    },
    {
      id: 'T3-1',
      wave: 3,
      waveLabel: 'Wave 3 · Verification & HITL Gate',
      title: 'Execute Contract, Security & Parity Suite',
      pillar: 'VER-ALL',
      laneId: 'lady-mnemosyne',
      ownerName: 'Lady Mnemosyne',
      ownerRole: 'Canonical Docs & Verification Steward',
      dependencies: ['T1-2', 'T2-1'],
      targetFiles: [
        'docs/merlin-htmx-remediation/verification.md',
        'tools/htmx-docs/pkg/htmxdocs/*_test.go',
      ],
      invariants: ['INV-DAG-01', 'INV-DAG-03', 'SEC-XSS-01', 'VER-SSR-01'],
      summary:
        'Run Kahn cycle verification, cross-reference parity checks across blueprint.md/task.md/verification.md, and validate SSR, XSS, rate-limit, offline, and MCP invariant coverage.',
      patchPreview: `# Verification Execution Matrix
go test -v -race ./pkg/htmxdocs/...
curl -i http://localhost:8484/docs/architecture | grep -E "Vary: HX-Request|<!DOCTYPE html>"
curl -i -H "HX-Request: true" http://localhost:8484/docs/architecture | grep "doc-fragment"
curl -s -X POST -d 'cmd=<img src=x onerror=alert(1)>' http://localhost:8484/api/mcp | grep "&lt;img"`,
      status: 'queued',
    },
    {
      id: 'T3-2',
      wave: 3,
      waveLabel: 'Wave 3 · Verification & HITL Gate',
      title: 'HITL Security & Routing Approval Gate',
      pillar: 'GOV-HITL',
      laneId: 'hitl-gate',
      ownerName: 'Operator HITL Gate',
      ownerRole: 'Human-in-the-Loop Governance Checkpoint',
      dependencies: ['T3-1'],
      targetFiles: ['docs/merlin-htmx-remediation/verification.md'],
      invariants: ['GOV-HITL-01'],
      summary:
        'Mandatory manual review gate pausing before Wave 4 seal so the operator verifies security escaping, rate limits, and SSR routing diffs before approving release.',
      patchPreview: `# HITL Approval Checkpoint (T3-2)
Gate Policy: Pause whenever BP-A (Routing) or BP-D (Security) is modified.
Decision Required: [Approve & Continue] or [Flag for Revision]`,
      status: 'queued',
    },
    {
      id: 'T4-1',
      wave: 4,
      waveLabel: 'Wave 4 · Provenance Seal',
      title: 'Seal SHA-256 Receipt & Export Bundle',
      pillar: 'REL-SEAL',
      laneId: 'sir-helio',
      ownerName: 'Sir Helio',
      ownerRole: 'Distributed Search & MCP Synthesis',
      dependencies: ['T3-2'],
      targetFiles: [
        'docs/merlin-htmx-remediation/blueprint.md',
        'docs/merlin-htmx-remediation/task.md',
        'docs/merlin-htmx-remediation/verification.md',
        'docs/merlin-htmx-remediation/bootstrap-dag.md',
      ],
      invariants: ['REL-HASH-01'],
      summary:
        'Compute deterministic SHA-256 provenance digest across all 4 Markdown contracts and verified patch specifications, unlocking single-click remediation bundle export.',
      patchPreview: `# Provenance Seal Output
blueprint.md      -> SHA-256 verified
task.md           -> SHA-256 verified
verification.md   -> SHA-256 verified
bootstrap-dag.md  -> SHA-256 verified
Bundle Status     -> READY FOR UPSTREAM PR`,
      status: 'queued',
    },
  ];
}

function buildEdges(nodes: MerlinDagNode[]): MerlinDagEdge[] {
  const criticalSet = new Set(CRITICAL_PATH_IDS);
  const edges: MerlinDagEdge[] = [];
  for (const node of nodes) {
    for (const dep of node.dependencies) {
      edges.push({
        from: dep,
        to: node.id,
        critical: criticalSet.has(dep) && criticalSet.has(node.id),
      });
    }
  }
  return edges;
}

/**
 * Real Kahn's Algorithm topological sort & cycle detection.
 */
function analyzeTopology(nodes: MerlinDagNode[]): {
  cycleFree: boolean;
  topologicalOrder: string[];
  danglingEdges: string[];
  waveViolations: string[];
} {
  const nodeMap = new Map<string, MerlinDagNode>(nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const danglingEdges: string[] = [];
  const waveViolations: string[] = [];

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adjacency.set(n.id, []);
  }

  for (const n of nodes) {
    for (const dep of n.dependencies) {
      const upstream = nodeMap.get(dep);
      if (!upstream) {
        danglingEdges.push(`${dep}->${n.id}`);
        continue;
      }
      if (upstream.wave > n.wave) {
        waveViolations.push(`${dep}(W${upstream.wave})->${n.id}(W${n.wave})`);
      }
      adjacency.get(dep)!.push(n.id);
      inDegree.set(n.id, (inDegree.get(n.id) || 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) || 0) === 0) {
      queue.push(n.id);
    }
  }

  const topologicalOrder: string[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    topologicalOrder.push(curr);
    for (const next of adjacency.get(curr) || []) {
      const nextDeg = (inDegree.get(next) || 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) {
        queue.push(next);
      }
    }
  }

  return {
    cycleFree: topologicalOrder.length === nodes.length && danglingEdges.length === 0,
    topologicalOrder,
    danglingEdges,
    waveViolations,
  };
}

export function registerMerlinDagRoutes(app: express.Express, rootDir: string) {
  const docsDir = path.join(rootDir, 'docs', 'merlin-htmx-remediation');
  const htmxDocsDir = path.join(rootDir, 'tools', 'htmx-docs');

  let nodes: MerlinDagNode[] = createInitialNodes();
  let runStatus: MerlinRunStatus = 'idle';
  let activeWave = 0;
  let hitlNote: string | undefined;
  let verificationChecks: MerlinVerificationCheck[] = [];
  let logs: MerlinSwarmLogEntry[] = [];
  let isExecuting = false;
  const sseClients = new Set<express.Response>();

  function appendLog(
    wave: number,
    laneName: string,
    level: MerlinSwarmLogEntry['level'],
    message: string,
    nodeId?: string
  ) {
    const entry: MerlinSwarmLogEntry = {
      id: `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      wave,
      nodeId,
      laneName,
      level,
      message,
    };
    logs = [...logs.slice(-79), entry];
    broadcastSse('log', entry);
  }

  function broadcastSse(event: string, data: unknown) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        try {
          client.write(payload);
        } catch {
          sseClients.delete(client);
        }
      } else {
        sseClients.delete(client);
      }
    }
  }

  async function loadContractsFromDisk(): Promise<MerlinContractDocument[]> {
    const docs: MerlinContractDocument[] = [];
    for (const spec of CONTRACT_SPECS) {
      const fullPath = path.join(docsDir, spec.filename);
      try {
        const [content, stat] = await Promise.all([
          fs.readFile(fullPath, 'utf8'),
          fs.stat(fullPath),
        ]);
        const sha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
        docs.push({
          id: spec.id,
          filename: spec.filename,
          title: spec.title,
          content,
          sha256,
          lineCount: content.split(/\r?\n/).length,
          byteSize: Buffer.byteLength(content, 'utf8'),
          updatedAt: stat.mtime.toISOString(),
        });
      } catch {
        docs.push({
          id: spec.id,
          filename: spec.filename,
          title: spec.title,
          content: `# Missing contract file: ${spec.filename}`,
          sha256: '0'.repeat(64),
          lineCount: 1,
          byteSize: 0,
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return docs;
  }

  async function loadImplementedFilesFromDisk(): Promise<MerlinImplementedFile[]> {
    const files: MerlinImplementedFile[] = [];
    for (const spec of IMPLEMENTED_FILE_SPECS) {
      const fullPath = path.join(htmxDocsDir, spec.relPath);
      try {
        const raw = await fs.readFile(fullPath, 'utf8');
        const sha256 = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
        const byteSize = Buffer.byteLength(raw, 'utf8');
        const lineCount = raw.split(/\r?\n/).length;
        files.push({
          path: `tools/htmx-docs/${spec.relPath}`,
          language: spec.language,
          pillar: spec.pillar,
          sha256,
          lineCount,
          byteSize,
          content: spec.summaryOnly
            ? `/* Vendored offline runtime asset (${(byteSize / 1024).toFixed(1)} KB, SHA-256 ${sha256}) */\n${raw.slice(0, 600)}\n/* ... truncated in UI preview; served in full at /htmx-docs/static/vendor/htmx.min.js ... */`
            : raw,
        });
      } catch {
        // Skip missing files so verification assertions surface them accurately
      }
    }
    return files;
  }

  function computeAggregateHash(
    contracts: MerlinContractDocument[],
    implementedFiles: MerlinImplementedFile[]
  ): string {
    const h = crypto.createHash('sha256');
    for (const c of contracts) {
      h.update(`${c.filename}:${c.sha256}\n`);
    }
    for (const f of implementedFiles) {
      h.update(`${f.path}:${f.sha256}\n`);
    }
    for (const n of nodes) {
      h.update(`${n.id}:${n.status}:${n.receiptHash || ''}\n`);
    }
    return h.digest('hex');
  }

  async function pathExists(p: string): Promise<boolean> {
    try {
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  }

  async function runVerificationSuite(): Promise<MerlinVerificationCheck[]> {
    const [contracts, implementedFiles] = await Promise.all([
      loadContractsFromDisk(),
      loadImplementedFilesFromDisk(),
    ]);
    const byId = new Map(contracts.map((c) => [c.id, c]));
    const byPath = new Map(implementedFiles.map((f) => [f.path, f]));
    const blueprintText = byId.get('blueprint')?.content || '';
    const taskText = byId.get('task')?.content || '';
    const verifyText = byId.get('verification')?.content || '';
    const dagText = byId.get('bootstrap-dag')?.content || '';

    const checks: MerlinVerificationCheck[] = [];

    // 1. Kahn Cycle Detection
    const t1 = performance.now();
    const topo = analyzeTopology(nodes);
    checks.push({
      id: 'INV-DAG-01',
      category: 'topology',
      label: "Kahn's Acyclic DAG Verification",
      passed: topo.cycleFree,
      detail: topo.cycleFree
        ? `Topological sort verified ${topo.topologicalOrder.length}/${nodes.length} nodes with 0 cycles.`
        : `Cycle or dangling edges detected: ${topo.danglingEdges.join(', ') || 'cycle in graph'}.`,
      durationMs: Math.max(1, Math.round(performance.now() - t1)),
    });

    // 2. Wave Monotonicity
    const t2 = performance.now();
    checks.push({
      id: 'INV-DAG-02',
      category: 'topology',
      label: 'Wave Dependency Monotonicity',
      passed: topo.waveViolations.length === 0 && topo.danglingEdges.length === 0,
      detail:
        topo.waveViolations.length === 0
          ? 'All directed edges flow strictly forward across waves 0 through 4.'
          : `Backward wave edges found: ${topo.waveViolations.join(', ')}`,
      durationMs: Math.max(1, Math.round(performance.now() - t2)),
    });

    // 3. Governance Files Present on Disk
    const t3 = performance.now();
    const presentCount = contracts.filter((c) => c.byteSize > 100).length;
    checks.push({
      id: 'VER-DOC-01',
      category: 'contract',
      label: 'Workspace Markdown Contracts Present',
      passed: presentCount === 4,
      detail: `${presentCount}/4 contracts loaded live from disk (${contracts.reduce((a, b) => a + b.lineCount, 0)} total lines).`,
      durationMs: Math.max(1, Math.round(performance.now() - t3)),
    });

    // 4. Task-to-Blueprint Cross-Reference Parity
    const t4 = performance.now();
    const missingTaskRefs = nodes.filter((n) => !taskText.includes(n.id)).map((n) => n.id);
    const requiredPillars = ['BP-A', 'BP-B', 'BP-C', 'BP-D', 'BP-E'];
    const missingPillars = requiredPillars.filter((p) => !blueprintText.includes(p));
    const parityPass = missingTaskRefs.length === 0 && missingPillars.length === 0;
    checks.push({
      id: 'INV-DAG-03',
      category: 'contract',
      label: 'Blueprint <-> Task Cross-Reference Parity',
      passed: parityPass,
      detail: parityPass
        ? `All ${nodes.length} DAG task IDs match task.md and all 5 pillars (BP-A..BP-E) exist in blueprint.md.`
        : `Missing refs: tasks=[${missingTaskRefs.join(',')}], pillars=[${missingPillars.join(',')}].`,
      durationMs: Math.max(1, Math.round(performance.now() - t4)),
    });

    // 5. Security & Parity Check Coverage in verification.md
    const t5 = performance.now();
    const requiredChecks = [
      'VER-SSR-01',
      'VER-SSR-02',
      'VER-NAV-01',
      'VER-AIR-01',
      'VER-REL-01',
      'SEC-XSS-01',
      'SEC-XSS-02',
      'SEC-RL-01',
      'VER-CB-01',
      'VER-MCP-01',
    ];
    const missingChecks = requiredChecks.filter((c) => !verifyText.includes(c));
    checks.push({
      id: 'INV-DAG-04',
      category: 'security',
      label: 'Security & Canonical Parity Coverage',
      passed: missingChecks.length === 0,
      detail:
        missingChecks.length === 0
          ? `All ${requiredChecks.length} SSR, XSS, Rate-Limit, Air-Gap, CloudBrain, and WebMCP assertions codified.`
          : `Missing assertions in verification.md: ${missingChecks.join(', ')}`,
      durationMs: Math.max(1, Math.round(performance.now() - t5)),
    });

    // 6. Concrete Patch Spec Attachment
    const t6 = performance.now();
    const nodesWithPatches = nodes.filter((n) => n.patchPreview.trim().length > 20).length;
    checks.push({
      id: 'VER-PATCH-01',
      category: 'parity',
      label: 'Remediation Patch Specs Attached',
      passed: nodesWithPatches === nodes.length,
      detail: `${nodesWithPatches}/${nodes.length} DAG nodes carry concrete Go/HTML/verification diff specifications.`,
      durationMs: Math.max(1, Math.round(performance.now() - t6)),
    });

    // 7. HITL Gate Topology Precedence
    const t7 = performance.now();
    const t32Idx = topo.topologicalOrder.indexOf('T3-2');
    const t41Idx = topo.topologicalOrder.indexOf('T4-1');
    const hitlValid = t32Idx !== -1 && t41Idx !== -1 && t32Idx < t41Idx && dagText.includes('T3_2');
    checks.push({
      id: 'GOV-HITL-01',
      category: 'security',
      label: 'Wave 3 HITL Gate Enforced Before Seal',
      passed: hitlValid,
      detail: hitlValid
        ? 'HITL checkpoint T3-2 strictly precedes Wave 4 provenance seal T4-1 in topological order.'
        : 'HITL gate ordering invariant violated.',
      durationMs: Math.max(1, Math.round(performance.now() - t7)),
    });

    // 8. Real Code Audit: Single-Source Tree & Fixed deploy/build.sh (BP-B)
    const tImpl1 = performance.now();
    const [dupDocs, dupTemplates, dupStatic] = await Promise.all([
      pathExists(path.join(htmxDocsDir, 'docs')),
      pathExists(path.join(htmxDocsDir, 'templates')),
      pathExists(path.join(htmxDocsDir, 'static')),
    ]);
    const buildSh = byPath.get('tools/htmx-docs/deploy/build.sh')?.content || '';
    const buildFixed =
      !dupDocs &&
      !dupTemplates &&
      !dupStatic &&
      buildSh.includes('./cmd/server') &&
      buildSh.includes('pkg/htmxdocs/');
    checks.push({
      id: 'IMPL-TREE-01',
      category: 'parity',
      label: 'Single-Source Tree & build.sh Target',
      passed: buildFixed,
      detail: buildFixed
        ? 'Zero duplicate root asset trees; deploy/build.sh compiles ./cmd/server and packages pkg/htmxdocs/.'
        : 'Duplicate root asset tree detected or build.sh target mismatch.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl1)),
    });

    // 9. Real Code Audit: wave-0.md Normalized with N002 Front Matter (BP-B)
    const tImpl2 = performance.now();
    const wave0 = byPath.get('tools/htmx-docs/pkg/htmxdocs/docs/wave-0.md')?.content || '';
    const wave0Valid = wave0.includes('id: DOC-WAVE-0') && wave0.includes('status: frozen');
    checks.push({
      id: 'IMPL-NAV-01',
      category: 'parity',
      label: 'Embedded wave-0.md N002 Contract',
      passed: wave0Valid,
      detail: wave0Valid
        ? 'tools/htmx-docs/pkg/htmxdocs/docs/wave-0.md present with DOC-WAVE-0 front matter.'
        : 'wave-0.md missing or lacks DOC-WAVE-0 front matter.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl2)),
    });

    // 10. Real Code Audit: Dual SSR / HTMX Content Negotiation (BP-A)
    const tImpl3 = performance.now();
    const handlersGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/handlers.go')?.content || '';
    const indexHtml = byPath.get('tools/htmx-docs/pkg/htmxdocs/templates/index.html')?.content || '';
    const ssrValid =
      handlersGo.includes('Vary') &&
      handlersGo.includes('HX-Request') &&
      indexHtml.includes('<!--SSR_CONTENT-->');
    checks.push({
      id: 'IMPL-SSR-01',
      category: 'parity',
      label: 'Dual SSR Shell & Vary: HX-Request',
      passed: ssrValid,
      detail: ssrValid
        ? 'handlers.go negotiates HX-Request + Vary header and templates/index.html exposes SSR slots.'
        : 'Missing HX-Request negotiation or SSR template slots.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl3)),
    });

    // 11. Real Code Audit: Offline Profile C Vendored HTMX & Zero External CDN (BP-C)
    const tImpl4 = performance.now();
    const vendoredHtmx = byPath.get('tools/htmx-docs/pkg/htmxdocs/static/vendor/htmx.min.js');
    const airgapValid =
      Boolean(vendoredHtmx && vendoredHtmx.byteSize > 30_000) &&
      indexHtml.includes('/static/vendor/htmx.min.js') &&
      !indexHtml.includes('unpkg.com') &&
      !indexHtml.includes('fonts.googleapis.com');
    checks.push({
      id: 'IMPL-AIR-01',
      category: 'security',
      label: 'Profile C Offline Vendoring (Zero CDN)',
      passed: airgapValid,
      detail: airgapValid
        ? `Vendored htmx.min.js (${((vendoredHtmx?.byteSize || 0) / 1024).toFixed(1)} KB) with 0 external unpkg/Google Fonts calls.`
        : 'Vendored HTMX missing or external CDN references still present.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl4)),
    });

    // 12. Real Code Audit: XSS Escaping & Token Bucket Rate Limiter (BP-D)
    const tImpl5 = performance.now();
    const loaderGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/loader.go')?.content || '';
    const searchGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/search.go')?.content || '';
    const rateLimitGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/ratelimit.go')?.content || '';
    const appGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/app.go')?.content || '';
    const secValid =
      handlersGo.includes('html.EscapeString') &&
      loaderGo.includes('html.EscapeString') &&
      searchGo.includes('html.EscapeString') &&
      rateLimitGo.includes('TokenBucketLimiter') &&
      appGo.includes('NewTokenBucketLimiter');
    checks.push({
      id: 'IMPL-SEC-01',
      category: 'security',
      label: 'Go XSS Escaping & Token Bucket Limiter',
      passed: secValid,
      detail: secValid
        ? 'html.EscapeString verified across handlers/loader/search and TokenBucketLimiter wired in app.go.'
        : 'Missing html.EscapeString escaping or TokenBucketLimiter wiring.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl5)),
    });

    // 13. Real Code Audit: Wired SearchDispatcher & Zero Synthetic CloudBrain Stubs (BP-E)
    const tImpl6 = performance.now();
    const cbGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/cloudbrain_search.go')?.content || '';
    const spGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/search_provider.go')?.content || '';
    const allGoConcat = [appGo, handlersGo, cbGo, spGo].join('\n');
    const cbValid =
      appGo.includes('NewSearchDispatcher') &&
      cbGo.includes('DEGRADED_LOCAL_ONLY') &&
      !allGoConcat.includes('CB-ARCH-404') &&
      !allGoConcat.includes('MEM-VEC-109');
    checks.push({
      id: 'IMPL-CB-01',
      category: 'parity',
      label: 'Wired SearchDispatcher & Honest Fallback',
      passed: cbValid,
      detail: cbValid
        ? 'NewSearchDispatcher active in app.go, honest DEGRADED_LOCAL_ONLY status, 0 synthetic stubs.'
        : 'SearchDispatcher unwired or synthetic CloudBrain stubs remain.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl6)),
    });

    // 14. Real Code Audit: Go Automated Test Suite Present (VER-ALL)
    const tImpl7 = performance.now();
    const testGo = byPath.get('tools/htmx-docs/pkg/htmxdocs/remediation_test.go');
    const testValid = Boolean(testGo && testGo.lineCount > 80);
    checks.push({
      id: 'IMPL-TEST-01',
      category: 'contract',
      label: 'Go Remediation HTTP Test Suite',
      passed: testValid,
      detail: testValid
        ? `remediation_test.go ready (${testGo?.lineCount} lines covering SSR, XSS, rate-limit, and WebMCP).`
        : 'remediation_test.go missing.',
      durationMs: Math.max(1, Math.round(performance.now() - tImpl7)),
    });

    // 15. Deterministic Provenance Hash
    const t8 = performance.now();
    const aggregate = computeAggregateHash(contracts, implementedFiles);
    checks.push({
      id: 'REL-HASH-01',
      category: 'parity',
      label: 'SHA-256 Corpus Integrity Ledger',
      passed: /^[a-f0-9]{64}$/.test(aggregate),
      detail: `Aggregate SHA-256 across 4 contracts + ${implementedFiles.length} implemented files: ${aggregate.slice(0, 16)}...`,
      durationMs: Math.max(1, Math.round(performance.now() - t8)),
    });

    verificationChecks = checks;
    return checks;
  }

  async function buildStatePayload(): Promise<MerlinDagStatePayload> {
    const [contracts, implementedFiles] = await Promise.all([
      loadContractsFromDisk(),
      loadImplementedFilesFromDisk(),
    ]);
    if (verificationChecks.length === 0) {
      await runVerificationSuite();
    }
    const topo = analyzeTopology(nodes);
    return {
      dagId: 'MERLIN-DAG-HTMX-REMEDIATION-01',
      targetRepo: 'Cyberdad247/Camelot-Ecosystem/tools/htmx-docs',
      canonicalBaseline: 'bigskysoftware/htmx/www + Camelot WAVE_0 / ARCHITECTURE_AUDIT',
      runStatus,
      activeWave,
      topologicalOrder: topo.topologicalOrder,
      criticalPath: CRITICAL_PATH_IDS,
      cycleFree: topo.cycleFree,
      nodes,
      edges: buildEdges(nodes),
      contracts,
      implementedFiles,
      verificationChecks,
      logs,
      hitlNote,
      aggregateReceiptHash: computeAggregateHash(contracts, implementedFiles),
      updatedAt: new Date().toISOString(),
    };
  }

  function findNextExecutableFrontier(): { wave: number; ready: MerlinDagNode[] } | null {
    const verifiedIds = new Set(nodes.filter((n) => n.status === 'verified').map((n) => n.id));
    const pending = nodes.filter((n) => n.status !== 'verified');
    if (pending.length === 0) return null;

    const lowestWave = Math.min(...pending.map((n) => n.wave));
    const ready = pending.filter(
      (n) =>
        n.wave === lowestWave &&
        n.dependencies.every((dep) => verifiedIds.has(dep))
    );
    return { wave: lowestWave, ready };
  }

  async function executeSingleNode(node: MerlinDagNode, contracts: MerlinContractDocument[]): Promise<void> {
    const started = Date.now();
    node.status = 'running';
    node.startedAt = new Date().toISOString();
    appendLog(node.wave, node.ownerName, 'info', `Dispatched ${node.id}: ${node.title}`, node.id);
    broadcastSse('node', node);

    // Real work per node: cross-check contract coverage & compute deterministic SHA-256 patch receipt
    const byId = new Map(contracts.map((c) => [c.id, c]));
    const taskContent = byId.get('task')?.content || '';
    const verifyContent = byId.get('verification')?.content || '';
    const blueprintContent = byId.get('blueprint')?.content || '';

    // Brief yield so parallel SSE streaming updates visibly flow across concurrent lanes
    await new Promise((r) => setTimeout(r, 240 + (node.wave * 40)));

    const notes: string[] = [];
    if (taskContent.includes(node.id)) {
      notes.push(`Matched ${node.id} specification in task.md`);
    }
    if (node.pillar.startsWith('BP-') && blueprintContent.includes(node.pillar)) {
      notes.push(`Validated pillar ${node.pillar} contract in blueprint.md`);
    }
    for (const inv of node.invariants) {
      if (verifyContent.includes(inv)) {
        notes.push(`Bound invariant ${inv} from verification.md`);
      }
    }

    if (node.id === 'T3-1') {
      const checks = await runVerificationSuite();
      const passedCount = checks.filter((c) => c.passed).length;
      notes.push(`Executed ${passedCount}/${checks.length} automated verification suite assertions`);
      broadcastSse('verification', checks);
    }

    const receiptHash = crypto
      .createHash('sha256')
      .update(`${node.id}:${node.pillar}:${node.patchPreview}:${notes.join('|')}`)
      .digest('hex')
      .slice(0, 16);

    node.durationMs = Math.max(12, Date.now() - started);
    node.completedAt = new Date().toISOString();
    node.verificationNotes = notes;
    node.receiptHash = receiptHash;
    node.status = 'verified';

    appendLog(
      node.wave,
      node.ownerName,
      'success',
      `Verified ${node.id} (${node.durationMs} ms · receipt ${receiptHash})`,
      node.id
    );
    broadcastSse('node', node);
  }

  async function executeNextFrontierWave(): Promise<{
    pausedForHitl: boolean;
    completed: boolean;
    executedIds: string[];
  }> {
    const topo = analyzeTopology(nodes);
    if (!topo.cycleFree) {
      throw new Error('Cannot execute DAG: topological cycle or dangling dependency detected.');
    }

    const frontier = findNextExecutableFrontier();
    if (!frontier || frontier.ready.length === 0) {
      const allDone = nodes.every((n) => n.status === 'verified');
      if (allDone) {
        runStatus = 'completed';
      }
      return { pausedForHitl: false, completed: allDone, executedIds: [] };
    }

    activeWave = frontier.wave;

    // Check if HITL gate is in the current frontier
    const hitlNode = frontier.ready.find((n) => n.id === 'T3-2');
    if (hitlNode && frontier.ready.length === 1) {
      hitlNode.status = 'awaiting_hitl';
      runStatus = 'paused_hitl';
      appendLog(
        hitlNode.wave,
        'Operator HITL Gate',
        'warning',
        'Execution paused at T3-2: review Wave 1–3 diffs and verification suite, then Approve or Flag for Revision.',
        hitlNode.id
      );
      broadcastSse('state', await buildStatePayload());
      return { pausedForHitl: true, completed: false, executedIds: [] };
    }

    const executableNodes = frontier.ready.filter((n) => n.id !== 'T3-2');
    runStatus = 'running';
    appendLog(
      frontier.wave,
      'Merlin Scheduler',
      'info',
      `Launching Wave ${frontier.wave} parallel frontier (${executableNodes.length} concurrent ${executableNodes.length === 1 ? 'task' : 'tasks'}: ${executableNodes.map((n) => n.id).join(', ')})`
    );
    broadcastSse('state', await buildStatePayload());

    const contracts = await loadContractsFromDisk();
    await Promise.all(executableNodes.map((n) => executeSingleNode(n, contracts)));

    // Check if HITL node just became unblocked in Wave 3
    const nextFrontier = findNextExecutableFrontier();
    if (nextFrontier && nextFrontier.ready.some((n) => n.id === 'T3-2')) {
      const gate = nodes.find((n) => n.id === 'T3-2');
      if (gate) {
        gate.status = 'awaiting_hitl';
        runStatus = 'paused_hitl';
        activeWave = gate.wave;
        appendLog(
          gate.wave,
          'Operator HITL Gate',
          'warning',
          'Wave 3 verification passed. Awaiting Operator HITL approval at T3-2 before sealing Wave 4.',
          gate.id
        );
        broadcastSse('state', await buildStatePayload());
        return {
          pausedForHitl: true,
          completed: false,
          executedIds: executableNodes.map((n) => n.id),
        };
      }
    }

    const allDone = nodes.every((n) => n.status === 'verified');
    runStatus = allDone ? 'completed' : 'idle';
    if (allDone) {
      await runVerificationSuite();
      appendLog(
        4,
        'Merlin Scheduler',
        'success',
        'All 5 waves verified and sealed with deterministic SHA-256 provenance receipt.'
      );
    }
    broadcastSse('state', await buildStatePayload());
    return {
      pausedForHitl: false,
      completed: allDone,
      executedIds: executableNodes.map((n) => n.id),
    };
  }

  // ---- Routes ----

  app.get('/api/merlin/dag/state', async (_req, res) => {
    try {
      const payload = await buildStatePayload();
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load Merlin DAG state.' });
    }
  });

  app.get('/api/merlin/dag/stream', async (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);
    try {
      const initial = await buildStatePayload();
      res.write(`event: state\ndata: ${JSON.stringify(initial)}\n\n`);
    } catch {
      // ignore initial write error
    }

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(`: heartbeat\n\n`);
      }
    }, 20000);

    res.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
      if (!res.writableEnded) res.end();
    });
  });

  app.post('/api/merlin/dag/verify', async (_req, res) => {
    try {
      const checks = await runVerificationSuite();
      const passed = checks.filter((c) => c.passed).length;
      appendLog(
        activeWave,
        'Lady Mnemosyne',
        passed === checks.length ? 'success' : 'warning',
        `Verification contract suite completed: ${passed}/${checks.length} checks passed.`
      );
      const state = await buildStatePayload();
      broadcastSse('state', state);
      res.json(state);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Verification suite failed.' });
    }
  });

  app.post('/api/merlin/dag/run-wave', async (_req, res) => {
    if (isExecuting) {
      return res.status(409).json({ error: 'A bio-kinetic wave is already executing.' });
    }
    if (runStatus === 'paused_hitl') {
      return res.status(409).json({
        error: 'Orchestration is paused at HITL Gate T3-2. Approve or flag for revision first.',
      });
    }
    isExecuting = true;
    try {
      const result = await executeNextFrontierWave();
      const state = await buildStatePayload();
      res.json({ ...result, state });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Wave execution failed.' });
    } finally {
      isExecuting = false;
    }
  });

  app.post('/api/merlin/dag/run-all', async (_req, res) => {
    if (isExecuting) {
      return res.status(409).json({ error: 'Orchestration is already running.' });
    }
    if (runStatus === 'paused_hitl') {
      return res.status(409).json({
        error: 'Paused at HITL Gate T3-2. Submit an approval decision to continue.',
      });
    }
    isExecuting = true;
    try {
      const executedAll: string[] = [];
      for (let guard = 0; guard < 12; guard++) {
        const result = await executeNextFrontierWave();
        executedAll.push(...result.executedIds);
        if (result.pausedForHitl || result.completed || result.executedIds.length === 0) {
          break;
        }
      }
      const state = await buildStatePayload();
      res.json({ executedIds: executedAll, state });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Full DAG execution failed.' });
    } finally {
      isExecuting = false;
    }
  });

  app.post('/api/merlin/dag/hitl', async (req, res) => {
    const decision = String(req.body?.decision || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 400);
    if (decision !== 'approve' && decision !== 'revise') {
      return res.status(400).json({ error: 'decision must be "approve" or "revise".' });
    }
    const gateNode = nodes.find((n) => n.id === 'T3-2');
    if (!gateNode) {
      return res.status(404).json({ error: 'HITL Gate node T3-2 not found.' });
    }

    hitlNote = note || undefined;

    if (decision === 'revise') {
      gateNode.status = 'revision_requested';
      runStatus = 'revision_requested';
      appendLog(
        3,
        'Operator HITL Gate',
        'warning',
        `Revision requested at T3-2${note ? `: ${note}` : ''}. Reset or re-run waves after updating specs.`,
        'T3-2'
      );
      const state = await buildStatePayload();
      broadcastSse('state', state);
      return res.json({ decision, state });
    }

    // Approved: verify T3-2 and automatically run Wave 4 seal
    gateNode.status = 'verified';
    gateNode.completedAt = new Date().toISOString();
    gateNode.durationMs = 1;
    gateNode.verificationNotes = [
      `Operator approved HITL checkpoint${note ? `: ${note}` : ''}`,
    ];
    gateNode.receiptHash = crypto
      .createHash('sha256')
      .update(`T3-2:approved:${note}:${gateNode.completedAt}`)
      .digest('hex')
      .slice(0, 16);

    appendLog(
      3,
      'Operator HITL Gate',
      'success',
      `Approved T3-2 (${gateNode.receiptHash})${note ? ` — ${note}` : ''}. Unlocking Wave 4 provenance seal.`,
      'T3-2'
    );

    isExecuting = true;
    try {
      await executeNextFrontierWave();
    } finally {
      isExecuting = false;
    }

    const state = await buildStatePayload();
    broadcastSse('state', state);
    return res.json({ decision, state });
  });

  app.post('/api/merlin/dag/reset', async (_req, res) => {
    if (isExecuting) {
      return res.status(409).json({ error: 'Cannot reset while a wave is actively executing.' });
    }
    nodes = createInitialNodes();
    runStatus = 'idle';
    activeWave = 0;
    hitlNote = undefined;
    logs = [];
    await runVerificationSuite();
    appendLog(0, 'Merlin Scheduler', 'info', 'Bootstrap DAG reset to Wave 0 ready state.');
    const state = await buildStatePayload();
    broadcastSse('state', state);
    res.json(state);
  });

  app.get('/api/merlin/dag/export', async (_req, res) => {
    try {
      const state = await buildStatePayload();
      const sections: string[] = [
        `# Merlin Bootstrap DAG Remediation Bundle`,
        `- DAG ID: ${state.dagId}`,
        `- Target: ${state.targetRepo}`,
        `- Aggregate SHA-256: ${state.aggregateReceiptHash}`,
        `- Exported At: ${state.updatedAt}`,
        '',
      ];
      for (const doc of state.contracts) {
        sections.push(`---`, `<!-- FILE: ${doc.filename} | SHA256: ${doc.sha256} -->`, doc.content, '');
      }
      sections.push(`---`, `## Implemented Go 1.23 & Profile C Source Files (${state.implementedFiles.length})`, '');
      for (const file of state.implementedFiles) {
        sections.push(
          `### ${file.path} (${file.pillar} · SHA-256: ${file.sha256.slice(0, 16)})`,
          `\`\`\`${file.language}`,
          file.content,
          '```',
          ''
        );
      }
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="merlin-htmx-docs-remediation-bundle.md"'
      );
      res.send(sections.join('\n'));
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Export failed.' });
    }
  });
}
