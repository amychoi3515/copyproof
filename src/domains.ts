import { createHash, randomBytes, randomUUID } from "node:crypto";
import { domainToASCII } from "node:url";
import { z } from "zod";
import type { AuthConfig, Principal } from "./auth.js";
import { Egress, type EgressOptions } from "./egress.js";
import { validateTarget } from "./targets.js";
import { createFetcher } from "./fetcher.js";
import type { FetchPage } from "./schema.js";

export type Domain={id:string;hostname:string;status:"pending"|"verified"|"revoked";verified_until:string|null};
export interface DomainStore {
 list(user:Principal):Promise<Domain[]>;
 hosts(user:Principal):Promise<string[]>;
 create(user:Principal,host:string,id:string,hash:string):Promise<{id:string;domainId:string;hostname:string;expiresAt:string}>;
 reserve(user:Principal,id:string):Promise<{hostname:string;attemptId:string}>;
 complete(user:Principal,id:string,attempt:string,hash:string):Promise<boolean>;
 revoke(user:Principal,id:string):Promise<boolean>;
}
export class SupabaseDomainStore implements DomainStore {
 constructor(private config:AuthConfig,private transport:typeof fetch=fetch){}
 private async request(path:string,token:string,body?:unknown):Promise<unknown>{
   const r=await this.transport(this.config.supabaseUrl+"/rest/v1/"+path,{method:body===undefined?"GET":"POST",redirect:"error",signal:AbortSignal.timeout(3000),headers:{apikey:token===this.config.serviceKey?this.config.serviceKey:this.config.publishableKey,...(token.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+token}),"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
   if(!r.ok)throw Error("Domain authorization service unavailable or request denied.");
   // REST response size is bounded as well as its database row count.
   const reader=r.body?.getReader();if(!reader)throw Error("Invalid authorization response.");
   const chunks:Uint8Array[]=[];let n=0;
   for(;;){const part=await reader.read();if(part.done)break;n+=part.value.length;if(n>32_768){await reader.cancel();throw Error("Authorization response exceeded limits.");}chunks.push(part.value);}
   return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }
 private rpc(name:string,args:unknown){return this.request("rpc/copyproof_"+name,this.config.serviceKey,args);}
 async list(u:Principal){
   if(u.kind!=="web")throw Error("Direct user session required.");
   return z.array(z.object({id:z.string().uuid(),hostname:z.string(),status:z.enum(["pending","verified","revoked"]),verified_until:z.string().nullable()})).max(10).parse(await this.request("copyproof_domains?select=id,hostname,status,verified_until&user_id=eq."+u.userId+"&order=created_at&limit=10",u.token));
 }
 async hosts(u:Principal){
   if(u.expiresAt<=Date.now())throw Error("Session expired.");
   // Do not pass a resource-bound MCP token through to the Supabase data API.
   // This service-only RPC explicitly restricts every query to the JWT-verified subject.
   return z.array(z.string()).max(10).parse(await this.rpc("authorized_hosts",{p_user:u.userId}));
 }
 async create(u:Principal,host:string,id:string,hash:string){return z.object({id:z.string().uuid(),domainId:z.string().uuid(),hostname:z.string(),expiresAt:z.string()}).parse(await this.rpc("create_challenge",{p_user:u.userId,p_host:host,p_id:id,p_hash:hash}));}
 async reserve(u:Principal,id:string){return z.object({hostname:z.string(),attemptId:z.string().uuid()}).parse(await this.rpc("reserve_attempt",{p_user:u.userId,p_id:id}));}
 async complete(u:Principal,id:string,attempt:string,hash:string){return z.boolean().parse(await this.rpc("complete_attempt",{p_user:u.userId,p_id:id,p_attempt:attempt,p_hash:hash}));}
 async revoke(u:Principal,id:string){if(u.kind!=="web")throw Error("Direct user session required.");return z.boolean().parse(await this.request("rpc/copyproof_revoke_domain",u.token,{p_id:id}));}
}
export function canonicalHost(raw:string){
 if(!raw||raw!==raw.trim()||/[\s/:@?#%\\*\[\]]/.test(raw)||raw.endsWith("."))throw Error("Enter an exact domain hostname, without a URL, port, wildcard or trailing dot.");
 const host=domainToASCII(raw.toLowerCase());
 if(host.length>253||!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host))throw Error("Invalid domain hostname.");
 validateTarget("https://"+host+"/",[host]);return host;
}
export const proofPath=(id:string)=>"/.well-known/copyproof-verification/"+z.string().uuid().parse(id)+".txt";
export const proofHash=(body:string)=>createHash("sha256").update(body).digest("hex");
export type EgressFactory=(hosts:readonly string[],options:EgressOptions)=>Egress;
const makeEgress:EgressFactory=(hosts,options)=>new Egress(hosts,false,undefined,undefined,undefined,options);
export class DomainAuthorization {
 constructor(readonly store:DomainStore,private ceiling:readonly string[]=[],private egress:EgressFactory=makeEgress){}
 private permitted(host:string){if(this.ceiling.length&&!this.ceiling.includes(host))throw Error("Domain is outside the operator's allowlist.");}
 async challenge(u:Principal,raw:string){
   if(u.kind!=="web")throw Error("Direct user session required.");
   const hostname=canonicalHost(raw);this.permitted(hostname);
   const id=randomUUID(),content=`copyproof-v1:${id}:${hostname}:${randomBytes(32).toString("base64url")}`;
   const record=await this.store.create(u,hostname,id,proofHash(content));
   return {...record,path:proofPath(id),url:"https://"+hostname+proofPath(id),content};
 }
 async verify(u:Principal,id:string){
   if(u.kind!=="web")throw Error("Direct user session required.");
   z.string().uuid().parse(id);
   const {hostname,attemptId}=await this.store.reserve(u,id);
   if(canonicalHost(hostname)!==hostname)throw Error("Invalid challenge hostname.");
   this.permitted(hostname);
   const egress=this.egress([hostname],{responseBytes:4096,accept:"text/plain",rejectRedirects:true});
   let hash="";
   try{
     const r=await egress.get("https://"+hostname+proofPath(id));
     if(r.status!==200||!/^text\/plain(?:;|$)/i.test(r.headers["content-type"]??""))throw Error("Proof must be an HTTPS 200 text/plain file. Redirects are not accepted.");
     const body=new TextDecoder("utf-8",{fatal:true}).decode(r.body).replace(/\r?\n$/,"");
     hash=proofHash(body);
   }catch{
     await this.store.complete(u,id,attemptId,"");
     throw Error("Unable to verify the public HTTPS proof file within network and response limits.");
   }finally{egress.close();}
   if(!await this.store.complete(u,id,attemptId,hash))throw Error("Proof did not match, expired, was replaced or was revoked.");
 }
 async fetcher(u:Principal):Promise<{fetchPage:FetchPage;assertCurrent:()=>Promise<void>}>{
   const hosts=(await this.store.hosts(u)).map(canonicalHost).filter(h=>!this.ceiling.length||this.ceiling.includes(h));
   const used=new Set<string>();
   const guard=async(url:URL)=>{
     if(u.expiresAt<=Date.now()||!hosts.includes(url.hostname))throw Error("Domain authorization expired or belongs to another user.");
     const current=await this.store.hosts(u);
     if(u.expiresAt<=Date.now()||!current.includes(url.hostname))throw Error("Domain authorization expired, was revoked or belongs to another user.");
     used.add(url.hostname);
   };
   const fetchPage=createFetcher(hosts,()=>this.egress(hosts,{guard}));
   return {fetchPage,assertCurrent:async()=>{
     if(u.expiresAt<=Date.now())throw Error("Session expired during audit; no evidence returned.");
     const current=await this.store.hosts(u);
     if(u.expiresAt<=Date.now()||[...used].some(h=>!current.includes(h)))throw Error("Domain authorization changed during audit; no evidence returned.");
   }};
 }
}
