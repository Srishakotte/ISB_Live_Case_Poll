// Small helpers used by all three pages.

// Opens the live stream and calls onState(state) on every change. Reconnects on its own.
function connectLive(onState, onStatus) {
  const es = new EventSource('/api/stream');
  es.onmessage = (e) => onState(JSON.parse(e.data));
  es.onopen = () => onStatus && onStatus(true);
  es.onerror = () => onStatus && onStatus(false);
  return es;
}

async function api(path, { method = 'GET', body, adminKey } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (adminKey) headers['x-admin-key'] = adminKey;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Renders horizontal bars into a container. Reuses rows so widths animate smoothly.
function renderBars(container, poll) {
  const total = poll.totalVotes;
  const max = Math.max(0, ...poll.options.map((o) => o.votes));
  const key = poll.id;
  if (container.dataset.poll !== key) {
    container.dataset.poll = key;
    container.innerHTML = poll.options
      .map(
        (o) => `<div class="bar-row" data-id="${o.id}">
          <div class="bar-label"><span>${escapeHtml(o.text)}</span><span class="bar-num"></span></div>
          <div class="bar-track"><div class="bar-fill"></div></div>
        </div>`
      )
      .join('');
  }
  for (const o of poll.options) {
    const row = container.querySelector(`[data-id="${o.id}"]`);
    const pct = total ? Math.round((o.votes / total) * 100) : 0;
    row.querySelector('.bar-fill').style.width = `${pct}%`;
    row.querySelector('.bar-num').textContent = `${o.votes} (${pct}%)`;
    row.classList.toggle('leader', max > 0 && o.votes === max);
  }
}
