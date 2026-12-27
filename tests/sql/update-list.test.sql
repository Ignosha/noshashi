-- needs: 20261021000000_update_list.sql 20261221120000_update_list_double_opt_in.sql
-- The product-update list: who may call what, and double opt-in.
begin;
do $t$
declare
  t1 uuid; t2 uuid; old_unsub uuid; new_unsub uuid; n int; ok boolean;
begin
  -- Privileges. Only the server (service_role) can put an address on the
  -- list, confirm it, or read it. Anyone holding an email's token can leave.
  if has_function_privilege('anon', 'public.noshashi_subscribe(text,text)', 'execute') then raise exception 'FAILED: anon can subscribe'; end if;
  if has_function_privilege('authenticated', 'public.noshashi_subscribe(text,text)', 'execute') then raise exception 'FAILED: authenticated can subscribe'; end if;
  if not has_function_privilege('service_role', 'public.noshashi_subscribe(text,text)', 'execute') then raise exception 'FAILED: service_role cannot subscribe'; end if;
  if has_function_privilege('anon', 'public.noshashi_confirm_subscription(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.noshashi_confirm_subscription(uuid)', 'execute') then raise exception 'FAILED: confirm is public'; end if;
  if has_function_privilege('anon', 'public.noshashi_update_recipients(uuid,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.noshashi_update_recipients(uuid,integer)', 'execute') then raise exception 'FAILED: recipient list is public'; end if;
  if not has_function_privilege('anon', 'public.noshashi_unsubscribe(uuid)', 'execute') then raise exception 'FAILED: anon cannot unsubscribe'; end if;
  if has_table_privilege('anon', 'noshashi.update_subscribers', 'select') or has_table_privilege('authenticated', 'noshashi.update_subscribers', 'insert') then raise exception 'FAILED: table readable'; end if;

  execute 'set local role anon';
  begin
    perform public.noshashi_subscribe('direct@example.invalid', 'rest');
    raise exception 'FAILED: anon called subscribe';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  -- Rows from before double opt-in were never confirmed: not sent to, and
  -- their never-emailed confirm token does nothing.
  insert into noshashi.update_subscribers (email, source) values ('legacy@example.invalid', 'legacy');
  select confirm_token into t1 from noshashi.update_subscribers where email = 'legacy@example.invalid';
  if t1 is null then raise exception 'FAILED: legacy row has no confirm token'; end if;

  execute 'set local role service_role';
  if public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: unsent token confirmed'; end if;
  select count(*) into n from public.noshashi_update_recipients();
  if n <> 0 then raise exception 'FAILED: unconfirmed legacy row is a recipient'; end if;

  -- A new address: pending until confirmed.
  t1 := public.noshashi_subscribe('  Reader@Example.invalid ', 'inline:/');
  if t1 is null then raise exception 'FAILED: no confirm token for a new address'; end if;
  select count(*) into n from public.noshashi_update_recipients();
  if n <> 0 then raise exception 'FAILED: pending address is a recipient'; end if;

  -- Asking again straight away sends nothing (throttle), whatever the case.
  if public.noshashi_subscribe('reader@example.invalid', null) is not null then raise exception 'FAILED: throttle'; end if;
  execute 'reset role';
  update noshashi.update_subscribers set confirm_sent_at = now() - interval '20 minutes' where lower(email) = 'reader@example.invalid';
  execute 'set local role service_role';
  t2 := public.noshashi_subscribe('READER@example.invalid', null);
  if t2 is null or t2 = t1 then raise exception 'FAILED: resend did not rotate pending token'; end if;
  if public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: replaced pending token confirmed'; end if;
  t1 := t2;

  if public.noshashi_confirm_subscription(gen_random_uuid()) then raise exception 'FAILED: unknown token confirmed'; end if;
  if not public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: confirm'; end if;
  if public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: token reused'; end if;
  select count(*), min(token::text)::uuid into n, old_unsub from public.noshashi_update_recipients();
  if n <> 1 then raise exception 'FAILED: confirmed address not a recipient (got: %)', n; end if;

  -- Confirmed and subscribed: nothing to send.
  execute 'reset role';
  update noshashi.update_subscribers set confirm_sent_at = now() - interval '1 day' where lower(email) = 'reader@example.invalid';
  execute 'set local role service_role';
  if public.noshashi_subscribe('reader@example.invalid', null) is not null then raise exception 'FAILED: confirmed address got a new token'; end if;
  execute 'reset role';
  if (select confirmed_at from noshashi.update_subscribers where lower(email) = 'reader@example.invalid') is null then raise exception 'FAILED: subscribe unconfirmed a confirmed address'; end if;

  -- Leaving needs only the token, as anon.
  execute 'set local role anon';
  if not public.noshashi_unsubscribe(old_unsub) then raise exception 'FAILED: unsubscribe'; end if;
  execute 'reset role';
  execute 'set local role service_role';
  select count(*) into n from public.noshashi_update_recipients();
  if n <> 0 then raise exception 'FAILED: unsubscribed address is a recipient'; end if;

  -- Re-subscribing an unsubscribed address does not put it back: it stays
  -- unsubscribed and unconfirmed until the new link is used.
  t2 := public.noshashi_subscribe('reader@example.invalid', 'inline:/pricing/');
  if t2 is null or t2 = t1 then raise exception 'FAILED: re-subscribe token'; end if;
  execute 'reset role';
  select count(*) into n from noshashi.update_subscribers
   where lower(email) = 'reader@example.invalid' and confirmed_at is null and unsubscribed_at is not null;
  if n <> 1 then raise exception 'FAILED: re-subscribe changed state before confirmation'; end if;
  execute 'set local role service_role';
  select count(*) into n from public.noshashi_update_recipients();
  if n <> 0 then raise exception 'FAILED: re-subscribed address sent to before confirming'; end if;

  if not public.noshashi_confirm_subscription(t2) then raise exception 'FAILED: re-confirm'; end if;
  select count(*), min(token::text)::uuid into n, new_unsub from public.noshashi_update_recipients();
  if n <> 1 then raise exception 'FAILED: re-confirmed address not a recipient'; end if;
  if new_unsub = old_unsub then raise exception 'FAILED: used unsubscribe token not rotated'; end if;

  -- Confirmation links expire after 7 days.
  t1 := public.noshashi_subscribe('late@example.invalid', null);
  execute 'reset role';
  update noshashi.update_subscribers set confirm_sent_at = now() - interval '8 days' where email = 'late@example.invalid';
  execute 'set local role service_role';
  if public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: expired link confirmed'; end if;

  -- Retrying an expired request must not resurrect an old link.
  t2 := public.noshashi_subscribe('late@example.invalid', null);
  if t2 is null or t2 = t1 then raise exception 'FAILED: retry resurrected expired token'; end if;
  if public.noshashi_confirm_subscription(t1) then raise exception 'FAILED: old token usable after retry'; end if;

  -- Paging: ids ascending, limit honoured.
  execute 'reset role';
  insert into noshashi.update_subscribers (email, confirmed_at)
  select 'page' || g || '@example.invalid', now() from generate_series(1, 5) g;
  execute 'set local role service_role';
  select count(*) into n from public.noshashi_update_recipients(null, 4);
  if n <> 4 then raise exception 'FAILED: page size'; end if;
  select count(*) into n from public.noshashi_update_recipients(
    (select r.id from public.noshashi_update_recipients(null, 4) r order by r.id desc limit 1), 4);
  if n <> 2 then raise exception 'FAILED: second page (got: %)', n; end if;
  execute 'reset role';

  raise notice 'UPDATE LIST SQL TEST PASSED';
end
$t$;
rollback;
