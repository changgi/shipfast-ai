-- 0002_credits_rpc.sql — atomic credit spend + monthly plan allowance (P3)
--
-- Apply after 0001_init.sql (SQL editor or `supabase db push`).
--
-- spend_credits(p_user_id, p_amount, p_reason, p_ref) returns boolean
--   * SECURITY DEFINER with a pinned search_path; execute is revoked from
--     PUBLIC / anon / authenticated and granted to service_role only, so a
--     signed-in user can never call it to change their own balance.
--   * Serializes concurrent spends for one user with pg_advisory_xact_lock,
--     then checks balance = coalesce(sum(credit_ledger.amount), 0).
--   * Returns false (writing nothing) when the balance is below p_amount.
--   * Idempotent on (user_id, ref): replaying the same p_ref returns true
--     without double-charging (backed by credit_ledger_user_ref_uidx).
--
-- monthly_reset(p_period default null) returns integer
--   * Grants each user with an active subscription their plan's monthly
--     allowance (EARLY 500 · STARTER 1,000 · PRO 2,500), idempotent on
--     ref = 'monthly:<YYYY-MM>:<user_id>'. Safe to re-run.
--   * Schedule it on the 1st of each month with pg_cron (optional — enable the
--     extension in Database → Extensions first):
--
--       select cron.schedule(
--         'shipfast-monthly-reset',
--         '0 0 1 * *',
--         $$select public.monthly_reset()$$
--       );
--
--     Without pg_cron, call `select public.monthly_reset();` from a monthly
--     Vercel Cron / GitHub Actions job using the service-role key.
--   * One-time licence purchases (Polar `order.paid`) are granted once by the
--     webhook in polar-grants.ts and are not part of monthly_reset.

-- ---------------------------------------------------------------------------
-- plan_monthly_credits — plan → monthly allowance (mirrors PLAN_CREDITS)
-- ---------------------------------------------------------------------------
create or replace function public.plan_monthly_credits(p_plan text)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_plan
    when 'early' then 500
    when 'starter' then 1000
    when 'pro' then 2500
    else 0
  end;
$$;

revoke all on function public.plan_monthly_credits(text) from public;
grant execute on function public.plan_monthly_credits(text) to service_role;

-- ---------------------------------------------------------------------------
-- spend_credits — atomic balance check + ledger insert
-- ---------------------------------------------------------------------------
create or replace function public.spend_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text,
  p_ref text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance integer;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required' using errcode = '22004';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'p_amount must be a positive integer' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'p_reason is required' using errcode = '22023';
  end if;

  -- Same charge replayed before we take the lock.
  if p_ref is not null and exists (
    select 1 from public.credit_ledger
    where user_id = p_user_id and ref = p_ref
  ) then
    return true;
  end if;

  -- Serialize concurrent spends per user for the rest of this transaction.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- Re-check after the lock: a concurrent request may have booked the ref.
  if p_ref is not null and exists (
    select 1 from public.credit_ledger
    where user_id = p_user_id and ref = p_ref
  ) then
    return true;
  end if;

  select coalesce(sum(amount), 0)::integer
    into v_balance
    from public.credit_ledger
   where user_id = p_user_id;

  if v_balance < p_amount then
    return false;
  end if;

  begin
    insert into public.credit_ledger (user_id, amount, reason, ref)
    values (p_user_id, -p_amount, p_reason, p_ref);
  exception when unique_violation then
    return true; -- another request booked the same ref first
  end;

  return true;
end;
$$;

revoke all on function public.spend_credits(uuid, integer, text, text) from public;
revoke all on function public.spend_credits(uuid, integer, text, text) from anon;
revoke all on function public.spend_credits(uuid, integer, text, text) from authenticated;
grant execute on function public.spend_credits(uuid, integer, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- monthly_reset — grant active subscribers their monthly plan allowance
-- ---------------------------------------------------------------------------
create or replace function public.monthly_reset(p_period text default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_period text := coalesce(p_period, to_char(now() at time zone 'utc', 'YYYY-MM'));
  v_credits integer;
  v_granted integer := 0;
  v_row record;
begin
  for v_row in
    select distinct on (s.user_id) s.user_id, s.plan
      from public.subscriptions s
     where s.status = 'active'
       and s.plan in ('early', 'starter', 'pro')
     order by s.user_id, s.updated_at desc
  loop
    v_credits := public.plan_monthly_credits(v_row.plan);
    if v_credits > 0 then
      begin
        insert into public.credit_ledger (user_id, amount, reason, ref)
        values (
          v_row.user_id,
          v_credits,
          'monthly_reset:' || v_row.plan,
          'monthly:' || v_period || ':' || v_row.user_id::text
        );
        v_granted := v_granted + 1;
      exception when unique_violation then
        -- Already granted for this period (safe re-run).
        null;
      end;
    end if;
  end loop;

  return v_granted;
end;
$$;

revoke all on function public.monthly_reset(text) from public;
revoke all on function public.monthly_reset(text) from anon;
revoke all on function public.monthly_reset(text) from authenticated;
grant execute on function public.monthly_reset(text) to service_role;

-- Optional pg_cron schedule (uncomment after enabling the pg_cron extension):
-- select cron.schedule(
--   'shipfast-monthly-reset',
--   '0 0 1 * *',
--   $$select public.monthly_reset()$$
-- );
