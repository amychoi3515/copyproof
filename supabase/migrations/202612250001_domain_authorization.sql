begin;
create schema if not exists copyproof_private;
revoke all on schema copyproof_private from public, anon, authenticated;

create table copyproof_private.oauth_clients (
 client_id uuid primary key,
 resource text not null check (resource ~ '^https://[^/?#]+/mcp$'),
 enabled boolean not null default true
);
create table public.copyproof_domains (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 hostname text not null check (length(hostname)<=253 and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
 status text not null default 'pending' check (status in ('pending','verified','revoked')),
 created_at timestamptz not null default now(),
 verified_at timestamptz, verified_until timestamptz, revoked_at timestamptz,
 active_challenge_id uuid,
 unique(user_id,hostname),
 check (status<>'verified' or (verified_at is not null and verified_until>verified_at))
);
create table copyproof_private.challenges (
 id uuid primary key,
 domain_id uuid not null references public.copyproof_domains(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '15 minutes',
 attempts integer not null default 0 check (attempts between 0 and 5),
 attempt_id uuid, lease_until timestamptz, consumed_at timestamptz
);
create index on copyproof_private.challenges(user_id,created_at);
alter table public.copyproof_domains enable row level security;
alter table public.copyproof_domains force row level security;
alter table copyproof_private.challenges enable row level security;
alter table copyproof_private.challenges force row level security;
alter table copyproof_private.oauth_clients enable row level security;
alter table copyproof_private.oauth_clients force row level security;
revoke all on public.copyproof_domains from public,anon,authenticated;
revoke all on all tables in schema copyproof_private from public,anon,authenticated;
grant select (id,user_id,hostname,status,created_at,verified_at,verified_until,revoked_at) on public.copyproof_domains to authenticated;
-- OAuth tokens are for the MCP resource, not database access. Direct sessions only.
create policy own_domains on public.copyproof_domains for select to authenticated using (
 user_id=(select auth.uid()) and (select auth.jwt()->>'client_id') is null and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false'
);

-- Internal RPCs are server-only. The API derives p_user from a verified JWT, never request JSON.
create function public.copyproof_create_challenge(p_user uuid,p_host text,p_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.copyproof_domains; expires timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if (select count(*) from copyproof_private.challenges where user_id=p_user and created_at>now()-interval '1 hour')>=10 then raise exception 'Challenge rate limit exceeded'; end if;
 if not exists(select 1 from public.copyproof_domains where user_id=p_user and hostname=p_host) and (select count(*) from public.copyproof_domains where user_id=p_user)>=10 then raise exception 'Domain limit exceeded'; end if;
 insert into public.copyproof_domains(user_id,hostname) values(p_user,p_host) on conflict(user_id,hostname) do nothing;
 select * into strict d from public.copyproof_domains where user_id=p_user and hostname=p_host for update;
 -- Re-proving deliberately suspends existing authorization until the new proof succeeds.
 update public.copyproof_domains set status='pending',verified_at=null,verified_until=null,revoked_at=null,active_challenge_id=p_id where id=d.id;
 insert into copyproof_private.challenges(id,domain_id,user_id,token_hash) values(p_id,d.id,p_user,p_hash) returning expires_at into expires;
 return jsonb_build_object('id',p_id,'domainId',d.id,'hostname',p_host,'expiresAt',expires);
end $$;

create function public.copyproof_reserve_attempt(p_user uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c copyproof_private.challenges; d public.copyproof_domains; aid uuid:=gen_random_uuid();
begin
 -- All proof/revoke operations lock domain before challenge, preventing deadlocks/resurrection.
 select d0.* into strict d from public.copyproof_domains d0 join copyproof_private.challenges c0 on c0.domain_id=d0.id where c0.id=p_id and c0.user_id=p_user and d0.user_id=p_user for update of d0;
 select * into strict c from copyproof_private.challenges where id=p_id and user_id=p_user for update;
 if d.active_challenge_id is distinct from p_id or d.status<>'pending' or c.expires_at<=now() or c.consumed_at is not null or c.attempts>=5 or c.lease_until>now() then raise exception 'Challenge unavailable'; end if;
 update copyproof_private.challenges set attempts=attempts+1,attempt_id=aid,lease_until=now()+interval '12 seconds' where id=p_id;
 return jsonb_build_object('hostname',d.hostname,'attemptId',aid);
end $$;

create function public.copyproof_complete_attempt(p_user uuid,p_id uuid,p_attempt uuid,p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare c copyproof_private.challenges; d public.copyproof_domains;
begin
 select d0.* into strict d from public.copyproof_domains d0 join copyproof_private.challenges c0 on c0.domain_id=d0.id where c0.id=p_id and c0.user_id=p_user and d0.user_id=p_user for update of d0;
 select * into strict c from copyproof_private.challenges where id=p_id and user_id=p_user for update;
 if d.active_challenge_id is distinct from p_id or d.status<>'pending' or c.expires_at<=now() or c.consumed_at is not null or c.attempt_id is null or c.lease_until is null or c.attempt_id is distinct from p_attempt or c.lease_until<=now() then return false; end if;
 update copyproof_private.challenges set attempt_id=null,lease_until=null where id=p_id;
 if c.token_hash is distinct from p_hash then return false; end if;
 update copyproof_private.challenges set consumed_at=now() where id=p_id;
 update public.copyproof_domains set status='verified',verified_at=now(),verified_until=now()+interval '30 days',active_challenge_id=null where id=d.id;
 return true;
end $$;

create function public.copyproof_authorized_hosts(p_user uuid)
returns setof text language sql stable security definer set search_path='' as $$
 select hostname from public.copyproof_domains where user_id=p_user and status='verified' and verified_until>now() and revoked_at is null;
$$;
create function public.copyproof_revoke_domain(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
 if auth.uid() is null or auth.jwt()->>'client_id' is not null or coalesce(auth.jwt()->>'is_anonymous','true')<>'false' then raise exception 'Direct user session required'; end if;
 update public.copyproof_domains set status='revoked',revoked_at=now(),verified_until=null,active_challenge_id=null where id=p_id and user_id=auth.uid() returning id into changed;
 return changed is not null;
end $$;

-- Dedicated OAuth client -> one fixed resource. Never trust editable user_metadata.
create function public.copyproof_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare claims jsonb:=event->'claims'; target text; cid text;
begin
 claims:=claims-'copyproof_audit';
 cid:=claims->>'client_id';
 if cid is not null then
   select resource into target from copyproof_private.oauth_clients where client_id::text=cid and enabled;
   if target is not null and claims->>'role'='authenticated' and claims->>'is_anonymous'='false' then
     claims:=jsonb_set(claims,'{aud}',to_jsonb(target));
     claims:=jsonb_set(claims,'{copyproof_audit}','true'::jsonb);
   end if;
 end if;
 return jsonb_build_object('claims',claims);
end $$;

revoke all on function public.copyproof_create_challenge(uuid,text,uuid,text),public.copyproof_reserve_attempt(uuid,uuid),public.copyproof_complete_attempt(uuid,uuid,uuid,text),public.copyproof_authorized_hosts(uuid),public.copyproof_revoke_domain(uuid),public.copyproof_access_token_hook(jsonb) from public,anon,authenticated;
grant execute on function public.copyproof_create_challenge(uuid,text,uuid,text),public.copyproof_reserve_attempt(uuid,uuid),public.copyproof_complete_attempt(uuid,uuid,uuid,text),public.copyproof_authorized_hosts(uuid) to service_role;
grant execute on function public.copyproof_revoke_domain(uuid) to authenticated;
revoke all on function public.copyproof_access_token_hook(jsonb) from service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.copyproof_access_token_hook(jsonb) to supabase_auth_admin;
comment on function public.copyproof_access_token_hook(jsonb) is 'Configure as Supabase Custom Access Token Hook after adding dedicated OAuth clients to copyproof_private.oauth_clients.';
commit;
