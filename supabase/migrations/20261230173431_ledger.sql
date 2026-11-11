begin;
create table public.ledger_batches(
 user_id uuid references auth.users(id) on delete cascade not null,
 revision bigint not null check(revision>0), id uuid not null, body jsonb not null,
 committed_at timestamptz not null default now(), primary key(user_id,revision), unique(user_id,id)
);
create table public.ledger_accounts(
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, side text not null check(side in ('owner','storage')),
 name text not null check(length(trim(name))>0), version integer not null, archived boolean not null,
 details jsonb not null, primary key(user_id,id)
);
create unique index ledger_nickname on public.ledger_accounts(user_id,side,lower(trim(name)));
create table public.journals(
 user_id uuid not null, id uuid not null, batch uuid not null,
 kind text not null check(kind in ('opening','deposit','withdrawal','owners','banks','fee','adjustment','reversal')),
 occurred_at timestamptz not null, undo uuid, body jsonb not null,
 primary key(user_id,id),unique(user_id,undo),
 foreign key(user_id,batch) references public.ledger_batches(user_id,id) on delete cascade,
 foreign key(user_id,undo) references public.journals(user_id,id)
);
create index journals_by_time on public.journals(user_id,occurred_at desc);
create table public.postings(
 user_id uuid not null, journal uuid not null, position integer not null,
 account uuid, side text not null check(side in ('owner','storage','clearing')),
 delta numeric not null check(delta=trunc(delta) and delta<>0),
 debit numeric generated always as (case when side='owner' then -delta else delta end) stored,
 fee boolean not null,
 primary key(user_id,journal,position),
 check ((account is null)=(side='clearing')),
 foreign key(user_id,journal) references public.journals(user_id,id) on delete cascade,
 foreign key(user_id,account) references public.ledger_accounts(user_id,id)
);
create index postings_by_account on public.postings(user_id,account);
create table public.allocations(
 user_id uuid not null, owner_id uuid not null, storage_id uuid not null, amount numeric not null check(amount>=0 and amount=trunc(amount)),
 primary key(user_id,owner_id,storage_id),
 foreign key(user_id,owner_id) references public.ledger_accounts(user_id,id) on delete cascade,
 foreign key(user_id,storage_id) references public.ledger_accounts(user_id,id) on delete cascade
);
create table public.verifications(
 user_id uuid not null, storage_id uuid not null, checked_at timestamptz not null,
 actual numeric not null check(actual=trunc(actual)), expected numeric not null check(expected=trunc(expected)),
 foreign key(user_id,storage_id) references public.ledger_accounts(user_id,id) on delete cascade
);
create index verification_time on public.verifications(user_id,storage_id,checked_at desc);
do $$
declare t text;
begin
 foreach t in array array['ledger_batches','ledger_accounts','journals','postings','allocations','verifications'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy read_own on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
 end loop;
end $$;
create function public.post_batch(payload jsonb,expected bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); bid uuid:=(payload->>'id')::uuid;
 rev bigint; prev jsonb; x jsonb; l jsonb; k text; jid uuid; aid uuid; sid uuid; undo_id uuid;
 s text; pos integer; n numeric; f boolean; v integer; cnt int; oc int; sc int; fc int;
begin
 if u is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select revision,body into rev,prev from public.ledger_batches where user_id=u and id=bid;
 if found then
  if prev<>payload then raise exception 'Idempotency conflict'; end if;
  return rev;
 end if;
 select coalesce(max(revision),0)+1 into rev from public.ledger_batches where user_id=u;
 if expected is distinct from rev-1 then raise exception 'Stale revision. Retry sync.'; end if;
 if coalesce(jsonb_array_length(payload->'changes'),0)=0 then raise exception 'Empty batch'; end if;
 insert into public.ledger_batches(user_id,revision,id,body) values(u,rev,bid,payload);
 for x in select value from jsonb_array_elements(payload->'changes') loop
  case x->>'type'
  when 'account' then
   aid:=(x->>'id')::uuid;
   select version into v from public.ledger_accounts where user_id=u and id=aid;
   if coalesce(v,0)+1 is distinct from (x->>'version')::integer then raise exception 'Stale account'; end if;
   insert into public.ledger_accounts as a values(u,aid,x->>'side',x->>'name',(x->>'version')::int,(x->>'archived')::boolean,x)
   on conflict(user_id,id) do update set name=excluded.name,archived=excluded.archived,details=excluded.details,version=excluded.version where a.side=excluded.side;
   if not found then raise exception 'Cannot change ledger'; end if;
  when 'entry' then
   jid:=(x->>'id')::uuid; k:=x->>'kind'; undo_id:=(x->>'undo')::uuid;
   if (k='reversal')<>(undo_id is not null) then raise exception 'Invalid reversal'; end if;
   if k in ('reversal','adjustment') and coalesce(trim(x->>'note'),'')='' then raise exception 'Reason required'; end if;
   if coalesce(trim(x->>'ref'),'')<>'' and exists(
    select 1 from public.journals j where j.user_id=u and lower(trim(j.body->>'ref'))=lower(trim(x->>'ref'))
    and not exists(select 1 from public.journals r where r.user_id=u and r.undo=j.id)
   ) then raise exception 'Duplicate reference'; end if;
   insert into public.journals values(u,jid,bid,k,(x->>'at')::timestamptz,undo_id,x);
   pos:=0;
   for l in select value from jsonb_array_elements(x->'legs') loop
    pos:=pos+1;
    if l->>'id'='clearing' then aid:=null; s:='clearing';
    else
     aid:=(l->>'id')::uuid;
     select side into strict s from public.ledger_accounts where user_id=u and id=aid and (not archived or k='reversal');
    end if;
    if (l->>'delta') !~ '^-?[1-9][0-9]*$' then raise exception 'Invalid cents'; end if;
    n:=(l->>'delta')::numeric; f:=coalesce((l->>'fee')::boolean,false);
    insert into public.postings(user_id,journal,position,account,side,delta,fee) values(u,jid,pos,aid,s,n,f);
   end loop;
   if exists(select 1 from public.postings where user_id=u and journal=jid group by fee having sum(debit)<>0) then raise exception 'Unbalanced journal'; end if;
   if k='reversal' then
    if not exists(select 1 from public.journals where user_id=u and id=undo_id and kind<>'reversal' and jsonb_array_length(body->'legs')=pos)
     or exists(select 1 from public.postings p left join public.postings q on q.user_id=u and q.journal=undo_id and p.position=q.position
      where p.user_id=u and p.journal=jid and (p.account is distinct from q.account or p.delta<>-q.delta or p.fee<>q.fee))
     then raise exception 'Incorrect reversal'; end if;
   else
    select count(*) filter(where not fee),count(*) filter(where side='owner' and not fee),count(*) filter(where side='storage' and not fee),count(*) filter(where fee)
     into cnt,oc,sc,fc from public.postings where user_id=u and journal=jid;
    if cnt<2 or fc not in (0,2)
     or exists(select 1 from public.postings where user_id=u and journal=jid and fee and (delta>0 or side='clearing'))
     or exists(select 1 from public.postings where user_id=u and journal=jid and not fee group by account having count(*)>1)
     or (k='owners' and (oc<>2 or cnt<>2))
     or (k='banks' and (sc<>2 or cnt<>2))
     or (k='opening' and (cnt<>2 or oc+sc<>1 or fc<>0 or (x->'legs'->1->>'id')<>'clearing'))
     or (k in ('deposit','withdrawal','fee','adjustment') and (oc<>1 or sc+oc<>cnt or exists(
       select 1 from public.postings where user_id=u and journal=jid and not fee and
        sign(delta)<>case when k='deposit' then 1 when k='adjustment' then sign((x->'legs'->0->>'delta')::numeric) else -1 end)))
    then raise exception 'Invalid journal shape'; end if;
    if k='opening' and exists(select 1 from public.journals j where j.user_id=u and j.id<>jid and j.kind='opening' and j.body->'legs'->0->>'id'=x->'legs'->0->>'id' and not exists(select 1 from public.journals r where r.user_id=u and r.undo=j.id)) then raise exception 'Duplicate opening'; end if;
   end if;
  when 'allocation','check','statement' then
   sid:=(x->>'storage')::uuid;
   if not exists(select 1 from public.ledger_accounts where user_id=u and id=sid and side='storage') then raise exception 'Storage required'; end if;
   if x->>'type'='allocation' then
    aid:=(x->>'owner')::uuid;
    if not exists(select 1 from public.ledger_accounts where user_id=u and id=aid and side='owner') then raise exception 'Owner required'; end if;
    select amount into n from public.allocations where user_id=u and owner_id=aid and storage_id=sid;
    if coalesce(n,0) is distinct from (x->>'before')::numeric then raise exception 'Stale allocation'; end if;
    insert into public.allocations values(u,aid,sid,(x->>'value')::numeric)
     on conflict(user_id,owner_id,storage_id) do update set amount=excluded.amount;
   elsif x->>'type'='check' then
    insert into public.verifications values(u,sid,(x->>'at')::timestamptz,(x->>'value')::numeric,(x->>'expected')::numeric);
   end if;
  when 'contact','method' then
   if coalesce(trim(x->>'name'),'')='' then raise exception 'Name required'; end if;
  else raise exception 'Unknown event';
  end case;
 end loop;
 if exists(select 1 from public.ledger_accounts a where a.user_id=u and
   (select sum(amount) from public.allocations where user_id=u and (owner_id=a.id or storage_id=a.id) and amount>0)>
   coalesce((select sum(delta) from public.postings where user_id=u and account=a.id),0))
 then raise exception 'Insufficient unallocated balance'; end if;
 return rev;
end $$;
revoke all on function public.post_batch(jsonb,bigint) from public,anon;
grant execute on function public.post_batch(jsonb,bigint) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('receipts','receipts',false,8388608,array['image/jpeg']);
create policy receipt_insert on storage.objects for insert to authenticated with check(bucket_id='receipts' and split_part(name,'/',1)=(select auth.uid())::text);
create policy receipt_read on storage.objects for select to authenticated using(bucket_id='receipts' and split_part(name,'/',1)=(select auth.uid())::text);
commit;
