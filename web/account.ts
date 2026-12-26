import { createClient } from "@supabase/supabase-js";
import { callbackAllowed } from "./callback.js";
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const status=(message:string)=>{el("status").textContent=message;};
const cfg=await fetch("/api/auth-config",{credentials:"omit",redirect:"error"}).then(r=>{if(!r.ok)throw Error("Authorization is unavailable.");return r.json();}) as {url:string;key:string;clientIds:string[];redirectUris:string[]};
const supabase=createClient(cfg.url,cfg.key,{auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:true}});
let accessToken:string|undefined;
let proof:{id:string;url:string;content:string}|undefined;
let consentId:string|undefined;
let previousRedirect:string|undefined;
async function api(path:string,body?:unknown){
 if(!accessToken)throw Error("Sign in first.");
 const r=await fetch(path,{method:body===undefined?"GET":"POST",credentials:"omit",redirect:"error",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await r.json();if(!r.ok)throw Error(value.error??"Request failed.");return value;
}
async function refresh(){
 const {domains}=await api("/api/domains");el("domains").replaceChildren();
 for(const domain of domains){
   const row=document.createElement("div");row.className="domain";
   const text=document.createElement("p");text.textContent=`${domain.hostname} · ${domain.status==="verified"&&domain.verified_until&&Date.parse(domain.verified_until)<=Date.now()?"expired":domain.status}${domain.verified_until?" · expires "+new Date(domain.verified_until).toLocaleString():""}`;
   const revoke=document.createElement("button");revoke.textContent="Revoke";revoke.disabled=domain.status==="revoked";
   revoke.onclick=()=>run(async()=>{await api("/api/domains/"+encodeURIComponent(domain.id)+"/revoke",{});await refresh();status("Domain authorization revoked.");});row.append(text,revoke);el("domains").append(row);
 }
 if(!domains.length)el("domains").textContent="No domain records yet.";
}
function run(fn:()=>Promise<void>){
 const buttons=Array.from(document.querySelectorAll("button"));const disabled=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);
 void fn().catch(e=>status(e instanceof Error?e.message:"Request failed.")).finally(()=>buttons.forEach((b,i)=>b.disabled=disabled[i]));
}
async function loadConsent(){
 const value=new URLSearchParams(location.search).get("authorization_id");if(!value)return;
 if(location.pathname!=="/oauth/consent"||!/^[a-zA-Z0-9_-]{16,200}$/.test(value))throw Error("Invalid authorization request.");
 const {data,error}=await supabase.auth.oauth.getAuthorizationDetails(value);if(error)throw error;
 if("redirect_url" in data){
   if(!callbackAllowed(data.redirect_url,cfg.redirectUris))throw Error("Unapproved OAuth callback.");
   previousRedirect=data.redirect_url;el("consent-details").textContent="This connection was previously approved. Continue to the registered ChatGPT callback.";
 }else{
   if(!cfg.clientIds.includes(data.client.id)||!cfg.redirectUris.includes(data.redirect_uri))throw Error("This OAuth client or callback has not been approved by the operator.");
   el("consent-details").textContent=`Client: ${data.client.name} (${data.client.id}). Requested scopes: ${data.scope}. Callback: ${data.redirect_uri}.`;
 }
 consentId=value;el("consent").hidden=false;
}
el<HTMLFormElement>("login-form").onsubmit=e=>{e.preventDefault();run(async()=>{
 const {data,error}=await supabase.auth.signInWithPassword({email:el<HTMLInputElement>("email").value,password:el<HTMLInputElement>("password").value});if(error)throw error;
 el<HTMLInputElement>("password").value="";accessToken=data.session.access_token;
 el("login").hidden=true;el("session").hidden=false;el("management").hidden=false;el("identity").textContent=data.user.email??"Signed in";
 await refresh();await loadConsent();status("Signed in. Manage domains below.");
});};
el("signup").onclick=()=>run(async()=>{
 const {error}=await supabase.auth.signUp({email:el<HTMLInputElement>("email").value,password:el<HTMLInputElement>("password").value});if(error)throw error;
 el<HTMLInputElement>("password").value="";await supabase.auth.signOut({scope:"local"});status("Check your email to confirm your account, then sign in here.");
});
supabase.auth.onAuthStateChange((_event,session)=>{accessToken=session?.access_token;});
el("signout").onclick=()=>run(async()=>{await supabase.auth.signOut();location.replace("/account");});
el<HTMLFormElement>("domain-form").onsubmit=e=>{e.preventDefault();run(async()=>{proof=await api("/api/domains/challenges",{hostname:el<HTMLInputElement>("hostname").value});el("proof-url").textContent=proof!.url;el("proof-content").textContent=proof!.content;el("proof").hidden=false;await refresh();status("Publish the proof file, then select Verify published file.");});};
el("download").onclick=()=>{if(!proof)return;const url=URL.createObjectURL(new Blob([proof.content+"\n"],{type:"text/plain"}));const a=document.createElement("a");a.href=url;a.download=proof.id+".txt";a.click();URL.revokeObjectURL(url);};
el("verify").onclick=()=>run(async()=>{if(!proof)throw Error("Create a challenge first.");await api("/api/domains/verify",{challengeId:proof.id});el("proof").hidden=true;proof=undefined;await refresh();status("Domain verified. You can audit it through the authenticated MCP connection.");});
el("refresh").onclick=()=>run(refresh);
for(const decision of ["approve","deny"] as const)el(decision).onclick=()=>run(async()=>{
 if(!consentId)throw Error("No authorization request.");
 if(previousRedirect&&decision==="approve"){location.assign(previousRedirect);return;}
 const {data,error}=await (decision==="approve"?supabase.auth.oauth.approveAuthorization(consentId,{skipBrowserRedirect:true}):supabase.auth.oauth.denyAuthorization(consentId,{skipBrowserRedirect:true}));
 if(error)throw error;if(!callbackAllowed(data.redirect_url,cfg.redirectUris))throw Error("Unapproved OAuth callback.");location.assign(data.redirect_url);
});
status("Sign in to manage domain authorization.");
