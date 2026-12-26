import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { authConfig,bearer } from "../src/auth.js";
import { callbackAllowed } from "../web/callback.js";
import { authFixture,config,userA } from "./auth-fixture.js";

test("OAuth validates signature, exact issuer/resource/client, expiry, role and direct-session boundary",async()=>{
 const {authenticate,token}=await authFixture();
 assert.equal((await authenticate(await token(),"mcp")).userId,userA);
 assert.equal((await authenticate(await token("web"),"web")).kind,"web");
 for(const invalid of [{aud:"authenticated"},{aud:"https://other.example/mcp"},{iss:"https://attacker.example/auth/v1"},{exp:1},{iat:Math.floor(Date.now()/1000)+100},{client_id:"unknown"},{copyproof_audit:false},{sub:"not-a-uuid"},{session_id:""},{role:"service_role"},{is_anonymous:true},{is_anonymous:undefined},{exp:undefined},{iat:undefined}])await assert.rejects(authenticate(await token("mcp",invalid),"mcp"),JSON.stringify(invalid));
 await assert.rejects(authenticate(await token("web"),"mcp"));
 await assert.rejects(authenticate(await token(),"web"));
 await assert.rejects(authenticate((await token()).slice(0,-8)+"forgedxx","mcp"));
 const hs=await new SignJWT({aud:config.resource}).setProtectedHeader({alg:"HS256"}).sign(new TextEncoder().encode("x".repeat(32)));
 await assert.rejects(authenticate(hs,"mcp"));
 await assert.rejects(authenticate("x".repeat(8193),"mcp"));
});
test("Authorization headers reject duplicates, alternate schemes and malformed tokens",()=>{
 assert.equal(bearer({},[]),undefined);
 assert.equal(bearer({authorization:"Bearer a.b.c"},["Authorization","Bearer a.b.c"]),"a.b.c");
 for(const header of ["Basic a.b.c","Bearer a.b.c, Bearer x.y.z","bearer a.b.c","Bearer token","Bearer a.b.c "])assert.throws(()=>bearer({authorization:header},["Authorization",header]));
 assert.throws(()=>bearer({authorization:"Bearer a.b.c"},["Authorization","Bearer a.b.c","authorization","Bearer d.e.f"]));
});
test("Incomplete or insecure auth configuration fails closed and never publishes privileged keys",()=>{
 assert.equal(authConfig({}),undefined);
 assert.throws(()=>authConfig({SUPABASE_URL:config.supabaseUrl}));
 const env={COPYPROOF_PUBLIC_URL:config.publicUrl,SUPABASE_URL:config.supabaseUrl,SUPABASE_PUBLISHABLE_KEY:config.publishableKey,SUPABASE_SERVICE_ROLE_KEY:config.serviceKey,COPYPROOF_OAUTH_CLIENT_IDS:config.clientIds.join(","),COPYPROOF_OAUTH_REDIRECT_URIS:config.redirectUris.join(",")};
 assert.equal(authConfig(env)?.resource,config.resource);
 for(const change of [{COPYPROOF_PUBLIC_URL:"http://copyproof.example"},{COPYPROOF_PUBLIC_URL:"https://copyproof.example/path"},{SUPABASE_URL:"https://user:pass@example.com"},{SUPABASE_PUBLISHABLE_KEY:"sb_secret_unsafe"},{COPYPROOF_OAUTH_CLIENT_IDS:""},{COPYPROOF_OAUTH_REDIRECT_URIS:"https://chatgpt.com/callback?next=evil"}])assert.throws(()=>authConfig({...env,...change}));
});
test("Consent callbacks require the exact registered HTTPS path, with only provider query parameters",()=>{
 const approved=config.redirectUris;
 assert.ok(callbackAllowed(approved[0]+"?code=one&state=two&iss="+encodeURIComponent(config.issuer),approved));
 for(const value of ["javascript:alert(1)",approved[0]+"/other",approved[0]+"#token","https://chatgpt.com.attacker.example/connector/oauth/test-callback","https://u:p@chatgpt.com/connector/oauth/test-callback","https://attacker.example/?next="+approved[0]])assert.equal(callbackAllowed(value,approved),false);
});

test("Provider discovery gate requires current MCP PKCE and exact trusted endpoints",async()=>{
 const {checkProviderMetadata}=await import("../src/oauth-metadata.js");
 const metadata={issuer:config.issuer,authorization_endpoint:config.issuer+"/oauth/authorize",token_endpoint:config.issuer+"/oauth/token",jwks_uri:config.issuer+"/.well-known/jwks.json",code_challenge_methods_supported:["S256"],grant_types_supported:["authorization_code","refresh_token"],response_types_supported:["code"],token_endpoint_auth_methods_supported:["client_secret_basic"]};
 checkProviderMetadata(metadata,config);
 for(const change of [{issuer:"https://evil.example"},{token_endpoint:"https://evil.example/token"},{authorization_endpoint:"http://localhost/authorize"},{code_challenge_methods_supported:["plain"]},{code_challenge_methods_supported:undefined},{grant_types_supported:["client_credentials"]},{response_types_supported:["token"]},{token_endpoint_auth_methods_supported:["unsupported"]}])assert.throws(()=>checkProviderMetadata({...metadata,...change},config));
});

test("Plugin package declares mixed public-demo/OAuth auth with no embedded credentials",async()=>{
 const {readFile}=await import("node:fs/promises");const template=JSON.parse(await readFile("plugin/mcp.json.example","utf8"));
 const server=template.mcpServers.copyproof,auth=server.extensions["com.openai"].auth;
 assert.equal(auth.type,"mixed");assert.equal(auth.client.mode,"provided");assert.equal(auth.client.clientSecret,undefined);assert.equal(server.headers,undefined);
 assert.match(auth.authorizationUrl,/^https:\/\/[^/]+\/auth\/v1\/oauth\/authorize$/);assert.match(auth.tokenUrl,/^https:\/\/[^/]+\/auth\/v1\/oauth\/token$/);
});
