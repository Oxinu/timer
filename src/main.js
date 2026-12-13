import './style.css';
import { store, isDemo } from './store.js';

const app = document.getElementById('app');
const PRESETS = [30, 60, 90, 120];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const icon = {
  play: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13"/><path d="M7 8l5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>',
  back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  bell: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
};

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg; el.setAttribute('role', 'status');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

function formatMs(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
const clock = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

// ---------- Router ----------
let cleanup = () => {};
function route() {
  cleanup(); cleanup = () => {};
  document.body.className = '';
  const m = location.pathname.match(/^\/t\/([A-Za-z0-9]+)\/?$/);
  if (m) timerView(m[1]); else createView();
}
function go(path) { history.pushState({}, '', path); route(); }
window.addEventListener('popstate', route);

// ---------- Drehrädchen ----------
function wheel(max, unit, label) {
  const col = document.createElement('div');
  col.className = 'wheel-col';
  const list = document.createElement('div');
  list.className = 'wheel-list'; list.tabIndex = 0;
  list.setAttribute('role', 'spinbutton');
  list.setAttribute('aria-label', label);
  list.setAttribute('aria-valuemin', '0'); list.setAttribute('aria-valuemax', String(max));
  for (let i = 0; i <= max; i++) {
    const it = document.createElement('div');
    it.className = 'wheel-item'; it.textContent = pad(i);
    it.addEventListener('click', () => api.set(i, true));
    list.appendChild(it);
  }
  const u = document.createElement('span');
  u.className = 'wheel-unit'; u.textContent = unit;
  col.append(list, u);

  let value = 0, onChange = () => {}, t;
  const mark = () => {
    [...list.children].forEach((c, i) => c.classList.toggle('sel', i === value));
    list.setAttribute('aria-valuenow', String(value));
  };
  list.addEventListener('scroll', () => {
    const v = Math.max(0, Math.min(max, Math.round(list.scrollTop / 40)));
    if (v !== value) { value = v; mark(); }
    clearTimeout(t); t = setTimeout(() => onChange(value), 120);
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); api.set(Math.max(0, value - 1), true); onChange(value); }
    if (e.key === 'ArrowDown') { e.preventDefault(); api.set(Math.min(max, value + 1), true); onChange(value); }
  });
  const api = {
    el: col,
    get value() { return value; },
    set(v, smooth = false) { value = v; mark(); list.scrollTo({ top: v * 40, behavior: smooth ? 'smooth' : 'instant' }); },
    onChange(fn) { onChange = fn; },
  };
  mark();
  return api;
}

// ---------- Timer einstellen ----------
function createView() {
  document.title = 'Neuer Timer · Shared Timer';
  app.innerHTML = `
    <div class="screen">
      <div class="row"><h1>Neuer Timer</h1></div>
      <div class="two">
        <div class="field"><label for="title">Titel (optional)</label><input id="title" class="input" maxlength="80" placeholder="z.B. Pizza"></div>
        <div class="field"><label for="name">Dein Name</label><input id="name" class="input" maxlength="40" placeholder="z.B. Markus"></div>
      </div>
      <div class="wheel" role="group" aria-label="Dauer einstellen"></div>
      <div class="presets"></div>
      <div class="grow"></div>
      <div style="display:flex;flex-direction:column;gap:12px">
        <button id="start" class="btn btn-primary">${icon.play}Starten und teilen</button>
        <p class="muted small center" style="margin:0">Du bekommst einen Link, den du per WhatsApp verschicken kannst.</p>
        ${isDemo ? '<p class="demo-note">Demo-Modus: Ohne Supabase funktioniert das Teilen nur in diesem Browser.</p>' : ''}
      </div>
    </div>`;

  const name = app.querySelector('#name');
  name.value = localStorage.getItem('owner-name') || '';
  const wheelEl = app.querySelector('.wheel');
  const h = wheel(23, 'Std', 'Stunden'), m = wheel(59, 'Min', 'Minuten'), s = wheel(59, 'Sek', 'Sekunden');
  wheelEl.append(h.el, m.el, s.el);

  const presetsEl = app.querySelector('.presets');
  const chips = PRESETS.map((min) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = `${min} min`;
    b.addEventListener('click', () => setDuration(min * 60));
    presetsEl.appendChild(b);
    return { b, min };
  });

  const total = () => h.value * 3600 + m.value * 60 + s.value;
  const sync = () => {
    chips.forEach(({ b, min }) => b.classList.toggle('on', total() === min * 60));
    app.querySelector('#start').disabled = total() === 0;
  };
  function setDuration(sec, smooth = true) {
    h.set(Math.floor(sec / 3600), smooth); m.set(Math.floor((sec % 3600) / 60), smooth); s.set(sec % 60, smooth);
    sync();
  }
  [h, m, s].forEach((w) => w.onChange(sync));
  requestAnimationFrame(() => setDuration(Number(localStorage.getItem('last-duration')) || 30 * 60, false));

  app.querySelector('#start').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const sec = total();
    if (!sec) return;
    btn.disabled = true;
    try {
      localStorage.setItem('owner-name', name.value.trim());
      localStorage.setItem('last-duration', String(sec));
      const { id, ownerToken } = await store.create(app.querySelector('#title').value.trim(), name.value.trim(), sec * 1000);
      localStorage.setItem(`owner:${id}`, ownerToken);
      go(`/t/${id}`);
      setTimeout(() => shareLink(id, true), 300);
    } catch (err) {
      console.error(err);
      toast('Timer konnte nicht erstellt werden');
      btn.disabled = false;
    }
  });
}

// ---------- Teilen ----------
const linkFor = (id) => `${location.origin}/t/${id}`;
async function shareLink(id, auto = false) {
  const url = linkFor(id);
  const text = 'Hier ist mein Timer, du siehst live, wann die Zeit abläuft:';
  if (navigator.share) {
    try { await navigator.share({ title: 'Shared Timer', text, url }); return; }
    catch (e) { if (e.name === 'AbortError' || auto) return; }
  }
  if (auto) return;
  location.href = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}

// ---------- Timer ansehen / steuern ----------
async function timerView(id) {
  app.innerHTML = '<div class="screen"><p class="muted center">Lade Timer …</p></div>';
  const token = localStorage.getItem(`owner:${id}`);
  const isOwner = !!token;
  let offset = 0, timer = null, viewers = 1, alerted = false, remind = false, raf;

  try {
    [offset, timer] = await Promise.all([store.serverOffset(), store.get(id)]);
  } catch (e) { console.error(e); }
  if (!timer) {
    app.innerHTML = `<div class="screen" style="justify-content:center;text-align:center">
      <h1>Timer nicht gefunden</h1><p class="muted">Der Link ist ungültig oder der Timer wurde gelöscht.</p>
      <a class="btn btn-primary" href="/" style="text-decoration:none">Eigenen Timer erstellen</a></div>`;
    return;
  }

  const now = () => Date.now() + offset;
  const remaining = () => timer.status === 'paused' ? timer.remainingMs : timer.status === 'stopped' ? 0 : timer.endAt - now();
  const isOver = () => timer.status !== 'paused' && remaining() <= 0;

  const unsubscribe = store.subscribe(id, (t) => {
    if (!t) return;
    const wasOver = isOver();
    timer = t;
    if (wasOver && !isOver()) alerted = false;
    render();
  }, (n) => { viewers = n; updateBadge(); });

  const onVisible = () => { if (document.visibilityState === 'visible') store.get(id).then((t) => { if (t) { timer = t; render(); } }).catch(() => {}); };
  document.addEventListener('visibilitychange', onVisible);
  cleanup = () => { unsubscribe(); cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVisible); };

  const C = 2 * Math.PI * 126;
  let mode = null;

  function render() {
    const over = isOver();
    const nextMode = over ? 'over' : 'live';
    if (nextMode !== mode) { mode = nextMode; over ? renderOver() : renderLive(); }
    else if (!over) updateLive();
    if (over && !alerted) { alerted = true; if (timer.status === "stopped" || now() - timer.endAt < 60000) alarm(); }
  }

  function renderLive() {
    document.body.className = '';
    const title = timer.title || 'Timer';
    document.title = `${title} · Shared Timer`;
    app.innerHTML = `
      <div class="screen">
        <div class="row">
          ${isOwner ? `<a class="icon-btn" href="/" aria-label="Neuer Timer">${icon.back}</a>` : '<span></span>'}
          <span class="badge" id="badge"></span>
        </div>
        ${!isOwner && timer.ownerName ? `<p class="muted center" style="margin:0">${esc(timer.ownerName)} hat einen Timer mit dir geteilt</p>` : ''}
        <h1 class="center">${esc(title)}</h1>
        <div class="ring">
          <svg viewBox="0 0 280 280" aria-hidden="true">
            <circle class="track" cx="140" cy="140" r="126" fill="none" stroke-width="14"/>
            <circle class="bar" id="bar" cx="140" cy="140" r="126" fill="none" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}"/>
          </svg>
          <div class="ring-center">
            <span class="digits" id="digits" role="timer" aria-live="off"></span>
            <span class="muted" id="ends" style="font-size:14px"></span>
          </div>
        </div>
        ${isOwner ? `
        <div class="ctrls">
          <button class="btn btn-ghost" id="pause"></button>
          <button class="btn btn-ghost" id="add5">+5 Min</button>
          <button class="btn btn-ghost danger" id="stop">Beenden</button>
        </div>
        <div class="grow"></div>
        <div class="card">
          <div class="row">
            <span class="link grow">${esc(linkFor(id).replace(/^https?:\/\//, ''))}</span>
            <button class="icon-btn" id="copy" aria-label="Link kopieren" style="border-radius:12px">${icon.copy}</button>
          </div>
          <button class="btn btn-primary" id="share">${icon.share}Per WhatsApp teilen</button>
        </div>` : `
        <div class="grow"></div>
        <button class="btn btn-ghost" id="remind">${icon.bell}<span>Erinnere mich bei Ablauf</span></button>
        <p class="muted small center" style="margin:0">Eigenen Timer teilen? <a href="/">Timer erstellen</a></p>`}
      </div>`;

    if (isOwner) {
      app.querySelector('#pause').addEventListener('click', () => act(timer.status === 'paused' ? 'resume' : 'pause'));
      app.querySelector('#add5').addEventListener('click', () => act('add', 5 * 60 * 1000));
      app.querySelector('#stop').addEventListener('click', () => act('stop'));
      app.querySelector('#copy').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(linkFor(id)); toast('Link kopiert'); } catch { toast(linkFor(id)); }
      });
      app.querySelector('#share').addEventListener('click', () => shareLink(id));
    } else {
      app.querySelector('#remind').addEventListener('click', enableReminder);
    }
    updateLive(); tick();
  }

  function updateBadge() {
    const b = app.querySelector('#badge');
    if (!b) return;
    const paused = timer.status === 'paused';
    b.className = `badge${paused ? ' paused' : ''}`;
    const who = viewers > 1 ? ` · ${viewers} schauen zu` : '';
    b.innerHTML = `<span class="dot"></span>${paused ? 'Pausiert' : 'Live'}${who}`;
  }

  function updateLive() {
    const rem = remaining();
    const d = app.querySelector('#digits');
    if (!d) return;
    const txt = formatMs(rem);
    d.textContent = txt;
    d.classList.toggle('long', txt.length > 5);
    const frac = Math.max(0, Math.min(1, rem / timer.durationMs));
    app.querySelector('#bar').style.strokeDashoffset = String(C * (1 - frac));
    app.querySelector('#ends').textContent = timer.status === 'paused' ? 'pausiert' : `läuft ab um ${clock(timer.endAt)} Uhr`;
    const p = app.querySelector('#pause');
    if (p) p.textContent = timer.status === 'paused' ? 'Weiter' : 'Pause';
    updateBadge();
  }

  function tick() {
    cancelAnimationFrame(raf);
    let last = '';
    const loop = () => {
      if (isOver()) { render(); return; }
      const txt = formatMs(remaining());
      if (txt !== last) { last = txt; updateLive(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  function renderOver() {
    cancelAnimationFrame(raf);
    document.body.className = 'expired';
    document.title = '⏰ Zeit abgelaufen · Shared Timer';
    const at = timer.status === 'stopped' ? 'Beendet' : `Abgelaufen um ${clock(timer.endAt)} Uhr`;
    app.innerHTML = `
      <div class="screen" style="gap:20px">
        <div class="grow"></div>
        <div class="bell"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg></div>
        ${timer.title ? `<span style="font-size:16px;font-weight:600">${esc(timer.title)}</span>` : ''}
        <h1 role="alert">Zeit<br>abgelaufen!</h1>
        <div style="font-family:var(--display);font-size:40px;font-weight:700">00:00</div>
        <span>${at}</span>
        <div class="grow"></div>
        ${!isOwner && timer.ownerName ? `<span style="font-size:14px">Geteilt von ${esc(timer.ownerName)}</span>` : ''}
        ${isOwner
          ? `<button class="btn btn-dark" id="restart">Nochmal starten</button><a class="btn btn-dark" href="/" style="background:transparent;color:var(--on-accent);border:2px solid var(--on-accent)">Neuer Timer</a>`
          : '<a class="btn btn-dark" href="/">Eigenen Timer erstellen</a>'}
      </div>`;
    app.querySelector('#restart')?.addEventListener('click', () => act('restart'));
  }

  async function act(action, value) {
    try {
      await store.control(id, token, action, value);
      const t = await store.get(id);
      if (t) { const wasOver = isOver(); timer = t; if (wasOver && !isOver()) alerted = false; render(); }
    } catch (e) { console.error(e); toast('Das hat nicht geklappt'); }
  }

  async function enableReminder() {
    remind = true;
    unlockAudio();
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    const b = app.querySelector('#remind span');
    if (b) b.textContent = 'Erinnerung an (Seite offen lassen)';
  }

  function alarm() {
    navigator.vibrate?.([300, 150, 300, 150, 600]);
    beep();
    if (remind && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      try { new Notification('Zeit abgelaufen!', { body: timer.title || 'Dein geteilter Timer ist abgelaufen.' }); } catch {}
    }
  }

  render();
}

// ---------- Ton ----------
let audioCtx;
function unlockAudio() {
  try { audioCtx ??= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
}
document.addEventListener('pointerdown', unlockAudio, { once: true });
function beep() {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const t0 = audioCtx.currentTime;
  [0, 0.35, 0.7].forEach((d) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.28);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + d); o.stop(t0 + d + 0.3);
  });
}

route();
