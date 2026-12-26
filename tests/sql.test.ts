import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { testDatabase } from "./sql-database.js";
import { userA,userB,clientId,config } from "./auth-fixture.js";
const id1="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",id2="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",hash="a".repeat(64);

test("PostgreSQL migration enforces tenant RLS, RPC grants, expiring one-use proof, races and revocation",{timeout:60_000},async(t)=>{
 const {db,backend}=await testDatabase();
 t.diagnostic("RLS database backend: "+backend);
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid $$;create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;grant usage on schema auth to authenticated;grant execute on all functions in schema auth to authenticated;insert into auth.users values ('${userA}'),('${userB}');`);
 await db.exec(await readFile("supabase/migrations/202612250001_domain_authorization.sql","utf8"));
 const call=async<T>(sql:string,params:unknown[]=[])=>{const r=await db.query<T>(sql,params);return r.rows[0];};
 const asUser=async(sql:string,user=userA,extra:Record<string,unknown>={})=>{
   await db.exec("begin;set local role authenticated");
   try{await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:user,is_anonymous:false,...extra})]);return await db.query<Record<string,unknown>>(sql);}
   finally{await db.exec("rollback");}
 };
 const create=async(id=id1,host="fixture.example",user=userA)=>call<{value:any}>("select public.copyproof_create_challenge($1,$2,$3,$4) value",[user,host,id,hash]);
 const reserve=async(id=id1,user=userA)=>(await call<{v:{attemptId:string}}>("select public.copyproof_reserve_attempt($1,$2) v",[user,id]))!.v.attemptId;
 const complete=async(attempt:string,id=id1,h=hash,user=userA)=>(await call<{v:boolean}>("select public.copyproof_complete_attempt($1,$2,$3,$4) v",[user,id,attempt,h]))!.v;
 await create();
 const domainId=(await call<{id:string}>("select id from public.copyproof_domains where user_id=$1",[userA]))!.id;
 assert.equal((await asUser("select hostname from public.copyproof_domains")).rows.length,1);
 assert.equal((await asUser("select hostname from public.copyproof_domains",userB)).rows.length,0);
 assert.equal((await asUser("select hostname from public.copyproof_domains",userA,{client_id:clientId})).rows.length,0);
 assert.equal((await asUser("select hostname from public.copyproof_domains",userA,{is_anonymous:true})).rows.length,0);
 for(const query of ["update public.copyproof_domains set status='verified'","insert into public.copyproof_domains(user_id,hostname) values('"+userA+"','forged.example')","delete from public.copyproof_domains","select active_challenge_id from public.copyproof_domains","select * from copyproof_private.challenges","select public.copyproof_create_challenge('"+userA+"','forged.example','"+id2+"','"+hash+"')","select public.copyproof_authorized_hosts('"+userB+"')","select public.copyproof_access_token_hook('{}')"])await assert.rejects(asUser(query),query);
 await assert.rejects(reserve(id1,userB));
 const attempt=await reserve();await assert.rejects(reserve());
 assert.equal(await complete(attempt,id1,"wrong"),false);
 assert.equal(await complete(attempt),false,"a failed attempt cannot be replayed");
 const good=await reserve();assert.equal(await complete(good),true);
 assert.equal(await complete(good),false);await assert.rejects(reserve());
 assert.deepEqual((await db.query<{copyproof_authorized_hosts:string}>("select public.copyproof_authorized_hosts($1)",[userA])).rows.map(r=>r.copyproof_authorized_hosts),["fixture.example"]);
 assert.equal((await asUser("select public.copyproof_revoke_domain('"+domainId+"') v",userB)).rows[0].v,false);
 await assert.rejects(asUser("select public.copyproof_revoke_domain('"+domainId+"')",userA,{client_id:clientId}));
 // Commit the owner revoke, then prove authorization is gone immediately.
 await db.exec("begin;set local role authenticated");await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:userA,is_anonymous:false})]);await db.query("select public.copyproof_revoke_domain($1)",[domainId]);await db.exec("commit");
 assert.equal((await db.query("select public.copyproof_authorized_hosts($1)",[userA])).rows.length,0);
 await create(id2);const inFlight=await reserve(id2);
 await db.exec("update public.copyproof_domains set status='revoked',revoked_at=now(),active_challenge_id=null");
 assert.equal(await complete(inFlight,id2),false,"revoke during HTTP fetch cannot resurrect authorization");
 await create("cccccccc-cccc-4ccc-8ccc-cccccccccccc");const old=await reserve("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
 await create("dddddddd-dddd-4ddd-8ddd-dddddddddddd");assert.equal(await complete(old,"cccccccc-cccc-4ccc-8ccc-cccccccccccc"),false,"rotation invalidates old in-flight proof");
 await db.exec("update copyproof_private.challenges set expires_at=now()-interval '1 second'");await assert.rejects(reserve("dddddddd-dddd-4ddd-8ddd-dddddddddddd"));
 await create("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");await db.exec("update copyproof_private.challenges set attempts=5 where id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'");await assert.rejects(reserve("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"));
 await create("ffffffff-ffff-4fff-8fff-ffffffffffff");const lease=await reserve("ffffffff-ffff-4fff-8fff-ffffffffffff");await db.exec("update copyproof_private.challenges set lease_until=now()-interval '1 second'");assert.equal(await complete(lease,"ffffffff-ffff-4fff-8fff-ffffffffffff"),false);
 await db.exec("update public.copyproof_domains set status='verified',verified_at=now()-interval '31 days',verified_until=now()-interval '1 day',revoked_at=null");assert.equal((await db.query("select public.copyproof_authorized_hosts($1)",[userA])).rows.length,0);
 // Grant surface: service can run only the dedicated RPCs, users cannot call them.
 assert.equal((await call<{v:boolean}>("select has_function_privilege('service_role','public.copyproof_authorized_hosts(uuid)','execute') v"))!.v,true);
 assert.equal((await call<{v:boolean}>("select has_function_privilege('anon','public.copyproof_reserve_attempt(uuid,uuid)','execute') v"))!.v,false);
 await db.query("insert into copyproof_private.oauth_clients values($1,$2,true)",[clientId,config.resource]);
 const claims={sub:userA,role:"authenticated",is_anonymous:false,aud:"authenticated",client_id:clientId,user_metadata:{copyproof_audit:true}};
 const hook=async(c:unknown)=>(await call<{v:{claims:Record<string,unknown>}}>("select public.copyproof_access_token_hook($1::jsonb) v",[JSON.stringify({claims:c})]))!.v.claims;
 const mapped=await hook(claims);assert.equal(mapped.aud,config.resource);assert.equal(mapped.copyproof_audit,true);assert.equal(mapped.sub,userA);
 assert.equal((await hook({...claims,client_id:"unregistered",copyproof_audit:true})).copyproof_audit,undefined);
 assert.equal((await hook({...claims,client_id:undefined,copyproof_audit:true})).copyproof_audit,undefined);
 assert.equal((await hook({...claims,is_anonymous:true})).copyproof_audit,undefined);
 // Persistent quotas remain enforced independently of the HTTP rate limiter.
 await db.exec("update copyproof_private.challenges set created_at=now()-interval '2 hours'");
 for(let i=0;i<10;i++)await create(`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,"fixture.example");
 await assert.rejects(create("99999999-9999-4999-8999-999999999999"));
 // Separate domain quota, with old challenge timestamps so the hourly quota cannot mask it.
 for(let i=0;i<10;i++)await create(`10000000-0000-4000-8000-${String(i).padStart(12,'0')}`,`site${i}.example`,userB);
 await db.exec("update copyproof_private.challenges set created_at=now()-interval '2 hours' where user_id='"+userB+"'");
 await assert.rejects(create("99999999-9999-4999-8999-999999999999","eleventh.example",userB));
 }finally{await db.close();}
});
