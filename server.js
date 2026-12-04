const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const { createStore, PollError } = require('./src/pollStore');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'prof123';

const app = express();
const store = createStore();

app.set('trust proxy', true); // correct https URLs behind Render/Railway
app.use(express.json({ limit: '10kb' }));

// ---- Pages ----
const page = (file) => (req, res) => res.sendFile(path.join(__dirname, 'public', file));
app.get('/', page('vote.html'));
app.get('/screen', page('screen.html'));
app.get('/admin', page('admin.html'));
app.use(express.static(path.join(__dirname, 'public')));

// ---- Public API ----
app.get('/api/poll', (req, res) => res.json(store.snapshot()));

app.post('/api/vote', (req, res) => {
  res.json(store.vote(req.body));
});

// Live updates with Server-Sent Events: every page gets the new state on each change.
app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const send = (state) => res.write(`data: ${JSON.stringify(state)}\n\n`);
  send(store.snapshot());
  const unsubscribe = store.subscribe(send);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

app.get('/api/qr', async (req, res) => {
  const url = `${req.protocol}://${req.get('host')}/`;
  const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 400 });
  res.json({ url, dataUrl });
});

// ---- Professor API (needs the admin key) ----
function requireAdmin(req, res, next) {
  if (req.get('x-admin-key') !== ADMIN_KEY) return res.status(401).json({ error: 'Wrong admin key' });
  next();
}

app.post('/api/admin/poll', requireAdmin, (req, res) => res.json(store.createPoll(req.body)));
app.post('/api/admin/close', requireAdmin, (req, res) => res.json(store.setStatus('closed')));
app.post('/api/admin/open', requireAdmin, (req, res) => res.json(store.setStatus('open')));
app.post('/api/admin/reset', requireAdmin, (req, res) => res.json(store.resetVotes()));
app.get('/api/admin/check', requireAdmin, (req, res) => res.json({ ok: true }));

// ---- Errors ----
app.use((err, req, res, next) => {
  if (err instanceof PollError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Case Poll running on http://localhost:${PORT}`);
    console.log(`Professor: http://localhost:${PORT}/admin  |  Projector: /screen  |  Students: /`);
  });
}

module.exports = app;
