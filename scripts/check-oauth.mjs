// Read-only provider checks. Never prints credentials, tokens, subject IDs or redirects with codes.
import { authConfig, createAuthenticator } from '../dist/src/auth.js';
import { checkProviderMetadata } from '../dist/src/oauth-metadata.js';
try {
 const config=authConfig();if(!config)throw Error('Complete the authorization environment first.');
 const discovery=config.supabaseUrl+'/.well-known/oauth-authorization-server/auth/v1';
 const response=await fetch(discovery,{redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('Authorization-server discovery is unavailable.');
 const chunks=[];let bytes=0;
 for await(const chunk of response.body??[]){bytes+=chunk.byteLength;if(bytes>32_768)throw Error('Oversized discovery document.');chunks.push(chunk);}
 const text=Buffer.concat(chunks).toString('utf8');
 checkProviderMetadata(JSON.parse(text),config);
 console.log('PASS: exact issuer, HTTPS endpoints, S256, authorization_code, refresh_token and supported predefined-client authentication.');
 if(process.env.COPYPROOF_TEST_ACCESS_TOKEN){
   await createAuthenticator(config)(process.env.COPYPROOF_TEST_ACCESS_TOKEN,'mcp');
   console.log('PASS: supplied MCP access token signature, issuer, resource audience, client, role and expiry.');
 }else console.log('NOT TESTED: actual authorization-code/resource/consent/callback/refresh flow and issued access-token claims.');
 console.log('Discovery checks alone do not certify end-to-end OAuth compatibility. Follow DOMAIN_AUTH_SETUP.md before enabling live audits.');
}catch{
 console.error('FAIL: OAuth provider contract or access-token validation. Check configuration and DOMAIN_AUTH_SETUP.md; no credentials were logged.');
 process.exitCode=1;
}
