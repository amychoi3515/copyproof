# Self-service domain authorization — setup candidate

Branch: `codex/supabase-domain-authorization`, based on `release/v0.2.1-html-rc.1` (`2c98667`). No deployment or main merge is authorized. The experimental browser branch is unchanged. This branch retains inert, bounded HTML-only verification, the two MCP tools and the public fixture demo.

## Supabase configuration

Use a dedicated Supabase project or review all existing table/function grants before enabling third-party OAuth in a shared project. A Supabase server secret has privileged database access; this application uses it only for the four narrow `copyproof_*` internal RPCs. It must never reach a browser, MCP client, log or source control.

1. Apply [the migration](supabase/migrations/202612250001_domain_authorization.sql) as the database migration owner, through the SQL editor or your normal reviewed migration process. It creates a public domain table with forced RLS, private proof/client tables, user-owned revocation and server-only proof/authorization functions. It does not migrate reports or existing allowlists into verified ownership.
2. Enable Supabase email/password sign-in, email confirmation and appropriate Auth signup/password abuse protections. Configure SMTP if necessary. Anonymous sessions are rejected. The account page supports signup, password sign-in and sign-out; password recovery/account deletion remain Supabase operator responsibilities in this candidate.
3. Enable Supabase **OAuth 2.1 Server** (currently documented as beta). Use **ES256 or RS256** signing keys. This service rejects HS256. Set Supabase Site URL to your canonical HTTPS Copyproof origin and its Authorization Path to `/oauth/consent`. Its consent UI is included; Supabase handles authorization codes, PKCE and refresh rotation.
4. Pre-register a **dedicated OAuth client for this one Copyproof resource**. Disable open dynamic registration for this setup. In ChatGPT's MCP connection management, choose a predefined client and enter its registered client ID and, for a confidential client, its secret. Match `none`, `client_secret_basic` or `client_secret_post` to the method supported by the provider metadata and the registered client. Enable every advertised OIDC scope that ChatGPT requests by default (such as `openid`, `email`, `profile`); these do not grant audit permission. Client secrets belong in ChatGPT's client configuration, not this server's public config.
5. Copy the **exact callback URI shown by ChatGPT's management UI** into both the Supabase client's redirect allowlist and `COPYPROOF_OAUTH_REDIRECT_URIS`. Current ChatGPT connections can use `https://chatgpt.com/connector/oauth/{callback_id}` or, with the documented issuer-identification support, `https://chatgpt.com/connector_platform_oauth_redirect`. Do not infer a callback or register a wildcard. Do not advertise RFC 9207 issuer support unless the provider actually returns matching `iss` in success and error responses.
6. Bind that dedicated client to the canonical resource, as database owner (replace the two placeholders):

   ```sql
   insert into copyproof_private.oauth_clients (client_id, resource)
   values ('YOUR-REGISTERED-CLIENT-UUID', 'https://YOUR-COPYPROOF-ORIGIN/mcp');
   ```

7. In Supabase Auth Hooks, enable **Custom Access Token Hook** → `public.copyproof_access_token_hook`. The migration grants only `supabase_auth_admin` hook execution. It preserves required claims, maps the approved client to the exact `/mcp` audience and adds the server-checked `copyproof_audit` permission. It never uses editable `user_metadata` for authorization. Test initial issuance **and refresh** after enabling the hook. Do not share this client with another resource server.
8. Fill [`.env.example`](.env.example) in your server secret store. `SUPABASE_PUBLISHABLE_KEY` is intentionally public; privileged keys in that slot are rejected. Use `SUPABASE_SECRET_KEY=sb_secret_...` on the server. Legacy anon/service-role JWT keys remain supported. Configure all authorization values together; partial or insecure configuration fails startup. Keep `COPYPROOF_LIVE_ENABLED=false` until the checks below pass.

The [plugin MCP template](plugin/mcp.json.example) now declares `auth.type=mixed` and `client.mode=provided`, preserving public demo access. Replace its origin/project/client placeholders and match its token authentication method to the actual registration before any later package submission. Never insert a client secret into that file. [OpenAI submission auth requirements](https://developers.openai.com/plugins/deploy/submission#configure-authentication-for-submission).

The [actual Linux verification](https://github.com/amychoi3515/copyproof/actions/runs/51879493427) passed all 50 tests, both zero-finding audits and final runtime smoke. Detailed evidence and limits are in [DOMAIN_AUTH_TEST_RESULTS.md](DOMAIN_AUTH_TEST_RESULTS.md).

No real Supabase project, keys, OAuth client or ChatGPT account linking was provisioned during development. These are setup instructions, not evidence that a remote provider has passed a real flow.

## Discovery and OAuth compatibility

Official documentation checked December 26, 2026 UTC:

| Contract | Implementation and source |
| --- | --- |
| MCP resource discovery and auth challenge | `GET /.well-known/oauth-protected-resource` and its `/mcp` suffix alias return the configured canonical HTTPS resource and exact Supabase issuer. Invalid supplied tokens receive HTTP 401 + `WWW-Authenticate`. An unauthenticated live tool call returns `_meta["mcp/www_authenticate"]`, while the demo stays public. [OpenAI authentication](https://developers.openai.com/plugins/build/auth). |
| Tool policies | `_meta.securitySchemes` declares OAuth for `audit_website` and `noauth` for `run_demo_audit`, following the current SDK example. Metadata is backed by server-side enforcement. [OpenAI authentication](https://developers.openai.com/plugins/build/auth#triggering-authentication-ui). |
| Provider discovery | Issuer: `https://PROJECT.supabase.co/auth/v1`. Authorization-server metadata: `https://PROJECT.supabase.co/.well-known/oauth-authorization-server/auth/v1`. JWKS: issuer + `/.well-known/jwks.json`. [Supabase MCP authentication](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication). |
| Authorization + consent | Supabase provides authorization-code + PKCE S256, consent APIs and refresh-token rotation. `/oauth/consent` shows provider-returned client identity/scopes/callback as text, requires an explicit choice, and validates redirects against the exact configured callbacks. No remote logos or client HTML load. [Supabase setup](https://supabase.com/docs/guides/auth/oauth-server/getting-started), [OAuth flows](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows). |
| Audience and database access | Default `aud=authenticated` is rejected for MCP. The access-token hook binds a dedicated client to this resource; no arbitrary OAuth resource/scopes are invented. OIDC scopes govern identity data, not Copyproof authorization. MCP tokens are never forwarded to the Supabase Data API; server-only RPCs receive the JWT-verified subject. Direct web sessions use per-user RLS for management reads/revocation. [Token security](https://supabase.com/docs/guides/auth/oauth-server/token-security), [access-token hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook). |
| Key handling | New secret keys are sent only on the server's `apikey` header. Web requests use a publishable key and the user's access JWT. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys). |

ChatGPT sends the exact protected `resource` on both authorization and token requests. The hook uses a fixed one-client/one-resource mapping because the published Supabase hook inputs do not document exposing the requested resource. This preserves strict audience isolation; **resource-parameter acceptance and the complete provider flow must still be tested on the configured Supabase project**. If the provider rejects ChatGPT's parameters, omits S256 metadata, fails hook validation or issues the wrong audience on initial/refresh tokens, keep live audits disabled. Do not remove audience/client checks or fall back to generic Supabase tokens. This candidate does not implement an OAuth authorization server, generic resource proxy, CIMD or unrestricted DCR.

Build and check a configured provider without logging tokens:

```sh
npm ci
npm run build
# Supply environment variables through your secret store; Node does not load .env automatically.
node --env-file=.env scripts/check-oauth.mjs
```

The read-only checker requires exact trusted issuer/endpoints, S256, code response, authorization-code/refresh grants and supported predefined-client token authentication. Optionally inject a real **access** token as `COPYPROOF_TEST_ACCESS_TOKEN` in the environment to validate its signature/claims. Do not put it on the command line, commit it, paste it into issue logs or use an ID token. The checker reports missing live-flow verification explicitly. It does not approve consent or exchange codes for you.

## User flow

1. Open `/account`, create an account, confirm the email and sign in. Sessions and tokens stay in memory; no localStorage/cookie session is created. Reloading requires sign-in again.
2. Enter an exact domain, such as `www.example.com`. Hostnames normalize to lowercase ASCII/IDNA. URL syntax, IP addresses, trailing dots, wildcards and nonstandard ports are rejected. `example.com` does not authorize `www.example.com`.
3. Download and publish the returned file at `https://HOST/.well-known/copyproof-verification/CHALLENGE-UUID.txt`. Serve the exact contents as UTF-8 `text/plain`, HTTP 200, over HTTPS. One final LF/CRLF is allowed. No redirect, compression, authentication, cookies or external assets are supported.
4. Select **Verify published file** within 15 minutes. The server permits five attempts, uses 4 KiB/8-second DNS-pinned public-only egress, and stores only a SHA-256 proof digest. The proof is bound to the user, host and active challenge. Replacement, expiry, consumption and revocation invalidate stale/in-flight attempts. You can remove the file after success.
5. Verification grants that account's audits of the exact hostname for 30 days. The same hostname may be independently verified by another legitimate account using a different proof; records are never shared. There are at most 10 domain records/user and 10 challenge creations/hour/user, enforced transactionally in SQL. Re-proving suspends old authorization until success. Revoked records can be re-proved within the record cap; no public deletion endpoint is supplied.
6. Connect through ChatGPT's predefined OAuth client, authenticate in the included consent page and explicitly approve. The client can audit currently verified domains; it cannot create, verify or revoke them. Only actual access tokens with the approved client, issuer, audience, role and permission are accepted.
7. Select **Revoke** in `/account` to stop access. Every outbound audit request checks fresh database authorization before DNS, after DNS/before connection and after body download, including redirects; a final check discards report evidence when authorization changes. Revocation cannot cancel a request already authorized and sent or recall previously returned reports. Existing JWTs remain valid until expiry after Auth sign-out/client disable; domain revocation is checked immediately. Use short token lifetimes in Supabase and revoke domains for urgent audit-access removal.

The public `/`, `/api/demo`, MCP initialization/tool discovery/widget and `run_demo_audit` remain available without authentication. Demo totals remain 5 pass / 3 different / 1 not found / 0 unable. Existing exact-domain allowlists become an optional **additional operator ceiling**; setting one never grants access. Default demo-only behavior now requires explicit `COPYPROOF_LIVE_ENABLED=true` as well as complete auth configuration and current per-user proof.

## Security verification and operations

Run `npm test` and `npm run audit:security`. Tests cover actual PostgreSQL RLS/privileges using a real disposable PostgreSQL server in Linux CI and PGlite as a local fallback, signed asymmetric JWTs, MCP HTTP auth policies, fixed-path HTTPS proof, SSRF/DNS pinning, redirects, sizes/deadlines, owner isolation, expiry, retries, replay, rotation, revocation races and unchanged HTML/parser/UI/demo regressions. Neither the real PostgreSQL test service nor the local PGlite fallback emulates Supabase's API gateway, GoTrue, hosted Auth Hook invocation or ChatGPT. Those require the configured-provider acceptance checks.

Before enabling live audits in a later authorized staging environment, complete a real ChatGPT authorization-code/PKCE S256 flow with `resource` on authorization **and token** requests, success/denial callbacks (including `iss` when advertised), token refresh, verified-domain audit, wrong-user denial and immediate domain revocation. Confirm MCP accepts only the resource-bound access token; wrong-audience/ID/ordinary login tokens must fail. Check direct-session domain reads/revocation through the actual Data API as well. Never downgrade these checks to get a connection working.

The included GitHub Actions workflow starts a non-root, disposable PostgreSQL service on an internal Docker network with no host ports or Internet route, builds the Linux Docker verification target and runs all tests under the unchanged 512 MiB / 2 CPU / 128 PID, dropped-capability/no-new-privileges settings, then full and production npm audits, plus a final-runtime image/demo/bundle smoke test. It publishes evidence artifacts only; no images, deployments, migrations or secrets. Supabase provisioning/migrations do not run at app startup or in CI.

For local SQL tests, `npm test` uses PGlite when no database service is available. To use a real database, supply `COPYPROOF_TEST_DATABASE_URL` pointing to an **empty disposable** database named `copyproof_test`, plus `COPYPROOF_TEST_DATABASE_DISPOSABLE=yes`. The test creates roles, schema and synthetic users. Never point it at a Supabase project or any real data. Test-only database drivers/configuration are pruned from the runtime image.

Incoming requests retain 90/minute per socket IP, maximum 1,000 tracked buckets, a 100 KB request body, two active live audits, two simultaneous proof fetches and the original network/parser limits. Authenticated requests also consume a per-user bucket. Forwarding headers are deliberately not trusted; behind a proxy, legitimate users may share the stricter socket-IP budget. Limits are per process; use a reviewed shared edge limiter before scaling horizontally. SQL proof/domain quotas remain cross-process. Authorizations are never cached. Supabase outage/timeouts fail closed.

Challenge records contain user identifiers, hashes and timing metadata; domain records persist until account deletion or an operator retention action. Expired proof hashes cannot authorize new audits. For retention, schedule an owner-only job to delete expired challenges older than your documented policy (for example 7 days; preserve at least the last hour for quota accounting). Use Supabase's account deletion to cascade domain/challenge removal. Do not grant clients table writes or private-schema access.

The UI is intentionally monochrome and served with a restrictive CSP, no third-party scripts and no referrer. Supabase email delivery, account recovery/deletion, CAPTCHA/abuse policy, privacy terms and production capacity review need operator configuration. Proof of a publicly writable path demonstrates ability to publish at that origin; it is not legal authorization or a registrant identity check. Shared-hosting operators must reserve the well-known path from tenant/user uploads.

For Render, retain the final Docker runtime target, `HOST=0.0.0.0`, Render's `PORT`, `/health`, the exact public HTTPS origin and server-side secrets. No local disk/database, browser or nested namespaces are needed for this HTML branch. Runtime needs outbound HTTPS to Supabase (REST + fixed JWKS) and DNS-pinned public website egress. Confirm limits and proxy behavior in staging; no actual Render deployment was performed. [Render Docker](https://render.com/docs/docker), [port binding](https://render.com/docs/web-services#port-binding). Disable automatic deployments of this candidate; neither main nor the experimental browser branch is changed.
