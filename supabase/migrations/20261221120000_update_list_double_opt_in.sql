-- The product-update list: no anonymous way onto it, and double opt-in.
--
-- 20261021000000_update_list.sql granted noshashi_subscribe to anon. The
-- anon key is public, so anyone could call /rest/v1/rpc/noshashi_subscribe
-- directly, around /api/subscribe and its rate limit, and add any address
-- or put an unsubscribed address back on the list. Supabase's advisor
-- flags it (lints 0028 and 0029).
--
-- From here:
--
--   * noshashi_subscribe is callable by service_role only. /api/subscribe
--     calls it server-side. It records a request and returns a confirmation
--     token; it never confirms anything itself.
--   * An address is on the list only once its confirmation link is used
--     (noshashi_confirm_subscription, service_role only). Re-subscribing an
--     address that unsubscribed leaves it unsubscribed and unconfirmed until
--     that link is used.
--   * noshashi_update_recipients (service_role only) is what
--     scripts/send-update.mjs reads: confirmed rows that have not
--     unsubscribed, and nothing else.
--   * noshashi_unsubscribe(uuid) is unchanged and stays callable by anon:
--     it needs the random token from an email, and leaving must never depend
--     on a server secret being configured.
--
-- Rows that exist before this migration were never confirmed, so they keep
-- confirmed_at null and receive nothing until the address confirms.

alter table noshashi.update_subscribers
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirm_token uuid default gen_random_uuid(),
  add column if not exists confirm_sent_at timestamptz;

create unique index if not exists update_subscribers_confirm_token_key
  on noshashi.update_subscribers (confirm_token);

-- Returns the confirmation token to email, or null when no email should go
-- out: the address is already confirmed and subscribed, or a confirmation
-- went to it less than 15 minutes ago. The caller says the same thing in
-- every case, so the answer does not reveal who is on the list, and the
-- throttle stops the endpoint being used to flood someone's inbox.
create or replace function public.noshashi_subscribe(p_email text, p_source text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid;
begin
  insert into noshashi.update_subscribers as s (email, source, confirm_sent_at)
  values (trim(p_email), left(p_source, 80), now())
  on conflict (lower(email)) do update
    set confirmed_at = null,
        confirm_token = coalesce(s.confirm_token, gen_random_uuid()),
        confirm_sent_at = now(),
        source = coalesce(excluded.source, s.source)
    where (s.confirmed_at is null or s.unsubscribed_at is not null)
      and (s.confirm_sent_at is null or s.confirm_sent_at < now() - interval '15 minutes')
  returning s.confirm_token into v_token;
  return v_token;
end;
$$;

-- Uses a confirmation link. True when it subscribed the address; false for
-- an unknown, used or expired (7 days) token. Only a token that was
-- actually emailed (confirm_sent_at set) can confirm.
create or replace function public.noshashi_confirm_subscription(p_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with done as (
    update noshashi.update_subscribers
       set confirmed_at = now(),
           unsubscribed_at = null,
           -- An unsubscribe link already sent and used must not work on
           -- the new subscription's behalf, nor stop working for it later.
           token = case when unsubscribed_at is not null then gen_random_uuid() else token end,
           confirm_token = null
     where confirm_token = p_token
       and confirm_sent_at is not null
       and confirm_sent_at > now() - interval '7 days'
       and (confirmed_at is null or unsubscribed_at is not null)
    returning 1
  )
  select exists (select 1 from done);
$$;

-- The send list, one page at a time in id order (PostgREST caps the rows a
-- single response returns). Confirmed and not unsubscribed, nothing else.
create or replace function public.noshashi_update_recipients(p_after uuid default null, p_limit integer default 500)
returns table (id uuid, email text, token uuid, confirmed_at timestamptz, unsubscribed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.email, s.token, s.confirmed_at, s.unsubscribed_at
    from noshashi.update_subscribers s
   where s.confirmed_at is not null
     and s.unsubscribed_at is null
     and (p_after is null or s.id > p_after)
   order by s.id
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

-- Supabase's default privileges grant EXECUTE on new public functions to
-- anon and authenticated directly, so revoking from PUBLIC alone is not
-- enough: each role is named.
revoke all on function public.noshashi_subscribe(text, text) from public, anon, authenticated;
revoke all on function public.noshashi_confirm_subscription(uuid) from public, anon, authenticated;
revoke all on function public.noshashi_update_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function public.noshashi_subscribe(text, text) to service_role;
grant execute on function public.noshashi_confirm_subscription(uuid) to service_role;
grant execute on function public.noshashi_update_recipients(uuid, integer) to service_role;

-- Unchanged, restated so this file alone says who can leave the list.
grant execute on function public.noshashi_unsubscribe(uuid) to anon;
