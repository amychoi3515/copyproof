import { z } from "zod";
import type { AuthConfig } from "./auth.js";
export function checkProviderMetadata(value:unknown,config:Pick<AuthConfig,"issuer">){
 const schema=z.object({issuer:z.literal(config.issuer),authorization_endpoint:z.literal(config.issuer+"/oauth/authorize"),token_endpoint:z.literal(config.issuer+"/oauth/token"),jwks_uri:z.literal(config.issuer+"/.well-known/jwks.json").optional(),code_challenge_methods_supported:z.array(z.string()).refine(v=>v.includes("S256")),grant_types_supported:z.array(z.string()).refine(v=>v.includes("authorization_code")&&v.includes("refresh_token")),response_types_supported:z.array(z.string()).refine(v=>v.includes("code")),token_endpoint_auth_methods_supported:z.array(z.string()).refine(v=>v.some(method=>["none","client_secret_basic","client_secret_post"].includes(method)))});
 return schema.parse(value);
}
