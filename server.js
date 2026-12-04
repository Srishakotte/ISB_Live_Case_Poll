require('dotenv').config(); // loads .env locally; on Render the dashboard sets env vars
const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const { createStore, PollError } = require('./src/pollStore');

const ADMIN_KEY = (process.env.ADMIN_KEY || '').trim() || 'prof123';
const KEY_SOURCE = (process.env.ADMIN_KEY || '').trim() ? 'ADMIN_KEY env var' : 'default (prof123)';
const BROADCAST_MS = 250; // batch updates so 150 votes in 10 seconds don't flood every screen

function createApp(store = createStore()) {
  const app = express();
  app.set('trust proxy', true); // correct https URLs behind Render/Railway
  app.use(express.json({ limit: '10kb' }));

  // ---- Live updates (Server-Sent Events) ----
  const publicClients = new Set();
  const adminClients = new Set();
  let pending = null;

  function broadcast() {
    pending = null;
    const pub = `data: ${JSON.stringify(store.publicState())}\n\n`;
    const adm = `data: ${JSON.stringify(store.adminState())}\n\n`;
    for (const res of publicClients) res.write(pub);
    for (const res of adminClients) res.write(adm);
  }
  store.subscribe(() => {
    if (!pending) pending = setTimeout(broadcast, BROADCAST_MS);
  });

  function openStream(req, res, clients, getState) {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(`data: ${JSON.stringify(getState())}\n\n`);
    clients.add(res);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(heartbeat);
      clients.delete(res);
    });
  }

  // ---- Pages ----
  const page = (file) => (req, res) => res.sendFile(path.join(__dirname, 'public', file));
  app.get('/', page('vote.html'));
  app.get('/screen', page('screen.html'));
  app.get('/admin', page('admin.html'));
  app.use(express.static(path.join(__dirname, 'public')));

  // ---- Public API ----
  app.get('/api/poll', (req, res) => res.json(store.publicState()));
  app.post('/api/vote', (req, res) => res.json(store.vote(req.body)));
  app.get('/api/stream', (req, res) => openStream(req, res, publicClients, store.publicState));

  app.get('/api/qr', async (req, res) => {
    const url = `${req.protocol}://${req.get('host')}/`;
    const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 400 });
    res.json({ url, dataUrl });
  });

  // ---- Professor API (needs the admin key) ----
  // Key comes in a header, or ?key= for the live stream (EventSource can't send headers).
  function requireAdmin(req, res, next) {
    const key = String(req.get('x-admin-key') || req.query.key || '').trim();
    if (key !== ADMIN_KEY) return res.status(401).json({ error: 'Wrong admin key' });
    next();
  }
  const admin = express.Router();
  admin.use(requireAdmin);
  admin.get('/check', (req, res) => res.json({ ok: true }));
  admin.get('/stream', (req, res) => openStream(req, res, adminClients, store.adminState));
  admin.get('/state', (req, res) => res.json(store.adminState()));

  admin.post('/questions', (req, res) => res.json(store.addQuestion(req.body)));
  admin.delete('/questions/:id', (req, res) => res.json(store.removeQuestion(req.params.id)));
  admin.post('/questions/:id/launch', (req, res) => res.json(store.launchQuestion(req.params.id)));

  admin.post('/poll', (req, res) => res.json(store.createPoll(req.body)));
  admin.post('/close', (req, res) => res.json(store.setStatus('closed')));
  admin.post('/open', (req, res) => res.json(store.setStatus('open')));
  admin.post('/reveal', (req, res) => res.json(store.setRevealed(true)));
  admin.post('/hide', (req, res) => res.json(store.setRevealed(false)));
  admin.post('/reset', (req, res) => res.json(store.resetVotes()));
  app.use('/api/admin', admin);

  // ---- Errors ----
  app.use((err, req, res, next) => {
    if (err instanceof PollError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  createApp().listen(PORT, () => {
    console.log(`Case Poll running on http://localhost:${PORT}`);
    console.log(`Professor: /admin  |  Projector: /screen  |  Students: /`);
    console.log(`Admin key loaded from: ${KEY_SOURCE}`);
  });
}

module.exports = { createApp };
