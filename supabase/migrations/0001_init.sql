-- 0001_init.sql — ShipFast AI core schema (P2)
--
-- Tables: profiles, subscriptions, credit_ledger, chats, messages, api_keys,
--         mcp_servers, polar_events
-- Every table has Row Level Security enabled.
--   * User-writable tables (profiles, chats, messages, api_keys, mcp_servers)
--     carry select/insert/update/(delete) policies scoped to auth.uid().
--   * Billing tables (subscriptions, credit_ledger) are select-only for the
--     owner; only the service role (webhook / chat completion) may write them,
--     so a signed-in user can never grant themselves credits.
--   * polar_events has RLS enabled with no policies: service role only.
--
-- Credit balance is never stored as a column; it is always
--   select coalesce(sum(amount), 0) from credit_ledger where user_id = auth.uid().

-- ---------------------------------------------------------------------------
-- profiles — one row per auth user, created automatically by trigger
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- subscriptions — Polar.sh subscription state (written by service role only)
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  polar_customer_id text,
  polar_subscription_id text unique,
  plan text not null check (plan in ('early', 'starter', 'pro')),
  status text not null default 'active',
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_id_idx
  on public.subscriptions (user_id);

alter table public.subscriptions enable row level security;

create policy "subscriptions_select_own"
  on public.subscriptions for select
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- credit_ledger — append-only credit ledger; balance = sum(amount)
-- ---------------------------------------------------------------------------
create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null,
  ref text,
  created_at timestamptz not null default now()
);

create index if not exists credit_ledger_user_created_idx
  on public.credit_ledger (user_id, created_at desc);

-- Idempotency for grants / charges: one ledger row per (user, ref).
create unique index if not exists credit_ledger_user_ref_uidx
  on public.credit_ledger (user_id, ref)
  where ref is not null;

alter table public.credit_ledger enable row level security;

create policy "credit_ledger_select_own"
  on public.credit_ledger for select
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- chats / messages — chat history
-- ---------------------------------------------------------------------------
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now()
);

create index if not exists chats_user_created_idx
  on public.chats (user_id, created_at desc);

alter table public.chats enable row level security;

create policy "chats_select_own"
  on public.chats for select
  using (auth.uid() = user_id);

create policy "chats_insert_own"
  on public.chats for insert
  with check (auth.uid() = user_id);

create policy "chats_update_own"
  on public.chats for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "chats_delete_own"
  on public.chats for delete
  using (auth.uid() = user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  tokens integer not null default 0,
  credits integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists messages_chat_created_idx
  on public.messages (chat_id, created_at);

alter table public.messages enable row level security;

create policy "messages_select_own"
  on public.messages for select
  using (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

create policy "messages_insert_own"
  on public.messages for insert
  with check (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

create policy "messages_update_own"
  on public.messages for update
  using (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

create policy "messages_delete_own"
  on public.messages for delete
  using (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- api_keys — BYOK vault. Only AES-256-GCM ciphertext + iv + auth tag + last4.
-- The plaintext key never reaches this table.
-- ---------------------------------------------------------------------------
create table if not exists public.api_keys (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('openai', 'anthropic')),
  ciphertext text not null,
  iv text not null,
  tag text not null,
  last4 text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);

alter table public.api_keys enable row level security;

create policy "api_keys_select_own"
  on public.api_keys for select
  using (auth.uid() = user_id);

create policy "api_keys_insert_own"
  on public.api_keys for insert
  with check (auth.uid() = user_id);

create policy "api_keys_update_own"
  on public.api_keys for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "api_keys_delete_own"
  on public.api_keys for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- mcp_servers — user-configured MCP endpoints (HTTP / SSE)
-- ---------------------------------------------------------------------------
create table if not exists public.mcp_servers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  url text not null,
  transport text not null default 'http' check (transport in ('http', 'sse')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists mcp_servers_user_id_idx
  on public.mcp_servers (user_id);

alter table public.mcp_servers enable row level security;

create policy "mcp_servers_select_own"
  on public.mcp_servers for select
  using (auth.uid() = user_id);

create policy "mcp_servers_insert_own"
  on public.mcp_servers for insert
  with check (auth.uid() = user_id);

create policy "mcp_servers_update_own"
  on public.mcp_servers for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "mcp_servers_delete_own"
  on public.mcp_servers for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- polar_events — webhook idempotency ledger (service role only; RLS denies all
-- for anon/authenticated because no policy is defined)
-- ---------------------------------------------------------------------------
create table if not exists public.polar_events (
  event_id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.polar_events enable row level security;
