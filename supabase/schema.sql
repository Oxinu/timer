-- Shared Timer: Datenbank-Schema für Supabase
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und ausführen.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.timers (
  id            text primary key,
  title         text not null default '',
  owner_name    text not null default '',
  duration_ms   bigint not null,
  -- läuft: end_at gesetzt, remaining_ms null
  -- pausiert: end_at null, remaining_ms gesetzt
  end_at        timestamptz,
  remaining_ms  bigint,
  status        text not null default 'running' check (status in ('running', 'paused', 'stopped')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.timers enable row level security;

-- Jeder mit dem Link darf lesen, aber niemand direkt schreiben (nur über die Funktionen unten).
drop policy if exists "timers are readable" on public.timers;
create policy "timers are readable" on public.timers for select using (true);
revoke insert, update, delete on public.timers from anon, authenticated;
grant select on public.timers to anon, authenticated;

-- Geheime Steuer-Tokens liegen in einer eigenen Tabelle ohne Lesezugriff für Clients.
create table if not exists public.timer_secrets (
  timer_id text primary key references public.timers(id) on delete cascade,
  owner_token_hash text not null
);
alter table public.timer_secrets enable row level security;
revoke all on public.timer_secrets from anon, authenticated;

-- Realtime für die Tabelle einschalten
do $$ begin
  alter publication supabase_realtime add table public.timers;
exception when duplicate_object then null; end $$;

-- Serverzeit, damit alle Geräte synchron zählen
create or replace function public.server_now() returns timestamptz
language sql stable as $$ select now() $$;

-- Timer anlegen. Gibt ID und geheimen Steuer-Token zurück.
create or replace function public.create_timer(p_title text, p_owner_name text, p_duration_ms bigint)
returns table (id text, owner_token text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id text;
  v_token text := encode(gen_random_bytes(24), 'hex');
  v_alphabet text := 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if p_duration_ms <= 0 or p_duration_ms > 7 * 24 * 3600 * 1000 then
    raise exception 'invalid duration';
  end if;
  loop
    v_id := '';
    for i in 1..7 loop
      v_id := v_id || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from timers t where t.id = v_id);
  end loop;

  insert into timers (id, title, owner_name, duration_ms, end_at, status)
  values (v_id, left(coalesce(p_title, ''), 80), left(coalesce(p_owner_name, ''), 40), p_duration_ms,
          now() + make_interval(secs => p_duration_ms / 1000.0), 'running');
  insert into timer_secrets (timer_id, owner_token_hash) values (v_id, encode(digest(v_token, 'sha256'), 'hex'));

  return query select v_id, v_token;
end $$;

-- Timer steuern: pause, resume, add (p_value = ms), stop, restart
create or replace function public.control_timer(p_id text, p_token text, p_action text, p_value bigint default 0)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  t timers%rowtype;
begin
  select * into t from timers where timers.id = p_id for update;
  if not found or not exists (
    select 1 from timer_secrets s where s.timer_id = p_id and s.owner_token_hash = encode(digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'not allowed';
  end if;

  if p_action = 'pause' and t.status = 'running' then
    update timers set status = 'paused', remaining_ms = greatest(0, (extract(epoch from (t.end_at - now())) * 1000)::bigint),
      end_at = null, updated_at = now() where timers.id = p_id;
  elsif p_action = 'resume' and t.status = 'paused' then
    update timers set status = 'running', end_at = now() + make_interval(secs => t.remaining_ms / 1000.0),
      remaining_ms = null, updated_at = now() where timers.id = p_id;
  elsif p_action = 'add' and p_value between -86400000 and 86400000 then
    if t.status = 'paused' then
      update timers set remaining_ms = greatest(0, t.remaining_ms + p_value), updated_at = now() where timers.id = p_id;
    else
      update timers set status = 'running',
        end_at = greatest(t.end_at, now()) + make_interval(secs => p_value / 1000.0),
        updated_at = now() where timers.id = p_id;
    end if;
  elsif p_action = 'stop' then
    update timers set status = 'stopped', end_at = coalesce(least(t.end_at, now()), now()), remaining_ms = null,
      updated_at = now() where timers.id = p_id;
  elsif p_action = 'restart' then
    update timers set status = 'running', end_at = now() + make_interval(secs => t.duration_ms / 1000.0),
      remaining_ms = null, updated_at = now() where timers.id = p_id;
  else
    raise exception 'invalid action';
  end if;
end $$;

grant execute on function public.server_now() to anon, authenticated;
grant execute on function public.create_timer(text, text, bigint) to anon, authenticated;
grant execute on function public.control_timer(text, text, text, bigint) to anon, authenticated;
