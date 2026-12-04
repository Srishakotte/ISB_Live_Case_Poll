// Small helpers used by all three pages.

// Opens a live stream and calls onState(state) on every change. Reconnects on its own.
function connectLive(url, onState, onStatus) {
  const es = new EventSource(url);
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
// If votes are null (results hidden), shows just the option labels with empty bars.
function renderBars(container, poll, { forceShow = false } = {}) {
  const show = forceShow || poll.options.every((o) => o.votes !== null);
  const total = poll.totalVotes;
  const max = show ? Math.max(0, ...poll.options.map((o) => o.votes)) : 0;
  if (container.dataset.poll !== poll.id) {
    container.dataset.poll = poll.id;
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
    const pct = show && total ? Math.round((o.votes / total) * 100) : 0;
    row.querySelector('.bar-fill').style.width = `${pct}%`;
    row.querySelector('.bar-num').textContent = show ? `${o.votes} (${pct}%)` : '';
    row.classList.toggle('leader', show && max > 0 && o.votes === max);
  }
}

function pluralVotes(n) {
  return `${n} vote${n === 1 ? '' : 's'}`;
}

// Top navigation shared by all pages. `active` = 'vote' | 'screen' | 'admin'.
// Each tab is its own URL, so the projector can still open /screen directly.
function renderNav(active) {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const tabs = [
    { id: 'vote', href: '/', label: 'Student vote' },
    { id: 'screen', href: '/screen', label: 'Projector' },
    { id: 'admin', href: '/admin', label: 'Professor' },
  ];
  nav.className = 'topnav';
  nav.innerHTML = `<span class="brand">Case Poll</span><div class="tabs">${tabs
    .map((t) => `<a href="${t.href}" class="${t.id === active ? 'active' : ''}">${t.label}</a>`)
    .join('')}</div>`;
}
