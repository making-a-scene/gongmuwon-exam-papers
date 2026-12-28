begin;
create table public.study_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0,
 last_request uuid,
 settings jsonb,
 updated_at timestamptz not null default now()
);
create table public.study_sessions (
 user_id uuid not null references public.study_profiles on delete cascade,
 session_id uuid not null,
 started_at timestamptz not null,
 finished_at timestamptz,
 header jsonb not null,
 primary key(user_id,session_id)
);
create table public.study_items (
 user_id uuid not null, session_id uuid not null, position int not null check(position>=0),
 question_id text not null, draft jsonb not null,
 primary key(user_id,session_id,position),
 unique(user_id,session_id,question_id),
 foreign key(user_id,session_id) references public.study_sessions on delete cascade
);
create table public.study_attempts (
 user_id uuid not null,session_id uuid not null,question_id text not null,
 submitted_at timestamptz not null, correct boolean not null, response jsonb not null,
 primary key(user_id,session_id,question_id),
 foreign key(user_id,session_id,question_id) references public.study_items(user_id,session_id,question_id) on delete cascade
);
create table public.study_notes (
 user_id uuid not null references public.study_profiles on delete cascade,question_id text not null,
 annotation jsonb not null, favorite boolean not null, manual_review boolean not null,
 primary key(user_id,question_id)
);
create table public.study_presets (
 user_id uuid not null references public.study_profiles on delete cascade,name text not null,
 conditions jsonb not null,primary key(user_id,name)
);
create index study_attempts_question_date on public.study_attempts(user_id,question_id,submitted_at desc);
create index study_attempts_date on public.study_attempts(user_id,submitted_at desc);
create index study_sessions_recent on public.study_sessions(user_id,started_at desc);
create index study_notes_favorites on public.study_notes(user_id) where favorite;
do $$
declare t text;
begin
 foreach t in array array['study_profiles','study_sessions','study_items','study_attempts','study_notes','study_presets'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy own_rows on public.%I for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()))',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert on public.%I to authenticated',t);
  if t <> 'study_attempts' then execute format('grant update on public.%I to authenticated',t); end if;
 end loop;
end $$;

-- One account revision serializes a complete local transaction. A stale client
-- retains a recoverable local copy. Completed attempts have insert-only grants.
create function public.study_sync(expected bigint, payload jsonb default null, profile_id uuid default auth.uid(),request_id uuid default null,compact boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 uid uuid:=auth.uid(); profile public.study_profiles%rowtype; sess jsonb; entry record;
 sid uuid; item jsonb; result jsonb;
begin
 if uid is null or profile_id is distinct from uid then raise exception 'login_required'; end if;
 insert into public.study_profiles(user_id) values(uid) on conflict do nothing;
 select * into profile from public.study_profiles where user_id=uid for update;
 if payload is not null and request_id is not null and profile.last_request=request_id and profile.revision=expected+1 then
  return jsonb_build_object('revision',profile.revision,'payload',null);
 end if;
 if payload is not null then
  if expected is distinct from profile.revision then raise exception 'revision_conflict'; end if;
  if (payload->>'version')::int is distinct from 1 then raise exception 'unsupported_version'; end if;
  for sess in select value from jsonb_array_elements(payload->'sessions') loop
   sid:=(sess->>'id')::uuid;
   if exists(select 1 from public.study_sessions where user_id=uid and session_id=sid and finished_at is not null) then continue; end if;
   insert into public.study_sessions values(uid,sid,(sess->>'started')::timestamptz,nullif(sess->>'finished','')::timestamptz,sess-'items')
    on conflict(user_id,session_id) do update set finished_at=excluded.finished_at,header=excluded.header
    where study_sessions.finished_at is null;
   for entry in select value,ordinality from jsonb_array_elements(sess->'items') with ordinality loop
    item:=entry.value;
    insert into public.study_items values(uid,sid,entry.ordinality-1,item->>'id',item)
     on conflict(user_id,session_id,position) do update set draft=excluded.draft where study_items.draft<>excluded.draft;
    if (item->>'graded')::boolean then
     insert into public.study_attempts values(uid,sid,item->>'id',(item->>'at')::timestamptz,(item->>'correct')::boolean,item) on conflict do nothing;
    end if;
   end loop;
  end loop;
  for entry in select * from jsonb_each(payload->'notes') loop
   insert into public.study_notes values(uid,entry.key,entry.value-'star'-'manual',(entry.value->>'star')::boolean,(entry.value->>'manual')::boolean)
    on conflict(user_id,question_id) do update set annotation=excluded.annotation,favorite=excluded.favorite,manual_review=excluded.manual_review;
  end loop;
  for entry in select * from jsonb_each(payload->'presets') loop
   insert into public.study_presets values(uid,entry.key,entry.value) on conflict(user_id,name) do update set conditions=excluded.conditions;
  end loop;
  update public.study_profiles set settings=payload->'settings',last_request=request_id,revision=revision+1,updated_at=now() where user_id=uid returning * into profile;
 end if;
 if profile.settings is not null and (payload is null or not compact) then
  select jsonb_build_object('version',1,'settings',profile.settings,
   'sessions',coalesce((select jsonb_agg(s.header||jsonb_build_object('items',
     (select jsonb_agg(coalesce(a.response,i.draft) order by i.position) from public.study_items i
       left join public.study_attempts a using(user_id,session_id,question_id) where i.user_id=uid and i.session_id=s.session_id)
    ) order by s.started_at desc) from public.study_sessions s where s.user_id=uid),'[]'::jsonb),
   'notes',coalesce((select jsonb_object_agg(n.question_id,n.annotation||jsonb_build_object('star',n.favorite,'manual',n.manual_review)) from public.study_notes n where n.user_id=uid),'{}'::jsonb),
   'presets',coalesce((select jsonb_object_agg(p.name,p.conditions) from public.study_presets p where p.user_id=uid),'{}'::jsonb)) into result;
 end if;
 return jsonb_build_object('revision',profile.revision,'payload',result);
end $$;
revoke all on function public.study_sync(bigint,jsonb,uuid,uuid,boolean) from public,anon;
grant execute on function public.study_sync(bigint,jsonb,uuid,uuid,boolean) to authenticated;
commit;
