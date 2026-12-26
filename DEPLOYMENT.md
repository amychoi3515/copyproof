# HTML-only release candidate — no deployment authorized

Version: 0.2.1-rc.1. This candidate intentionally excludes Playwright, browser launchers, bubblewrap and browser mode. The experimental browser branch is preserved separately. Do not merge into main or deploy to Render as part of this work.

## Verification

```sh
npm ci
npm test
npm run audit:security
docker build --platform linux/amd64 --target verification -t copyproof-html:verify .
docker run --rm --init --cap-drop=ALL --security-opt=no-new-privileges \
  --memory=512m --cpus=2 --pids-limit=128 copyproof-html:verify
```

CI runs the same Docker target, all retained HTML/MCP/UI and parser-security regressions, and full/production npm audits. It does not grant privileges, change host security policies, push images or use deployment secrets. Any audit finding fails the security gate; zero high/critical findings are mandatory. Generated evidence is attached to the GitHub run, not committed. The [actual GitHub run](https://github.com/amychoi3515/copyproof/actions/runs/51874501929) passed the image build, all 32 tests and both zero-finding audits. See TEST_RESULTS.md for detailed evidence.

## Runtime constraints

The runtime image runs as non-root `node`, honors HOST/PORT and defaults to demo-only until explicit live opt-in, complete OAuth configuration and per-user domain proof. Render supports Docker and requires HOST=0.0.0.0 and its supplied PORT; no namespace permission is needed for the inert HTML-only parser. [Render Docker](https://render.com/docs/docker), [web-service binding](https://render.com/docs/web-services#port-binding).

This removes the experimental browser namespace blocker from the candidate; it is not evidence of an actual Render deployment test. The experimental browser branch still needs its original mandatory OS isolation and remains blocked on runtimes that deny it. Setting COPYPROOF_BROWSER_ENABLED on this candidate has no effect; the MCP schema rejects browser mode.

The parser uses 128 MiB old-generation/16 MiB young-generation/4 MiB stack constraints per worker, up to two workers, 2 seconds/page, bounded bytes/nodes/depth/checks/selectors, and fail-closed termination. Worker V8 limits are not a total RSS/native-allocation cap. Host NODE_OPTIONS/CLI heap overrides that would bypass worker constraints are rejected. Provide hosting CPU/memory quotas and validate capacity before any later deployment.

This branch implements Supabase authentication and per-user domain authorization; see [DOMAIN_AUTH_SETUP.md](DOMAIN_AUTH_SETUP.md). A later production release still needs actual configured-provider OAuth/ChatGPT acceptance tests, abuse/capacity controls, current dependency audits, a complete privacy/security review and permitted live-site verification. This is a release candidate, not production approval.
