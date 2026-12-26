# Domain authorization verification

Feature branch: `codex/supabase-domain-authorization`. Base: `release/v0.2.1-html-rc.1` at `2c98667`. No main merge, database provisioning or deployment performed.

## Linux verification — passed

GitHub Actions run [51879493427](https://github.com/amychoi3515/copyproof/actions/runs/51879493427), source commit `69b8124d7ef3be0923e8e3926c3792690cb6a1fb`, completed successfully December 26, 2026 UTC.

| Gate | Actual result |
| --- | --- |
| Linux amd64 verification Docker image | Build passed |
| Complete regression/security suite | **50 passed, 0 failed, 0 skipped** in 31.3 seconds |
| SQL/RLS backend | Real PostgreSQL 17; complete migration/tenant/grant/proof/race assertions passed |
| Application container security | Non-root; all capabilities dropped; no-new-privileges; 512 MiB / 2 CPU / 128 PID unchanged |
| Test network | Internal Docker network; no host-published database port or Internet route |
| Application memory evidence | Peak 341,004,288 bytes (325.2 MiB); `oom=0`, `oom_kill=0`, `max=0` |
| Full npm audit | **0 vulnerabilities** |
| Production npm audit | **0 vulnerabilities** |
| Final runtime Docker image | Build and non-root smoke test passed under the same resource/security settings |
| Runtime smoke | Demo 5/3/1/0; live disabled by default; generated account bundle present after production pruning |
| Evidence artifact | `copyproof-linux-verification-51879493427-1` uploaded successfully |

These checks build/test containers only. They do not publish an image, provision Supabase, merge main or deploy to Render. Main remains `ec9a22d`; the HTML release base remains `2c98667`, and the browser experimental branch remains `67a7131`.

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

The same SQL suite runs the supplied migration in a real PostgreSQL server in Linux CI, with a PGlite fallback locally; Supabase roles/auth helpers are bootstrapped explicitly. Tests execute cross-user RLS, forbidden writes/private columns, RPC grants, bad/replayed/expired/consumed proofs, lease/attempt limits, replacement and revocation races, expired verified-domain denial, hook client/audience mapping, and independent hourly challenge/domain-record quotas. This is SQL/RLS evidence; it does not simulate GoTrue or hosted PostgREST.

Existing HTML extraction, selector compatibility, language/link/NFC rules, inert parser/watchdog/heap failure, SSRF/redirect/response budgets, demo totals and monochrome report tests remain intact. Experimental browser code and isolation tests are preserved on their separate branch.

## Initial Linux finding and test harness correction

Runs [51878793196](https://github.com/amychoi3515/copyproof/actions/runs/51878793196) and [51878945418](https://github.com/amychoi3515/copyproof/actions/runs/51878945418) built successfully and passed 49/50 tests, but the embedded PostgreSQL test process terminated during initialization under the 512 MiB application container quota. Both audits had zero findings. Local profiling of PGlite with smaller caches still reached approximately 829 MiB peak RSS; reducing its WASM initial memory below 128 MiB is unsupported.

Linux CI now executes the identical SQL assertions against a real, non-root PostgreSQL 17 container with its own 512 MiB / 1 CPU / 128 PID quota. It shares only an internal Docker test network, with no host ports, Internet route or persistent data. The application keeps its original 512 MiB / 2 CPU / 128 PID quota, dropped capabilities and no-new-privileges policy. No security assertion is skipped, no application/parser limit is raised, and the synthetic database is destroyed at the end. Memory-event/peak evidence is included in test artifacts. Local PGlite remains a convenience fallback, not a production dependency.

## Unperformed remote acceptance checks

No real Supabase credentials/project or ChatGPT linking session were available. Provider resource-parameter acceptance, hosted Hook execution (including refresh), client callback/issuer behavior, Data API behavior and full ChatGPT authorization-code/PKCE flow remain unverified. `scripts/check-oauth.mjs` supplies a read-only discovery/token gate for the configured project; setup acceptance checks are in [DOMAIN_AUTH_SETUP.md](DOMAIN_AUTH_SETUP.md). A correct metadata check is not an end-to-end OAuth pass.

The workflow additionally builds the final non-root runtime image and checks demo totals, disabled-live defaults and the generated account bundle after production pruning. No actual Render deployment/test occurred. The HTML runtime needs no browser namespaces; real OAuth/project configuration, outbound connectivity, resource capacity and shared proxy rate behavior must be verified before later authorized live use. Supabase's OAuth server is currently documented as beta. No high/critical dependency blocker is known from the completed npm audits.
