import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from "jose";
import { createAuthenticator, type AuthConfig, type Principal } from "../src/auth.js";
export const userA="11111111-1111-4111-8111-111111111111",userB="22222222-2222-4222-8222-222222222222",clientId="33333333-3333-4333-8333-333333333333";
export const config:AuthConfig={publicUrl:"https://copyproof.example",resource:"https://copyproof.example/mcp",supabaseUrl:"https://project.supabase.co",issuer:"https://project.supabase.co/auth/v1",publishableKey:"sb_publishable_test",serviceKey:"sb_secret_test",clientIds:[clientId],redirectUris:["https://chatgpt.com/connector/oauth/test-callback"]};
export function principal(userId=userA,kind:"web"|"mcp"="web"):Principal{return {userId,kind,token:"test",expiresAt:Date.now()+60_000};}
export async function authFixture(){
 const pair=await generateKeyPair("ES256");const jwk=await exportJWK(pair.publicKey);jwk.kid="test-key";
 const authenticate=createAuthenticator(config,createLocalJWKSet({keys:[jwk]}));
 const token=async(kind:"web"|"mcp"="mcp",overrides:Record<string,unknown>={})=>new SignJWT({sub:userA,session_id:"44444444-4444-4444-8444-444444444444",role:"authenticated",is_anonymous:false,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,iss:config.issuer,aud:kind==="mcp"?config.resource:"authenticated",...(kind==="mcp"?{client_id:clientId,copyproof_audit:true}:{}),...overrides}).setProtectedHeader({alg:"ES256",kid:"test-key"}).sign(pair.privateKey);
 return {authenticate,token};
}
