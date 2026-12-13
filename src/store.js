// Datenzugriff. Mit Supabase-Zugangsdaten (siehe .env.example) wird live über Supabase geteilt.
// Ohne Zugangsdaten läuft ein lokaler Demo-Modus (nur im selben Browser, zwischen Tabs).
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isDemo = !(url && key);

function normalize(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title || '',
    ownerName: row.owner_name || '',
    durationMs: Number(row.duration_ms),
    endAt: row.end_at ? new Date(row.end_at).getTime() : null,
    remainingMs: row.remaining_ms == null ? null : Number(row.remaining_ms),
    status: row.status,
  };
}

function supabaseStore() {
  const sb = createClient(url, key, { auth: { persistSession: false } });

  return {
    async serverOffset() {
      const t0 = Date.now();
      const { data, error } = await sb.rpc('server_now');
      if (error) return 0;
      const t1 = Date.now();
      return new Date(data).getTime() - (t0 + t1) / 2;
    },
    async create(title, ownerName, durationMs) {
      const { data, error } = await sb.rpc('create_timer', {
        p_title: title, p_owner_name: ownerName, p_duration_ms: durationMs,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return { id: row.id, ownerToken: row.owner_token };
    },
    async get(id) {
      const { data, error } = await sb.from('timers').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return normalize(data);
    },
    async control(id, token, action, value = 0) {
      const { error } = await sb.rpc('control_timer', { p_id: id, p_token: token, p_action: action, p_value: value });
      if (error) throw error;
    },
    // onChange(timer), onViewers(count)
    subscribe(id, onChange, onViewers) {
      const channel = sb.channel(`timer:${id}`, { config: { presence: { key: crypto.randomUUID() } } });
      channel
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'timers', filter: `id=eq.${id}` },
          (payload) => onChange(normalize(payload.new)))
        .on('presence', { event: 'sync' }, () => onViewers(Object.keys(channel.presenceState()).length))
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({ at: Date.now() });
            // Nach (Wieder-)Verbindung frisch laden, falls Änderungen verpasst wurden
            const fresh = await this.get(id).catch(() => null);
            if (fresh) onChange(fresh);
          }
        });
      return () => sb.removeChannel(channel);
    },
  };
}

function demoStore() {
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('shared-timer') : null;
  const read = (id) => JSON.parse(localStorage.getItem(`demo-timer:${id}`) || 'null');
  const write = (t) => {
    localStorage.setItem(`demo-timer:${t.id}`, JSON.stringify(t));
    bc?.postMessage(t.id);
  };
  const tokens = (id) => localStorage.getItem(`demo-token:${id}`);

  return {
    async serverOffset() { return 0; },
    async create(title, ownerName, durationMs) {
      const id = Math.random().toString(36).slice(2, 9);
      const ownerToken = crypto.randomUUID();
      localStorage.setItem(`demo-token:${id}`, ownerToken);
      write({ id, title, owner_name: ownerName, duration_ms: durationMs, end_at: Date.now() + durationMs, remaining_ms: null, status: 'running' });
      return { id, ownerToken };
    },
    async get(id) { return normalize(read(id)); },
    async control(id, token, action, value = 0) {
      if (tokens(id) !== token) throw new Error('not allowed');
      const t = read(id);
      const now = Date.now();
      if (action === 'pause' && t.status === 'running') Object.assign(t, { status: 'paused', remaining_ms: Math.max(0, t.end_at - now), end_at: null });
      else if (action === 'resume' && t.status === 'paused') Object.assign(t, { status: 'running', end_at: now + t.remaining_ms, remaining_ms: null });
      else if (action === 'add') {
        if (t.status === 'paused') t.remaining_ms = Math.max(0, t.remaining_ms + value);
        else Object.assign(t, { status: 'running', end_at: Math.max(t.end_at, now) + value });
      } else if (action === 'stop') Object.assign(t, { status: 'stopped', end_at: Math.min(t.end_at ?? now, now), remaining_ms: null });
      else if (action === 'restart') Object.assign(t, { status: 'running', end_at: now + t.duration_ms, remaining_ms: null });
      write(t);
    },
    subscribe(id, onChange, onViewers) {
      onViewers(1);
      const handler = (e) => { if (e.data === id) onChange(normalize(read(id))); };
      bc?.addEventListener('message', handler);
      return () => bc?.removeEventListener('message', handler);
    },
  };
}

export const store = isDemo ? demoStore() : supabaseStore();
