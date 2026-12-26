# Copyproof 0.2.0 deployment gate

No deployment was performed. Browser mode is disabled by default. Passing local macOS tests is not evidence that Linux namespaces work on Render.

## Local verification

Use Node 24.15+ (or the supported Node 22 line), then:

```sh
npm ci
npm run browser:install
npm test
```

Linux also needs Chromium's OS dependencies and `/usr/bin/bwrap` (bubblewrap 0.8+), a kernel permitting unprivileged user/network/mount/PID namespaces, and a runtime policy permitting the required syscalls. For Debian:

```sh
npx playwright install-deps chromium
sudo apt-get install bubblewrap
```

`npm test` requires real OS isolation and Chromium. It fails if either is unavailable; there are no skipped isolation tests. `npm run test:unit` runs the HTML engine, relay, MCP and UI tests without launching a browser, but does not satisfy the deployment gate. `npm run test:browser` exercises the JS fixture, redirect interception, fail-closed behavior, raw TCP/UDP and a real Chromium connection attempt with **no URL filter/interceptor installed**.

On macOS, tests use the installed `/usr/bin/sandbox-exec` with an inherited Seatbelt policy denying IPv4/IPv6 outbound, inbound and bind operations. Unix IPC remains available for Chromium. This is a development network policy, not a filesystem sandbox. macOS must permit Seatbelt application; nested automation sandboxes may block it. Linux uses mandatory bubblewrap network isolation, a minimal read-only system/browser filesystem, private temporary storage, PID/user namespaces and dropped capabilities. An unsupported OS, denied namespace syscall, missing browser or failed isolation probe produces `unable`, without an ordinary browser fallback.

## Docker and Render

The supplied Dockerfile installs the **locked Playwright version and its matching Chromium**, browser OS libraries and bubblewrap. It runs the server as the non-root `node` user. Render supports Docker, requires a public service to bind to `0.0.0.0`, and supplies `PORT`; Copyproof honors both. Build for `linux/amd64` for Render. See [Render Docker](https://render.com/docs/docker), [web service ports](https://render.com/docs/web-services#port-binding), and [image requirements](https://render.com/docs/deploying-an-image#requirements).

Build and run the verification image on the intended Linux runtime:

```sh
docker build --platform linux/amd64 --target verification -t copyproof:0.2.0-verify .
docker run --rm --init --cap-drop=ALL --security-opt=no-new-privileges copyproof:0.2.0-verify
```

A normal Docker or managed runtime may deny nested user namespaces. A failed sandbox is a **blocked browser release**, not a reason to remove bubblewrap, use `--privileged`, share the host network, or replace enforced isolation with routing alone. Render's Docker documentation does not guarantee these namespace permissions. The [GitHub Linux run](https://github.com/amychoi3515/copyproof/actions/runs/51869124989) built this image, but its Docker runtime denied bubblewrap namespace creation (29 passed, 5 failed). Browser mode is blocked on that runtime, and Render remains untested. Do not enable or deploy browser mode until the full test suite and isolation probes pass on that runtime. If Render cannot support the required namespaces, use Render for HTML/demo only and choose a verified isolated Linux host for browser functionality; this release does not include a remote browser-worker protocol.

After those checks and dependency review are complete, build the runtime image:

```sh
docker build --platform linux/amd64 -t copyproof:0.2.0 .
```

For a later, explicitly approved Render deployment:

1. Select a Docker web service with the repository root as build context/root directory; use this Dockerfile and its default command. Disable automatic deployments until the release checks pass.
2. Keep `COPYPROOF_BROWSER_ENABLED=false` until the actual host isolation tests pass. Set `COPYPROOF_ALLOWED_HOSTS` to **every exact authorized page/script/style/API/CDN hostname**, including redirect destinations; no wildcards. An empty list keeps the existing demo-only service.
3. After verification, enable browser mode with `COPYPROOF_BROWSER_ENABLED=true`. Keep `PLAYWRIGHT_BROWSERS_PATH=/opt/copyproof-browsers`. Let Render supply `PORT`; use `HOST=0.0.0.0`.
4. Verify `/health` (version and configured flags), `/`, `/api/demo` and `/mcp`. Health reports configuration, not proof of browser readiness. Exercise the MCP tool with a permitted JS site and independently review the evidence/source labels. Never submit credentials.
5. Retain authentication/domain authorization and resource/abuse controls for a production live scanner. Current pilot rate limits are per process, not distributed quotas. Browser memory/CPU also need hosting quotas. The vulnerable Cheerio/domutils chain has been removed. Full and production-only audits must remain clean; see [dependency review](DEPENDENCY_SECURITY_REVIEW.md) and [parser limits](PARSER_SECURITY.md).

No Render service, image, repository, or public endpoint is created by these commands until you explicitly run the deployment steps.

## Automated Linux verification

The repository-root [GitHub Actions workflow](.github/workflows/copyproof-verification.yml) builds the `verification` image, runs `npm test` with all Linux isolation tests, then runs `npm audit --json` and uploads evidence even after failures. It uses no deployment credentials, image push, privileged mode, additional capabilities, unconfined profile or host-policy changes. Any unresolved audit finding fails CI; an unavailable bubblewrap sandbox also fails, without skips or fallback. Docker's default namespace restrictions may therefore block this workflow on a hosted runner. This does not authorize weakening those restrictions.

This verification branch is based on the existing GitHub main history, with the app and Dockerfile at the repository root. The workflow ran on GitHub: the image built successfully, but browser isolation and the audit gates failed. See TEST_RESULTS.md for the run evidence. No Render integration or deployment command was used. Render compatibility remains an independent release gate.
