import crypto from 'node:crypto';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { google } from 'googleapis';
import cookieSession from 'cookie-session';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type EdgeRoute = {
  intent?: string;
  targetNode?: string;
  riskLevel?: 'low' | 'medium' | 'high';
  requiresApproval?: boolean;
  payload?: Record<string, any>;
};

const pendingApprovals = new Map<string, { route: EdgeRoute; createdAt: number }>();
const APPROVAL_TTL_MS = 15 * 60 * 1000;
const MAX_PENDING_APPROVALS = 500;

function prunePendingApprovals() {
  const now = Date.now();
  for (const [id, entry] of pendingApprovals.entries()) {
    if (now - entry.createdAt > APPROVAL_TTL_MS) {
      pendingApprovals.delete(id);
    }
  }
  while (pendingApprovals.size > MAX_PENDING_APPROVALS) {
    const oldestKey = pendingApprovals.keys().next().value;
    if (!oldestKey) break;
    pendingApprovals.delete(oldestKey);
  }
}

function createCommandId(prefix = 'cmd') {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

function edgeResponse(route: EdgeRoute, targetNode: string, message: string) {
  const commandId = createCommandId(targetNode);
  if (route.requiresApproval) {
    prunePendingApprovals();
    pendingApprovals.set(commandId, { route, createdAt: Date.now() });
    return {
      accepted: true,
      status: 'approval_required',
      commandId,
      targetNode,
      message: `${message}. Approval required before execution.`,
      route,
    };
  }

  return {
    accepted: true,
    status: 'queued',
    commandId,
    targetNode,
    message,
    route,
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.HOST || '::';

  const sessionSecret = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === 'production' && !sessionSecret) {
    throw new Error('SESSION_SECRET is required in production');
  }

  app.use(cookieSession({
    name: 'session',
    keys: [sessionSecret || crypto.randomBytes(32).toString('hex')],
    maxAge: 24 * 60 * 60 * 1000,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    httpOnly: true,
  }));

  app.use(express.json({ limit: '10mb' }));

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.APP_URL || `http://localhost:${PORT}`}/auth/google/callback`
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'multivoice-router', mode: process.env.NODE_ENV || 'development' });
  });

  app.get('/api/auth/google/url', (_req, res) => {
    const scopes = [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/documents',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email',
    ];

    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      prompt: 'consent',
    });

    res.json({ url });
  });

  app.get(['/auth/google/callback', '/auth/google/callback/'], async (req, res) => {
    const { code } = req.query;
    try {
      const { tokens } = await oauth2Client.getToken(code as string);
      (req as any).session.tokens = tokens;

      res.send(`
        <html>
          <body>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'google' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <p>Authentication successful. You can close this window.</p>
          </body>
        </html>
      `);
    } catch (error) {
      console.error('Google OAuth Error:', error);
      res.status(500).send('Authentication failed');
    }
  });

  app.get('/api/auth/status', (req, res) => {
    res.json({ google: !!(req as any).session?.tokens });
  });

  app.post('/api/auth/logout', (req, res) => {
    (req as any).session = null;
    res.json({ success: true });
  });

  app.post('/api/bridge/query', async (req, res) => {
    const { ip, port, protocol, path: bridgePath, method, data } = req.body;
    if (!ip) return res.status(400).json({ error: 'Bridge IP is required' });

    const targetUrl = `${protocol || 'http'}://${ip}:${port || 80}${bridgePath || '/'}`;

    try {
      const response = await fetch(targetUrl, {
        method: method || 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        return res.status(response.status).json({
          error: `Bridge returned error: ${response.statusText}`,
          details: await response.text(),
        });
      }

      const result = await response.json();
      res.json(result);
    } catch (error) {
      console.error('Bridge Query Error:', error);
      res.status(500).json({
        error: 'Failed to reach bridge',
        message: error instanceof Error ? error.message : 'Unknown error',
        hint: `Ensure Tailscale is connected and the bridge is reachable at ${targetUrl}`,
      });
    }
  });

  app.get('/api/bridge/status/:ip', async (req, res) => {
    const { ip } = req.params;
    const { port, protocol } = req.query;
    const targetUrl = `${protocol || 'http'}://${ip}:${port || 80}/health`;

    try {
      const response = await fetch(targetUrl, { signal: AbortSignal.timeout(2000) });
      res.json({ online: response.ok });
    } catch (_e) {
      res.json({ online: false });
    }
  });

  app.get('/api/tailscale/devices', async (_req, res) => {
    const apiKey = process.env.TAILSCALE_API_KEY;
    const tailnet = process.env.TAILSCALE_TAILNET;

    if (!apiKey || !tailnet) {
      return res.status(400).json({
        error: 'Tailscale API not configured',
        details: 'Missing TAILSCALE_API_KEY or TAILSCALE_TAILNET in environment variables.',
      });
    }

    try {
      const auth = Buffer.from(`${apiKey}:`).toString('base64');
      const response = await fetch(`https://api.tailscale.com/api/v2/tailnet/${tailnet}/devices`, {
        headers: { Authorization: `Basic ${auth}` },
        signal: AbortSignal.timeout(2500),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Tailscale API error [${response.status}]:`, errorText);
        return res.status(response.status).json({
          error: `Tailscale API Error: ${response.statusText}`,
          details: errorText,
        });
      }

      const data = await response.json();
      res.json(data.devices || []);
    } catch (error) {
      console.error('Tailscale Network Error:', error);
      res.status(500).json({ 
        error: 'Failed to connect to Tailscale API',
        detail: error instanceof Error && error.name === 'TimeoutError' ? 'Request timed out (2.5s)' : 'Internal error'
      });
    }
  });

  app.post('/api/edge/android', async (req, res) => {
    res.json(edgeResponse(req.body, 'phoneclaw', 'Android task routed to PhoneClaw'));
  });

  app.post('/api/edge/browser', async (req, res) => {
    res.json(edgeResponse(req.body, 'superpowers_chrome', 'Browser task routed to superpowers-chrome'));
  });

  app.post('/api/edge/cli', async (req, res) => {
    res.json(edgeResponse(req.body, 'termux', 'CLI task routed to Termux'));
  });

  app.post('/api/edge/rescue', async (req, res) => {
    res.json(edgeResponse(req.body, 'rustdesk', 'RustDesk rescue route prepared'));
  });

  app.post('/api/edge/conversation', async (req, res) => {
    res.json({ accepted: true, status: 'executed', targetNode: 'gemini', message: 'Conversation remains inside Gemini Live', route: req.body });
  });

  app.get('/api/edge/approvals', (_req, res) => {
    prunePendingApprovals();
    res.json(Array.from(pendingApprovals.entries()).map(([commandId, entry]) => ({ commandId, route: entry.route })));
  });

  app.post('/api/edge/approval', async (req, res) => {
    prunePendingApprovals();
    const { commandId, decision } = req.body;
    const entry = commandId ? pendingApprovals.get(commandId) : undefined;
    if (!entry) {
      return res.status(404).json({ accepted: false, status: 'error', message: 'Approval command not found' });
    }

    const { route } = entry;
    pendingApprovals.delete(commandId);

    if (decision !== 'approved') {
      return res.json({ accepted: true, status: 'blocked', commandId, targetNode: route.targetNode, message: 'Command rejected by approval gate', route });
    }

    return res.json({ accepted: true, status: 'queued', commandId, targetNode: route.targetNode, message: 'Command approved and queued for execution', route });
  });

  app.get('/api/google/drive/files', async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: 'Not authenticated' });

    oauth2Client.setCredentials(tokens);
    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    try {
      const response = await drive.files.list({
        pageSize: 20,
        fields: 'nextPageToken, files(id, name, mimeType)',
        q: "mimeType = 'application/vnd.google-apps.document' or mimeType = 'text/plain' or mimeType = 'application/pdf'",
      });
      res.json(response.data.files);
    } catch (error) {
      console.error('Drive API Error:', error);
      res.status(500).json({ error: 'Failed to fetch files' });
    }
  });

  app.get('/api/google/drive/file/:fileId', async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: 'Not authenticated' });

    oauth2Client.setCredentials(tokens);
    const drive = google.drive({ version: 'v3', auth: oauth2Client });
    const { fileId } = req.params;

    try {
      const file = await drive.files.get({ fileId, fields: 'name, mimeType' });
      let content = '';

      if (file.data.mimeType === 'application/vnd.google-apps.document') {
        const docResponse = await drive.files.export({ fileId, mimeType: 'text/plain' });
        content = docResponse.data as string;
      } else {
        const docResponse = await drive.files.get({ fileId, alt: 'media' });
        content = docResponse.data as string;
      }

      res.json({ name: file.data.name, content });
    } catch (error) {
      console.error('Drive File Error:', error);
      res.status(500).json({ error: 'Failed to fetch file content' });
    }
  });

  app.post('/api/google/notebook/append', async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: 'Not authenticated' });

    const { docId, content } = req.body;
    if (!docId || !content) return res.status(400).json({ error: 'docId and content required' });

    oauth2Client.setCredentials(tokens);
    const docs = google.docs({ version: 'v1', auth: oauth2Client });

    try {
      await docs.documents.batchUpdate({
        documentId: docId,
        requestBody: {
          requests: [{
            insertText: {
              location: { index: 1 },
              text: `\n\n[CLOUD BRAIN LOG - ${new Date().toISOString()}]\n${content}\n`,
            },
          }],
        },
      });
      res.json({ success: true });
    } catch (error) {
      console.error('Notebook Append Error:', error);
      res.status(500).json({ error: 'Failed to append to notebook' });
    }
  });

  app.post('/api/google/notebook/create', async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: 'Not authenticated' });

    const { title } = req.body;

    oauth2Client.setCredentials(tokens);
    const docs = google.docs({ version: 'v1', auth: oauth2Client });

    try {
      const doc = await docs.documents.create({ requestBody: { title: title || 'Persona Cloud Brain' } });
      res.json({ docId: doc.data.documentId, title: doc.data.title });
    } catch (error) {
      console.error('Notebook Create Error:', error);
      res.status(500).json({ error: 'Failed to create notebook' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Multivoice Router running on http://localhost:${PORT}`);
  });
}

startServer();
