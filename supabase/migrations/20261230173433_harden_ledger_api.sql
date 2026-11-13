begin;
-- Give the API only a caller-rights entry point. The write primitive still
-- derives every row's owner from auth.uid() and takes a per-user lock.
create schema if not exists ledger_private;
revoke all on schema ledger_private from public,anon,authenticated;
grant usage on schema ledger_private to authenticated;
alter function public.post_batch(jsonb,bigint) set schema ledger_private;
revoke all on function ledger_private.post_batch(jsonb,bigint) from public, anon;
grant execute on function ledger_private.post_batch(jsonb,bigint) to authenticated;
create function public.post_batch(payload jsonb,expected bigint) returns bigint
language sql security invoker set search_path='' as $$
 select ledger_private.post_batch(payload,expected)
$$;
revoke all on function public.post_batch(jsonb,bigint) from public, anon;
grant execute on function public.post_batch(jsonb,bigint) to authenticated;
create index journals_by_batch on public.journals(user_id,batch);
create index allocations_by_storage on public.allocations(user_id,storage_id);
create index journals_by_reference on public.journals(user_id,lower(trim(body->>'ref'))) where trim(body->>'ref')<>'';
notify pgrst,'reload schema';
commit;
