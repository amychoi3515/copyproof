# Domain authorization verification

Feature branch: `codex/supabase-domain-authorization`. Base: `release/v0.2.1-html-rc.1` at `2c98667`. No main merge, database provisioning or deployment performed.

## Local evidence

- Complete Node 24.16.0/macOS suite: **49 passed, 0 failed, 0 skipped** (40.0 seconds).
- Focused auth/domain/HTTP/PostgreSQL security recheck: **16 passed, 0 failed** before the final proof-concurrency test; the final complete run includes that additional passing test.
- Full and production npm audits: **0 vulnerabilities**, including zero high/critical; no advisories suppressed or controls relaxed.
- Gitleaks 8.30.1 working-tree scan: no leaks. Generated bundles, dependencies, compiled files and populated `.env` files are ignored.
- GitHub workflow lint: actionlint 1.7.12 passes. `git diff --check` passes.

The first sandboxed local test attempt could not bind loopback fixture/sentinel listeners and encountered strict parser timeouts under contention. The properly authorized run with local fixture-listener access passed all 49 tests, keeping the 2-second parser watchdog and all existing limits. One later focused HTTP rerun also returned unable for the small fixture under the strict parser deadline; the final sequential full suite passed without raising the deadline. Local loopback substitution exists only in test transports after inspecting the production relay's checked public IP. Production has no private-address exception.

## Coverage

Asymmetric signed-JWT tests reject wrong signature/issuer/resource/client/role, generic Supabase or ID-token audiences, anonymous sessions, expired/missing claims, duplicate headers and alternate token locations. Discovery requires exact trusted endpoints, S256 and supported code/refresh grants. Consent callbacks require exact registered HTTPS origins/paths.

The actual HTTP/MCP client tests exercise discovery, public widget/demo, OAuth tool policies and login challenges, direct-session management, server-derived user identity, verified-domain live audits, other-user denial, revocation/no further sockets, and discard of evidence on final authorization change. Request budgets ignore forged forwarding headers; proof concurrency is bounded.

Proof tests exercise fixed HTTPS `.well-known` paths, hashed high-entropy tokens, owner binding, one-use success, redirects, wrong MIME/status/contents, compression, invalid encoding, 4 KiB limits, deadlines, private/mixed DNS, pinning, exact-host/operator ceilings and revocation around DNS/download/report delivery.

PGlite runs the supplied migration in PostgreSQL with Supabase-role/auth helper stubs. Tests execute cross-user RLS, forbidden writes/private columns, RPC grants, bad/replayed/expired/consumed proofs, lease/attempt limits, replacement and revocation races, expired verified-domain denial, hook client/audience mapping, and independent hourly challenge/domain-record quotas. This is SQL/RLS evidence; it does not simulate GoTrue or hosted PostgREST.

Existing HTML extraction, selector compatibility, language/link/NFC rules, inert parser/watchdog/heap failure, SSRF/redirect/response budgets, demo totals and monochrome report tests remain intact. Experimental browser code and isolation tests are preserved on their separate branch.

## Unperformed remote acceptance checks

No real Supabase credentials/project or ChatGPT linking session were available. Provider resource-parameter acceptance, hosted Hook execution (including refresh), client callback/issuer behavior, Data API behavior and full ChatGPT authorization-code/PKCE flow remain unverified. `scripts/check-oauth.mjs` supplies a read-only discovery/token gate for the configured project; setup acceptance checks are in [DOMAIN_AUTH_SETUP.md](DOMAIN_AUTH_SETUP.md). A correct metadata check is not an end-to-end OAuth pass.

The workflow additionally builds the final non-root runtime image and checks demo totals, disabled-live defaults and the generated account bundle after production pruning. No actual Render deployment/test occurred. The HTML runtime needs no browser namespaces; real OAuth/project configuration, outbound connectivity, resource capacity and shared proxy rate behavior must be verified before later authorized live use. Supabase's OAuth server is currently documented as beta. No high/critical dependency blocker is known from the completed npm audits.
