import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

export type AuthConfig={publicUrl:string;resource:string;supabaseUrl:string;issuer:string;publishableKey:string;serviceKey:string;clientIds:string[];redirectUris:string[]};
export type Principal={userId:string;token:string;kind:"web"|"mcp";expiresAt:number;clientId?:string};
const uuid=z.string().uuid();
export function authConfig(env:NodeJS.ProcessEnv=process.env):AuthConfig|undefined {
  const values=[env.COPYPROOF_PUBLIC_URL,env.SUPABASE_URL,env.SUPABASE_PUBLISHABLE_KEY,env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY,env.COPYPROOF_OAUTH_CLIENT_IDS,env.COPYPROOF_OAUTH_REDIRECT_URIS];
  if(values.every(x=>!x))return;
  if(values.some(x=>!x))throw Error("Incomplete Supabase authorization configuration.");
  const origin=(raw:string)=>{const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash||u.pathname!=="/")throw Error("Auth URLs must be canonical HTTPS origins.");return u.origin;};
  const publicUrl=origin(values[0]!),supabaseUrl=origin(values[1]!);
  const publishableKey=values[2]!,serviceKey=values[3]!;
  if(!publishableKey.startsWith("sb_publishable_")){
    try{if(JSON.parse(Buffer.from(publishableKey.split(".")[1],"base64url").toString()).role!=="anon")throw Error();}
    catch{throw Error("Use a Supabase publishable key or legacy anon key, never a privileged key.");}
  }
  if(!serviceKey.startsWith("sb_secret_")){
    try{if(JSON.parse(Buffer.from(serviceKey.split(".")[1],"base64url").toString()).role!=="service_role")throw Error();}
    catch{throw Error("Use a server-only Supabase secret key or legacy service_role key.");}
  }
  if(publishableKey===serviceKey)throw Error("Separate server-only service credentials are required.");
  const clientIds=values[4]!.split(",").map(s=>s.trim());
  if(!clientIds.length||clientIds.some(s=>!uuid.safeParse(s).success))throw Error("Register dedicated Supabase OAuth client UUIDs.");
  const redirectUris=values[5]!.split(",").map(s=>s.trim());
  for(const raw of redirectUris){const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.hash||u.search||u.port)throw Error("Use exact HTTPS OAuth callback URLs without query or fragment.");}
  return {publicUrl,resource:publicUrl+"/mcp",supabaseUrl,issuer:supabaseUrl+"/auth/v1",publishableKey,serviceKey,clientIds,redirectUris};
}
export function createAuthenticator(config:AuthConfig,key:JWTVerifyGetKey=createRemoteJWKSet(new URL(config.issuer+"/.well-known/jwks.json"),{timeoutDuration:3000,cooldownDuration:30_000,cacheMaxAge:600_000})) {
  return async(token:string,kind:"web"|"mcp"):Promise<Principal>=>{
    if(token.length>8192)throw Error("Invalid access token.");
    const {payload}=await jwtVerify(token,key,{issuer:config.issuer,audience:kind==="mcp"?config.resource:"authenticated",algorithms:["ES256","RS256"],requiredClaims:["sub","exp","iat","session_id","role"],clockTolerance:0});
    if(!uuid.safeParse(payload.sub).success||!uuid.safeParse(payload.session_id).success||payload.role!=="authenticated"||payload.is_anonymous!==false||!Number.isSafeInteger(payload.iat)||payload.iat!>Math.floor(Date.now()/1000)+30)throw Error("Invalid user session.");
    if(kind==="mcp"){
      if(typeof payload.client_id!=="string"||!config.clientIds.includes(payload.client_id)||payload.copyproof_audit!==true)throw Error("Token was not issued to an approved Copyproof OAuth client.");
    }else if(payload.client_id!==undefined||payload.copyproof_audit===true)throw Error("Domain management requires a direct user session.");
    return {userId:payload.sub!,token,kind,expiresAt:payload.exp!*1000,clientId:typeof payload.client_id==="string"?payload.client_id:undefined};
  };
}
export function bearer(headers:{authorization?:string},rawHeaders:string[]):string|undefined {
  if(rawHeaders.filter((s,i)=>i%2===0&&s.toLowerCase()==="authorization").length>1)throw Error("Duplicate authorization header.");
  const header=headers.authorization;if(header===undefined)return;
  const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header);
  if(!match||match[1].length>8192)throw Error("Invalid bearer authorization.");
  return match[1];
}
export const authChallenge=(config:AuthConfig)=>`Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource"`;
