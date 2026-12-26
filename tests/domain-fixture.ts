import { createServer,request,type RequestOptions,type IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Egress,type EgressOptions,type Resolver } from "../src/egress.js";
import type { Domain,DomainStore } from "../src/domains.js";
import type { Principal } from "../src/auth.js";
export class MemoryStore implements DomainStore {
 records=new Map<string,{id:string;userId:string;hostname:string;hash:string;attempt?:string;active:boolean;verified:boolean}>();
 onHosts?:()=>void;hostReads=0;
 async list(u:Principal):Promise<Domain[]>{return [...this.records.values()].filter(r=>r.userId===u.userId).map(r=>({id:r.id,hostname:r.hostname,status:r.verified?"verified":"pending",verified_until:null}));}
 async hosts(u:Principal){this.hostReads++;this.onHosts?.();return [...this.records.values()].filter(r=>r.userId===u.userId&&r.verified).map(r=>r.hostname);}
 async create(u:Principal,hostname:string,id:string,hash:string){for(const r of this.records.values())if(r.userId===u.userId&&r.hostname===hostname){r.active=false;r.verified=false;}this.records.set(id,{id,userId:u.userId,hostname,hash,active:true,verified:false});return {id,domainId:id,hostname,expiresAt:new Date(Date.now()+900_000).toISOString()};}
 private own(u:Principal,id:string){const r=this.records.get(id);if(!r||r.userId!==u.userId||!r.active)throw Error("Challenge unavailable.");return r;}
 async reserve(u:Principal,id:string){const r=this.own(u,id);if(r.attempt)throw Error("Attempt in progress.");r.attempt=randomUUID();return {hostname:r.hostname,attemptId:r.attempt};}
 async complete(u:Principal,id:string,attempt:string,hash:string){const r=this.records.get(id);if(!r||r.userId!==u.userId||!r.active||r.attempt!==attempt)return false;r.attempt=undefined;if(r.hash!==hash)return false;r.verified=true;r.active=false;return true;}
 async revoke(u:Principal,id:string){const r=this.records.get(id);if(!r||r.userId!==u.userId)return false;r.active=false;r.verified=false;return true;}
}
export async function proofFixture(){
 const calls:string[]=[],pins:string[]=[],files=new Map<string,{body:string|Buffer;status?:number;headers?:Record<string,string>}>();
 let onRequest:((url:URL)=>void)|undefined;
 const server=createServer((req,res)=>{const url=new URL(req.url!,"https://fixture.example");onRequest?.(url);const file=files.get(url.pathname);if(!file){res.writeHead(404).end();return;}res.writeHead(file.status??200,{"content-type":"text/plain",...file.headers}).end(file.body);});
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));const port=(server.address() as {port:number}).port;
 const transport=((url:URL,options:RequestOptions,callback:(r:IncomingMessage)=>void)=>{
   calls.push(url.href);assert.equal(options.agent,false);assert.equal(url.port,"");assert.equal(url.protocol,"https:");
   const headers=options.headers as Record<string,string>;assert.equal(headers.Authorization,undefined);assert.equal(headers.Cookie,undefined);
   options.lookup!(url.hostname,{},(_e,address)=>{pins.push(String(address));assert.equal(address,"93.184.215.14");});
   return request(new URL(url.pathname+url.search,`http://127.0.0.1:${port}`),{...options,lookup:undefined},callback);
 }) as typeof request;
 const resolve:Resolver=async()=>[{address:"93.184.215.14",family:4}];
 const factory=(hosts:readonly string[],opts:EgressOptions,resolver=resolve)=>new Egress(hosts,false,resolver,transport,transport,opts);
 return {calls,pins,files,factory,set onRequest(fn:typeof onRequest){onRequest=fn;},close:()=>new Promise<void>(r=>{server.closeAllConnections();server.close(()=>r());})};
}
