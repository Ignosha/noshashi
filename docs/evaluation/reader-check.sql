set role authenticated;
do $$
declare
  target uuid := '00000000-0000-0000-0000-000000000001';
  claims jsonb := '{"aal":"aal2","role":"compliance","visible":"yes","org":"00000000-0000-0000-0000-000000000002","sub":"00000000-0000-0000-0000-000000000004"}';
  patch jsonb;
  result jsonb;
begin
  if has_function_privilege('anon','public.pilot_review_case(uuid)','execute') or
     has_function_privilege('service_role','public.pilot_review_case(uuid)','execute') then raise exception 'unexpected grant'; end if;
  perform set_config('test.claims',claims::text,true);
  result := public.pilot_review_case(target);
  if result->>'id' is distinct from target::text or result ? 'internal_note' or public.pilot_review_case(null) is not null then raise exception 'projection'; end if;
  for patch in select value from jsonb_array_elements('[{"aal":"aal1"},{"aal":null},{"role":"viewer"},{"visible":"no"},{"org":null},{"sub":null},{"sub":"00000000-0000-0000-0000-000000000003"}]') loop
    perform set_config('test.claims',(claims || patch)::text,true);
    if public.pilot_review_case(target) is not null then raise exception 'unexpected access %',patch; end if;
  end loop;
end $$;
reset role;
