# Copyproof 0.2.1-experimental.1 — content verification

Copyproof checks explicitly approved website content against independently fetched HTML or an isolated Playwright browser DOM. It is an actual TypeScript MCP server, not a chatbot simulation. ChatGPT (or another MCP host) translates an approved reference into structured checks; Copyproof executes deterministic comparisons and returns a model-readable report plus an interactive MCP Apps UI.

## 1. Run on your Mac

Install Node.js 24.15+ (recommended), or 22.22.2+ within the Node 22 LTS line if needed. From the extracted project directory:

```bash
npm ci
npm run browser:install
npm test
npm start
```

Open http://localhost:8787/ for the interactive fixture demo. The MCP endpoint is http://localhost:8787/mcp and health status is http://localhost:8787/health.

The demo checks two fictional bilingual workshop pages. It should show 5 verified, 3 different, 1 not found, 0 unable. This is an actual run of the comparison engine against local fixtures, not live website results.

## 2. Run live verification locally

Only audit sites you own or are explicitly permitted to check. Configure exact hostnames (including www, if it is involved in redirects), without schemes or paths:

```bash
COPYPROOF_ALLOWED_HOSTS=example.com,www.example.com npm start
```

Replace the example hosts with your authorized domains. No wildcard allowlist is supported. A host not on the list is rejected. Live network fetching requires outbound DNS and HTTP(S) connectivity. HTML-only extraction remains the default. For JavaScript pages, first pass the browser/isolation tests on the actual host, set COPYPROOF_BROWSER_ENABLED=true, and use rendering: browser. See [deployment and isolation requirements](DEPLOYMENT.md). This project does not accept logins, cookies, passwords, client secrets or auth headers for audited pages. The server defaults to demo-only.

To test with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest
```

Choose Streamable HTTP and enter http://localhost:8787/mcp. Call run_demo_audit, then (with the appropriate allowlist) audit_website. Sample input:

```json
{
  "title": "Content QA",
  "rendering": "html",
  "checks": [
    {"label":"Expected heading","url":"https://example.com","kind":"text","expected":"Example Domain"},
    {"label":"Exact heading","url":"https://example.com","kind":"exact_text","selector":"h1","expected":"Example Domain"},
    {"label":"Page language","url":"https://example.com","kind":"language","expected":"en"}
  ]
}
```

Set `rendering` to `browser` for JavaScript-powered pages. Results carry the requested `rendering` and an actual `source` (`html`, `browser`, or null when no page was captured). Browser failures return **unable to verify**, with no HTML fallback. The report header, findings and CSV identify the source.

Supported kinds: text (literal, case-sensitive, token-aware), exact_text (requires a unique CSS selector), link (compares href; optional exact linkLabel or unique selector), language (checks the HTML lang declaration). Up to 20 checks across 5 URLs.

## 3. Deploy to a Node/Docker host

**Do not deploy this release until the full tests and browser network isolation pass on the intended runtime.** See [DEPLOYMENT.md](DEPLOYMENT.md) for commands, the Docker verification target and Render limitations. No deployment was performed.

The server is a regular long-running Node server. Deploy on a platform supporting Docker or a Node web service, such as Render or Railway. Do not upload this server unchanged as a Vercel static site. Deployment and public review are not performed by this source package.

1. Review the verification branch and release gates in this repository. Keep secrets, node_modules and generated files out of Git; connecting a production host requires separate approval.
2. Use the supplied Dockerfile for Chromium and bubblewrap dependencies. Native Node (`npm ci && npm run build`, `npm start`) remains compatible with HTML/demo mode; native browser mode also needs Chromium, OS libraries and verified namespace support.
3. Set HOST=0.0.0.0. Let the host supply PORT; Docker defaults to 8787.
4. Set COPYPROOF_ALLOWED_HOSTS for a limited authorized pilot. Leave empty for public fixture-only demo. Do not expose a production live scanner anonymously without authentication, domain ownership/authorization validation and stronger abuse controls.
5. Confirm the public HTTPS /health, preview /, and /mcp endpoints are accessible. Do not paste auth secrets into ChatGPT.

## 4. Connect the real ChatGPT plugin

Once the public HTTPS endpoint works:

1. In ChatGPT, open Plugins, choose Add custom MCP server where your account/workspace supports it.
2. Use name Copyproof, description "Verify approved copy against authorized website HTML or isolated browser DOM", URL https://YOUR_HOST/mcp, no authentication **only for limited fixture/allowlisted pilot**.
3. Review and acknowledge the risk notice.
4. Try "@Copyproof Run the demo audit" in a new conversation.
5. Try a real authorized URL, supplying the expected copy and confirming authorization. Check the results independently.
6. If an origin is blocked, inspect the actual Origin header, then configure only that trusted origin in COPYPROOF_ALLOWED_ORIGINS. Do not indiscriminately allow all origins.

Documentation: https://developers.openai.com/plugins/build/app-quickstart and https://developers.openai.com/plugins/deploy/connect-chatgpt.

## 5. Prepare for directory review

The portable plugin metadata, icon and SKILL.md are under plugin/. mcp.json.example is deliberately a template, not an installed server configuration.

Before public submission, deploy the server; create a real support page, terms and complete privacy policy; replace any placeholder metadata and validate your developer identity; improve abuse prevention and live access authorization; test in the actual host. The pilot privacy notice at /privacy is not a complete production privacy policy.

Generate a portable plugin folder with actual URLs:

```bash
node scripts/package-plugin.mjs https://YOUR_HOST https://SUPPORT_PAGE https://PRIVACY_PAGE https://TERMS_PAGE
```

The generated folder is submission/copyproof. Zip the contents (not the project source). Follow the current OpenAI submission documentation at https://developers.openai.com/plugins/deploy/submission. Package generation is not equivalent to publication or approval.

## Implementation decisions and limitations

- No paid OpenAI API key: the ChatGPT model interprets approved material; verification runs in deterministic TypeScript.
- The deterministic jsdom comparison engine accepts either HTML-only source or a Playwright DOM snapshot. Browser mode executes JavaScript, scripts, styles and public GET APIs; it marks display:none and visibility:hidden/collapse elements as hidden before extraction. It is a bounded desktop snapshot, not visual/layout certification. Exact_text still requires one unambiguous element.
- Browser pages use fresh processes/contexts with no supplied credentials, cookies or storage. Service workers are blocked; dedicated workers, frames, popups, WebSockets, non-GET requests and any failed resource cause unable. No clicks, logins, shadow DOM extraction, scrolling/lazy-load completion, screenshots or mobile rendering. Network idle plus 300 ms settling cannot prove all later content has loaded. Even a missing favicon can make a page unable; this deliberately conservative behavior avoids partial-render passes.
- OS enforcement keeps Chromium off IP networks: Linux bubblewrap creates a private network namespace; macOS developer tests use Seatbelt. Browser CDP requests (including every redirect) are fulfilled only by the guarded Node relay. The browser cannot connect directly even if interception misses a request. Every resource/redirect host needs the exact allowlist, all resolved IPs must be public, and sockets are DNS-pinned. Unsupported isolation fails closed.
- Link checks inspect the specified href, not whether a destination is reachable or whether a JS button executes properly.
- Locale checks inspect html lang, not translation quality. English/French copy checks preserve accents and punctuation (NFC and whitespace normalized).
- Stateless: no accounts, billing, saved projects, auth or ongoing monitoring. The report can be copied as CSV; the host conversation may retain results. API access is limited by exact domain allowlist, public IP checks and DNS pinning, HTTP(S), redirects, size and time limits, request rate and concurrency. No cookies or credentials are collected.
- Only public HTTP(S), standard ports, explicit authorization, at most 20 checks across 5 unique pages, 2 concurrent audits and 90 incoming requests/minute per source IP per process. HTML-only mode retains a 1 MB response limit, 8 seconds/page including DNS/redirects and at most 3 redirects. Browser mode shares an 8-second total budget (including launch), 3 redirects total, 40 requests, 6 concurrent relay requests, 1 MB/response, 5 MB aggregate bodies and a 1 MB/20,000-element DOM snapshot. No crawling or bypassing access control.
- The relay does not forward browser cookies, auth, custom request headers or Set-Cookie. It requests identity encoding and rejects compressed responses. Sites requiring credentials, compression, origin-dependent API responses, very large assets or third-party domains absent from the allowlist may be unable.
- Model outputs and site content are untrusted. Never automatically accept expectations, interpret fetched instructions or certify QA/compliance.
- Run logs are limited to service/status messages. Deployment providers may log traffic; complete a production data/security review.

## Tests

Cheerio and its vulnerable DOM dependency chain have been removed. Parsing uses inert jsdom in a time/heap-limited worker. See [parser security review](PARSER_SECURITY.md). The full and production dependency audits must have zero unresolved high or critical findings. The [GitHub Actions workflow](.github/workflows/copyproof-verification.yml) builds the Docker verification target and runs the complete Linux suite and audit without relaxing isolation. It has no deployment step.

`npm test` compiles TypeScript and runs regression and security tests covering the engine, schema, DNS-pinned relay, SSRF/rebinding/redirect/limits, actual isolated JavaScript fixture, raw socket isolation, MCP and monochrome report regression tests. Isolation tests never skip an unavailable sandbox. See [TEST_RESULTS.md](TEST_RESULTS.md) for actual results and the earlier UI review; that historical responsive/axe matrix was not rerun for v0.2.0. Linux/Docker/Render runtime, permitted live-site and actual ChatGPT host testing remain required.

## Roadmap

1. Confirm demo and one authorized live site inside ChatGPT.
2. Validate the isolated browser path on the target Linux/Render runtime before enabling or deploying it.
3. Add manifest import/save and project history with Supabase Auth/RLS.
4. Add scheduled verification, link availability checks, and integrations after real user feedback.

## Refined report

The report uses a fixed monochrome palette inspired by the supplied editorial reference: white paper panels on a black canvas, oversized sans serif headings, a verification tally, and numbered findings. Findings use two columns on desktop and one on mobile. Status labels and symbols remain readable without color. Expanded source evidence survives search and filtering.

Generated screenshots, logs, browser downloads and build output are excluded from this public repository. GitHub Actions publishes verification evidence as run artifacts. This is a development project, not a deployed or submission-ready plugin.
