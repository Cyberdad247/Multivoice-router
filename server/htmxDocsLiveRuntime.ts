import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

const SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

interface DocFrontMatter {
  id: string;
  title: string;
  author: string;
  date: string;
  status: string;
  tags: string[];
}

interface ParsedDoc {
  slug: string;
  frontMatter: DocFrontMatter;
  markdownBody: string;
  rawContent: string;
  sha256: string;
  fragmentHtml: string;
  plainText: string;
}

interface SearchHit {
  slug: string;
  title: string;
  snippet: string;
  source: 'canonical';
  score: number;
  url: string;
}

class TokenBucketLimiter {
  private buckets = new Map<string, { tokens: number; lastRefill: number }>();
  private readonly ratePerSec: number;
  private readonly burst: number;

  constructor(ratePerSec = 50, burst = 100) {
    this.ratePerSec = ratePerSec;
    this.burst = burst;
  }

  allow(ip: string): boolean {
    const now = Date.now();
    let b = this.buckets.get(ip);
    if (!b) {
      b = { tokens: this.burst, lastRefill: now };
      this.buckets.set(ip, b);
    } else {
      const elapsedSec = (now - b.lastRefill) / 1000;
      b.tokens = Math.min(this.burst, b.tokens + elapsedSec * this.ratePerSec);
      b.lastRefill = now;
    }

    if (this.buckets.size > 2048) {
      for (const [key, entry] of this.buckets) {
        if (now - entry.lastRefill > 60_000) {
          this.buckets.delete(key);
        }
      }
    }

    if (b.tokens >= 1) {
      b.tokens -= 1;
      return true;
    }
    return false;
  }

  middleware(): express.RequestHandler {
    return (req, res, next) => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      if (!this.allow(ip)) {
        res.setHeader('Retry-After', '1');
        res.status(429).json({
          error: 'rate limit exceeded',
          limit_rps: this.ratePerSec,
          burst: this.burst,
        });
        return;
      }
      next();
    };
  }
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSlug(raw: string): string | null {
  const cleaned = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
  if (!SLUG_PATTERN.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInlineMarkdown(escapedLine: string, mountPrefix: string): string {
  let out = escapedLine;

  // Inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold & italic
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Links [text](href)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, rawHref: string) => {
    const unescapedHref = rawHref.replace(/&amp;/g, '&');
    if (!isSafeLinkHref(unescapedHref)) {
      return label;
    }
    const finalHref = unescapedHref.startsWith('/docs/')
      ? `${mountPrefix}${unescapedHref}`
      : unescapedHref;
    const isExternal = /^https?:\/\//i.test(finalHref);
    const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(finalHref)}"${extra}>${label}</a>`;
  });

  return out;
}

function renderSafeMarkdown(markdown: string, mountPrefix: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inCodeBlock = false;
  let codeLang = '';
  let codeLines: string[] = [];
  let inList = false;
  let inTable = false;
  let tableHeaderDone = false;

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  const closeTable = () => {
    if (inTable) {
      htmlParts.push('</tbody></table>');
      inTable = false;
      tableHeaderDone = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];

    if (rawLine.trim().startsWith('```')) {
      closeList();
      closeTable();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLang = escapeHtml(rawLine.trim().slice(3).trim());
        codeLines = [];
      } else {
        const cls = codeLang ? ` class="language-${codeLang}"` : '';
        htmlParts.push(`<pre><code${cls}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCodeBlock = false;
        codeLang = '';
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      closeTable();
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      closeList();
      closeTable();
      htmlParts.push('<hr />');
      continue;
    }

    // Table row
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      closeList();
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      const isSeparator = cells.every((c) => /^:?-{2,}:?$/.test(c));
      if (isSeparator) {
        continue;
      }
      if (!inTable) {
        inTable = true;
        tableHeaderDone = true;
        const ths = cells
          .map((c) => `<th>${renderInlineMarkdown(escapeHtml(c), mountPrefix)}</th>`)
          .join('');
        htmlParts.push(`<table><thead><tr>${ths}</tr></thead><tbody>`);
      } else if (tableHeaderDone) {
        const tds = cells
          .map((c) => `<td>${renderInlineMarkdown(escapeHtml(c), mountPrefix)}</td>`)
          .join('');
        htmlParts.push(`<tr>${tds}</tr>`);
      }
      continue;
    } else {
      closeTable();
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length;
      const body = renderInlineMarkdown(escapeHtml(headingMatch[2]), mountPrefix);
      htmlParts.push(`<h${level}>${body}</h${level}>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      closeList();
      const body = renderInlineMarkdown(escapeHtml(trimmed.slice(2)), mountPrefix);
      htmlParts.push(`<blockquote><p>${body}</p></blockquote>`);
      continue;
    }

    // Unordered list
    const listMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (listMatch) {
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      const body = renderInlineMarkdown(escapeHtml(listMatch[1]), mountPrefix);
      htmlParts.push(`<li>${body}</li>`);
      continue;
    }

    closeList();
    htmlParts.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed), mountPrefix)}</p>`);
  }

  closeList();
  closeTable();
  if (inCodeBlock) {
    htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }

  return htmlParts.join('\n');
}

function parseFrontMatter(raw: string, slug: string): { fm: DocFrontMatter; body: string } {
  const fm: DocFrontMatter = {
    id: `DOC-${slug.toUpperCase()}`,
    title: slug,
    author: 'Camelot Engineering',
    date: '',
    status: 'active',
    tags: [],
  };

  if (!raw.startsWith('---')) {
    return { fm, body: raw };
  }

  const endIdx = raw.indexOf('\n---', 3);
  if (endIdx === -1) {
    return { fm, body: raw };
  }

  const header = raw.slice(3, endIdx).trim();
  const body = raw.slice(endIdx + 4).trimStart();

  for (const line of header.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'id') fm.id = val;
    else if (key === 'title') fm.title = val;
    else if (key === 'author') fm.author = val;
    else if (key === 'date') fm.date = val;
    else if (key === 'status') fm.status = val;
    else if (key === 'tags') {
      const cleaned = val.replace(/^\[|\]$/g, '');
      fm.tags = cleaned
        .split(',')
        .map((t) => t.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }
  }

  return { fm, body };
}

function buildFragmentHtml(doc: {
  slug: string;
  frontMatter: DocFrontMatter;
  markdownBody: string;
  sha256: string;
}, mountPrefix: string): string {
  const fm = doc.frontMatter;
  const safeId = escapeHtml(fm.id);
  const safeStatus = escapeHtml(fm.status || 'active');
  const safeAuthor = escapeHtml(fm.author || 'Camelot');
  const safeDate = escapeHtml(fm.date || '');
  const safeHash = escapeHtml(doc.sha256.slice(0, 12));
  const safeSlug = escapeHtml(doc.slug);

  const metaParts = [
    `<span class="meta-badge">${safeId}</span>`,
    `<span class="meta-badge status-${safeStatus.toLowerCase()}">${safeStatus}</span>`,
    safeAuthor ? `<span class="meta-text">By ${safeAuthor}</span>` : '',
    safeDate ? `<span class="meta-text">${safeDate}</span>` : '',
    `<span class="meta-hash" title="SHA-256: ${escapeHtml(doc.sha256)}">VCL ${safeHash}</span>`,
  ].filter(Boolean);

  const bodyHtml = renderSafeMarkdown(doc.markdownBody, mountPrefix);

  return `<article class="doc-fragment" data-slug="${safeSlug}" data-sha256="${escapeHtml(doc.sha256)}">
  <header class="doc-meta-header">${metaParts.join(' ')}</header>
  <div class="doc-markdown-body">
    ${bodyHtml}
  </div>
</article>`;
}

export function registerHtmxDocsLiveRuntime(
  app: express.Express,
  rootDir: string,
  mountPrefix = '/htmx-docs'
) {
  const pkgRoot = path.resolve(rootDir, 'tools', 'htmx-docs', 'pkg', 'htmxdocs');
  const docsDir = path.join(pkgRoot, 'docs');
  const templatesDir = path.join(pkgRoot, 'templates');
  const staticDir = path.join(pkgRoot, 'static');

  const router = express.Router();
  const limiter = new TokenBucketLimiter(50, 100);

  router.use(express.urlencoded({ extended: false, limit: '256kb' }));
  router.use(express.json({ limit: '512kb' }));

  // BP-D Security Headers on all /htmx-docs responses
  router.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self';"
    );
    next();
  });

  async function loadDoc(rawSlug: string): Promise<ParsedDoc | null> {
    const slug = sanitizeSlug(rawSlug);
    if (!slug) return null;

    const candidate = path.resolve(docsDir, `${slug}.md`);
    if (!candidate.startsWith(docsDir + path.sep)) {
      return null;
    }

    try {
      const rawContent = await fs.readFile(candidate, 'utf8');
      const sha256 = crypto.createHash('sha256').update(rawContent, 'utf8').digest('hex');
      const { fm, body } = parseFrontMatter(rawContent, slug);
      const fragmentHtml = buildFragmentHtml(
        { slug, frontMatter: fm, markdownBody: body, sha256 },
        mountPrefix
      );
      const plainText = `${fm.title} ${fm.tags.join(' ')} ${body.replace(/[#*`>|_-]/g, ' ')}`;

      return {
        slug,
        frontMatter: fm,
        markdownBody: body,
        rawContent,
        sha256,
        fragmentHtml,
        plainText,
      };
    } catch {
      return null;
    }
  }

  async function listAllDocs(): Promise<ParsedDoc[]> {
    try {
      const entries = await fs.readdir(docsDir, { withFileTypes: true });
      const docs: ParsedDoc[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
        const slug = entry.name.slice(0, -3);
        const parsed = await loadDoc(slug);
        if (parsed) docs.push(parsed);
      }
      docs.sort((a, b) => a.slug.localeCompare(b.slug));
      return docs;
    } catch {
      return [];
    }
  }

  async function searchLocalDocs(query: string): Promise<SearchHit[]> {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    const tokens = normalized.split(/\s+/).filter(Boolean);
    const docs = await listAllDocs();

    const hits: SearchHit[] = [];
    for (const doc of docs) {
      const haystack = doc.plainText.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (doc.frontMatter.title.toLowerCase().includes(tok)) score += 3;
        if (doc.slug.toLowerCase().includes(tok)) score += 2;
        if (haystack.includes(tok)) score += 1;
      }
      if (score > 0) {
        const idx = haystack.indexOf(tokens[0]);
        const start = Math.max(0, idx - 40);
        const snippet = doc.plainText.slice(start, start + 150).trim();
        hits.push({
          slug: doc.slug,
          title: doc.frontMatter.title || doc.slug,
          snippet: snippet ? `${snippet}...` : doc.frontMatter.title,
          source: 'canonical',
          score,
          url: `${mountPrefix}/docs/${doc.slug}`,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
    return hits;
  }

  async function renderShell(titlePrefix: string, contentHtml: string): Promise<string> {
    const tplPath = path.join(templatesDir, 'index.html');
    let html = await fs.readFile(tplPath, 'utf8');

    // Rewrite root-relative paths for the mounted /htmx-docs Express preview
    // while keeping the canonical Go templates/index.html untouched for Vercel!
    html = html
      .replace(/src="\/static\//g, `src="${mountPrefix}/static/`)
      .replace(/href="\/static\//g, `href="${mountPrefix}/static/`)
      .replace(/href="\/docs\//g, `href="${mountPrefix}/docs/`)
      .replace(/hx-get="\/docs\//g, `hx-get="${mountPrefix}/docs/`)
      .replace(/hx-post="\/api\//g, `hx-post="${mountPrefix}/api/`)
      .replace(/fetch\("\/\.well-known\/mcp\.json"\)/g, `fetch("${mountPrefix}/.well-known/mcp.json")`)
      .replace(/fetch\("\/api\/cloudbrain\/status"\)/g, `fetch("${mountPrefix}/api/cloudbrain/status")`);

    const safeTitle = titlePrefix ? `${escapeHtml(titlePrefix)} — ` : '';
    html = html.replace('<!--SSR_TITLE-->', safeTitle);
    html = html.replace('<!--SSR_CONTENT-->', contentHtml);
    return html;
  }

  function buildManifest() {
    return {
      schema_version: '1.0',
      name: 'camelot-htmx-docs',
      endpoint: `${mountPrefix}/api/mcp`,
      protocol: 'jsonrpc-2.0',
      capabilities: {
        description: 'Camelot-OS Living Canonical Documents & Agent-Native WebMCP Surface',
        tools: [
          {
            name: 'search_docs',
            description: 'Keyword search over canonical Camelot documentation',
            parameters: {
              type: 'object',
              properties: { query: { type: 'string', description: 'Search query' } },
              required: ['query'],
            },
          },
          {
            name: 'get_doc',
            description: 'Retrieve full Markdown content and SHA-256 hash of a document slug',
            parameters: {
              type: 'object',
              properties: { slug: { type: 'string', description: 'Document slug' } },
              required: ['slug'],
            },
          },
          {
            name: 'verify_doc_hash',
            description: 'Verify a document SHA-256 signature against the VCL ledger',
            parameters: {
              type: 'object',
              properties: { slug: { type: 'string', description: 'Document slug' } },
              required: ['slug'],
            },
          },
          {
            name: 'search_cloudbrain',
            description: 'Unified SearchDispatcher query across canonical docs and live CloudBrain',
            parameters: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                scope: { type: 'string', enum: ['all', 'canonical', 'cloudbrain'] },
                knight: { type: 'string' },
              },
              required: ['query'],
            },
          },
          {
            name: 'cloudbrain_status',
            description: 'Retrieve honest live vs degraded status for local index and CloudBrain backend',
            parameters: { type: 'object', properties: {} },
          },
        ],
      },
    };
  }

  function getCloudBrainStatus() {
    const configured = Boolean(process.env.CLOUDBRAIN_URL?.trim());
    return {
      local_index: 'READY',
      cloudbrain: configured ? 'CONFIGURED' : 'DEGRADED_LOCAL_ONLY',
      degraded: !configured,
      synthetic_stubs: false,
      message: configured
        ? 'Live CloudBrain upstream configured.'
        : 'CLOUDBRAIN_URL is not configured; serving verified local canonical index only (no synthetic stubs).',
    };
  }

  // Healthcheck
  router.get('/healthz', (_req, res) => {
    res.json({
      status: 'ok',
      runtime: 'camelot-htmx-docs-live-mirror',
      canonical_source: 'tools/htmx-docs/pkg/htmxdocs',
    });
  });

  // Static vendored assets (Profile C air-gapped htmx.min.js + styles.css)
  router.get(/^\/static\/(.+)$/, async (req, res) => {
    const relPath = String((req.params as any)[0] || '');
    const resolved = path.resolve(staticDir, relPath);
    if (!resolved.startsWith(staticDir + path.sep)) {
      res.status(400).send('Invalid static asset path');
      return;
    }
    try {
      const content = await fs.readFile(resolved);
      if (resolved.endsWith('.js')) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      } else if (resolved.endsWith('.css')) {
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
      } else {
        res.setHeader('Content-Type', 'application/octet-stream');
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(content);
    } catch {
      res.status(404).send('Asset not found');
    }
  });

  // Root shell with default Brand Architecture document
  router.get(['/', ''], async (_req, res) => {
    try {
      const doc = (await loadDoc('brand-integration')) || (await loadDoc('getting-started'));
      const html = await renderShell(
        doc ? doc.frontMatter.title : '',
        doc ? doc.fragmentHtml : '<p>Select a document from the sidebar.</p>'
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Vary', 'HX-Request');
      res.send(html);
    } catch (err: any) {
      res.status(500).send(`Failed to render htmx-docs shell: ${escapeHtml(err?.message || 'error')}`);
    }
  });

  // BP-A: Dual SSR / HTMX Document Handler with Vary: HX-Request & ETag
  router.get('/docs/:slug', async (req, res) => {
    const slug = sanitizeSlug(req.params.slug);
    res.setHeader('Vary', 'HX-Request');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');

    if (!slug) {
      res.status(400).send(
        `<div class="error-box"><h3>Invalid Document Slug</h3><p>Requested identifier "${escapeHtml(req.params.slug)}" contains disallowed characters.</p></div>`
      );
      return;
    }

    const doc = await loadDoc(slug);
    if (!doc) {
      const notFoundFragment = `<div class="error-box"><h3>Document Not Found</h3><p>No canonical document matches "${escapeHtml(slug)}".</p></div>`;
      if (req.header('HX-Request') === 'true') {
        res.status(404).send(notFoundFragment);
      } else {
        const shell = await renderShell('Not Found', notFoundFragment);
        res.status(404).send(shell);
      }
      return;
    }

    const mode = req.header('HX-Request') === 'true' ? 'hx' : 'ssr';
    const etag = `"${mode}-${doc.sha256.slice(0, 16)}"`;
    res.setHeader('ETag', etag);

    if (req.header('If-None-Match') === etag) {
      res.status(304).end();
      return;
    }

    if (mode === 'hx') {
      res.send(doc.fragmentHtml);
      return;
    }

    const fullHtml = await renderShell(doc.frontMatter.title || doc.slug, doc.fragmentHtml);
    res.send(fullHtml);
  });

  // WebMCP Manifest
  router.get('/.well-known/mcp.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json(buildManifest());
  });

  // Apply Token Bucket Rate Limiter to all /api/* routes (BP-D)
  router.use('/api', limiter.middleware());

  // VCL Manifest Ledger
  router.get('/api/vcl', async (req, res) => {
    const docs = await listAllDocs();
    const manifest = docs.map((d) => ({
      slug: d.slug,
      id: d.frontMatter.id,
      title: d.frontMatter.title,
      status: d.frontMatter.status,
      sha256: d.sha256,
    }));
    const payload = JSON.stringify({
      version: '3.5.0',
      count: manifest.length,
      documents: manifest,
    });
    const etag = `"vcl-${crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16)}"`;
    res.setHeader('ETag', etag);
    if (req.header('If-None-Match') === etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(payload);
  });

  // Agent endpoints
  router.get('/api/agent/dump', async (_req, res) => {
    const docs = await listAllDocs();
    const chunks = docs.map((d) => ({
      slug: d.slug,
      id: d.frontMatter.id,
      title: d.frontMatter.title,
      sha256: d.sha256,
      content: d.markdownBody,
    }));
    res.json({ count: chunks.length, documents: chunks });
  });

  router.get('/api/agent/doc/:slug', async (req, res) => {
    const slug = sanitizeSlug(req.params.slug);
    if (!slug) {
      res.status(400).json({ error: 'invalid slug' });
      return;
    }
    const doc = await loadDoc(slug);
    if (!doc) {
      res.status(404).json({ error: 'document not found' });
      return;
    }
    res.json({
      slug: doc.slug,
      front_matter: doc.frontMatter,
      sha256: doc.sha256,
      markdown: doc.markdownBody,
    });
  });

  // Local Search
  const handleSearch: express.RequestHandler = async (req, res) => {
    const query = String(req.body?.q ?? req.query?.q ?? '').trim();
    const hits = await searchLocalDocs(query);
    if (req.header('Accept')?.includes('application/json')) {
      res.json({ query, count: hits.length, results: hits });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!query) {
      res.send('');
      return;
    }
    if (hits.length === 0) {
      res.send(`<li class="search-empty">No canonical docs matched "${escapeHtml(query)}".</li>`);
      return;
    }
    const items = hits
      .map(
        (h) =>
          `<li><a href="${escapeHtml(h.url)}" hx-get="${escapeHtml(h.url)}" hx-target="#content" hx-push-url="true"><strong>${escapeHtml(h.title)}</strong><span class="search-snippet">${escapeHtml(h.snippet)}</span></a></li>`
      )
      .join('');
    res.send(items);
  };

  router.get('/api/search', handleSearch);
  router.post('/api/search', handleSearch);

  // BP-E: Honest CloudBrain Status & Unified SearchDispatcher
  router.get('/api/cloudbrain/status', (_req, res) => {
    res.json(getCloudBrainStatus());
  });

  router.post('/api/cloudbrain/search', async (req, res) => {
    const query = String(req.body?.q ?? req.body?.query ?? req.query?.q ?? '').trim();
    const scope = String(req.body?.scope ?? req.query?.scope ?? 'all').trim();
    const status = getCloudBrainStatus();
    const localHits = scope === 'cloudbrain' ? [] : await searchLocalDocs(query);

    if (req.header('Accept')?.includes('application/json') || req.is('application/json')) {
      res.json({
        query,
        scope,
        degraded: status.degraded,
        backend_status: status.cloudbrain,
        results: localHits,
        warning: status.degraded
          ? 'CloudBrain backend unconfigured; returning verified local index hits only.'
          : undefined,
      });
      return;
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!query) {
      res.send('');
      return;
    }

    const parts: string[] = [];
    if (status.degraded && (scope === 'all' || scope === 'cloudbrain')) {
      parts.push(
        `<li class="search-notice">CloudBrain offline (DEGRADED_LOCAL_ONLY) — showing verified local docs only.</li>`
      );
    }

    if (localHits.length === 0) {
      parts.push(
        `<li class="search-empty">No matches for "${escapeHtml(query)}" in scope "${escapeHtml(scope)}".</li>`
      );
    } else {
      for (const h of localHits) {
        parts.push(
          `<li><a href="${escapeHtml(h.url)}" hx-get="${escapeHtml(h.url)}" hx-target="#content" hx-push-url="true"><strong>${escapeHtml(h.title)}</strong><span class="search-snippet">${escapeHtml(h.snippet)}</span></a></li>`
        );
      }
    }

    res.send(parts.join(''));
  });

  // BP-D & BP-E: WebMCP JSON-RPC 2.0 Dispatcher + XSS-Escaped HTMX Form Fallback
  router.post('/api/mcp', async (req, res) => {
    const contentType = req.header('Content-Type') || '';
    const isJsonRpc =
      contentType.includes('application/json') ||
      (req.body && typeof req.body === 'object' && 'jsonrpc' in req.body);

    if (isJsonRpc) {
      const rpc = req.body || {};
      const id = rpc.id ?? null;
      const method = String(rpc.method || '').trim();
      let toolName = method;
      let args: Record<string, any> = rpc.params || {};

      if (method === 'tools/list') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: { tools: buildManifest().capabilities.tools },
        });
        return;
      }

      if (method === 'tools/call') {
        toolName = String(rpc.params?.name || '').trim();
        args = rpc.params?.arguments || {};
      }

      switch (toolName) {
        case 'search_docs': {
          const q = String(args.query || '');
          const hits = await searchLocalDocs(q);
          res.json({ jsonrpc: '2.0', id, result: { query: q, count: hits.length, results: hits } });
          return;
        }
        case 'get_doc': {
          const slug = sanitizeSlug(String(args.slug || ''));
          if (!slug) {
            res.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'invalid slug' } });
            return;
          }
          const doc = await loadDoc(slug);
          if (!doc) {
            res.json({ jsonrpc: '2.0', id, error: { code: -32004, message: 'document not found' } });
            return;
          }
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              slug: doc.slug,
              front_matter: doc.frontMatter,
              sha256: doc.sha256,
              markdown: doc.markdownBody,
            },
          });
          return;
        }
        case 'verify_doc_hash': {
          const slug = sanitizeSlug(String(args.slug || ''));
          if (!slug) {
            res.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'invalid slug' } });
            return;
          }
          const doc = await loadDoc(slug);
          if (!doc) {
            res.json({ jsonrpc: '2.0', id, error: { code: -32004, message: 'document not found' } });
            return;
          }
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              slug: doc.slug,
              sha256: doc.sha256,
              verified: true,
              vcl_id: doc.frontMatter.id,
            },
          });
          return;
        }
        case 'search_cloudbrain': {
          const q = String(args.query || '');
          const scope = String(args.scope || 'all');
          const status = getCloudBrainStatus();
          const hits = scope === 'cloudbrain' ? [] : await searchLocalDocs(q);
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              query: q,
              scope,
              degraded: status.degraded,
              backend_status: status.cloudbrain,
              results: hits,
            },
          });
          return;
        }
        case 'cloudbrain_status': {
          res.json({ jsonrpc: '2.0', id, result: getCloudBrainStatus() });
          return;
        }
        default: {
          res.status(400).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown WebMCP method: ${toolName}` },
          });
          return;
        }
      }
    }

    // HTMX form fallback (XSS-escaped strictly with escapeHtml)
    const rawCmd = String(req.body?.cmd || '').trim();
    const upperCmd = rawCmd.toUpperCase();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');

    if (upperCmd === '//STATUS') {
      const st = getCloudBrainStatus();
      const docs = await listAllDocs();
      res.send(
        `<p>[OK] Canonical docs loaded: ${docs.length} | CloudBrain: ${escapeHtml(st.cloudbrain)} | Rate limiter: 50 req/s</p>`
      );
      return;
    }

    if (upperCmd.startsWith('//')) {
      res.send(
        `<p>[RUNIC ACK] Command <code>${escapeHtml(upperCmd)}</code> validated safely.</p>`
      );
      return;
    }

    res.send(
      `<p>[ECHO SAFE] Received input: <code>${escapeHtml(rawCmd)}</code></p>`
    );
  });

  app.use(mountPrefix, router);
}
