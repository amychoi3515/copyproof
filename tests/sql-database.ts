// Test harness only. The production server never imports database drivers or test URLs.
export type TestDatabase={exec:(sql:string)=>Promise<unknown>;query:<T=Record<string,unknown>>(sql:string,params?:unknown[])=>Promise<{rows:T[]}>;close:()=>Promise<void>};
export async function testDatabase():Promise<{db:TestDatabase;backend:string}>{
 const connectionString=process.env.COPYPROOF_TEST_DATABASE_URL;
 if(connectionString){
   if(process.env.COPYPROOF_TEST_DATABASE_DISPOSABLE!=="yes"||new URL(connectionString).pathname!=="/copyproof_test")throw Error("RLS tests require an explicitly disposable, empty copyproof_test database. Never use a Supabase project database.");
   const {Client}=await import("pg");
   const client=new Client({connectionString,connectionTimeoutMillis:5000,query_timeout:5000,statement_timeout:5000});
   await client.connect();
   return {backend:"PostgreSQL server",db:{exec:sql=>client.query(sql),query:async<T>(sql:string,params?:unknown[])=>({rows:(await client.query(sql,params)).rows as T[]}),close:()=>client.end()}};
 }
 // Local fallback, when no Docker/PostgreSQL service is available. Its WASM
 // compiler has higher RSS than the real database and is not used in Linux CI.
 const {PGlite}=await import("@electric-sql/pglite");
 return {backend:"PGlite local fallback",db:new PGlite({initialMemory:128*1024*1024,postgresqlconf:["shared_buffers=16MB","work_mem=1MB","maintenance_work_mem=16MB","max_connections=10"]})};
}
