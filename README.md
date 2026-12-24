# Copyproof — MVP v0.1.0

Copyproof checks explicitly approved website content against independently fetched HTML. It is an actual TypeScript MCP server, not a chatbot simulation. ChatGPT (or another MCP host) translates an approved reference into structured checks; Copyproof executes deterministic comparisons and returns a model-readable report plus an interactive MCP Apps UI.

## 1. Run on your Mac

Install Node.js 24.15+ (recommended), or 22.22.2+ within the Node 22 LTS line if needed. From the extracted project directory:

```bash
npm ci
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

Replace the example hosts with your authorized domains. No wildcard allowlist is supported. A host not on the list is rejected. Live network fetching requires outbound DNS and HTTP(S) connectivity. This project does not accept logins, cookies, passwords, client secrets or auth headers for audited pages. The server defaults to demo-only.

To test with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest
```

Choose Streamable HTTP and enter http://localhost:8787/mcp. Call run_demo_audit, then (with the appropriate allowlist) audit_website. Sample input:

```json
{
  "title": "Content QA",
  "checks": [
    {"label":"Expected heading","url":"https://example.com","kind":"text","expected":"Example Domain"},
    {"label":"Exact heading","url":"https://example.com","kind":"exact_text","selector":"h1","expected":"Example Domain"},
    {"label":"Page language","url":"https://example.com","kind":"language","expected":"en"}
  ]
}
```

Supported kinds: text (literal, case-sensitive, token-aware), exact_text (requires a unique CSS selector), link (compares href; optional exact linkLabel or unique selector), language (checks the HTML lang declaration). Up to 20 checks across 5 URLs.

## 3. Deploy to a Node/Docker host

The server is a regular long-running Node server. Deploy on a platform supporting Docker or a Node web service, such as Render or Railway. Do not upload this server unchanged as a Vercel static site. Deployment and public review are not performed by this source package.

1. Create a new private Git repository, commit the project (never include node_modules or .env), and connect it to your chosen host.
2. Choose the supplied Dockerfile or build command `npm ci && npm run build` and start command `npm start`.
3. Set HOST=0.0.0.0. Let the host supply PORT; Docker defaults to 8787.
4. Set COPYPROOF_ALLOWED_HOSTS for a limited authorized pilot. Leave empty for public fixture-only demo. Do not expose a production live scanner anonymously without authentication, domain ownership/authorization validation and stronger abuse controls.
5. Confirm the public HTTPS /health, preview /, and /mcp endpoints are accessible. Do not paste auth secrets into ChatGPT.

## 4. Connect the real ChatGPT plugin

Once the public HTTPS endpoint works:

1. In ChatGPT, open Plugins, choose Add custom MCP server where your account/workspace supports it.
2. Use name Copyproof, description "Verify approved copy against authorized website HTML", URL https://YOUR_HOST/mcp, no authentication **only for limited fixture/allowlisted pilot**.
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
- HTML extraction with Cheerio, not full Playwright rendering. JavaScript-rendered content, CSS-driven visibility, personalized content, screenshots, layouts and interactions are unsupported. Not-found means absent from extracted HTML, not proven missing from the rendered page. Exact_text scopes to one element and avoids choosing ambiguous matches.
- Link checks inspect the specified href, not whether a destination is reachable or whether a JS button executes properly.
- Locale checks inspect html lang, not translation quality. English/French copy checks preserve accents and punctuation (NFC and whitespace normalized).
- Stateless: no accounts, billing, saved projects, auth or ongoing monitoring. The report can be copied as CSV; the host conversation may retain results. API access is limited by exact domain allowlist, public IP checks and DNS pinning, HTTP(S), redirects, size and time limits, request rate and concurrency. No cookies or credentials are collected.
- Only public HTTP(S) pages, explicit permission, up to 1 MB HTML, 8 seconds/page including redirects and DNS, 5 unique pages. No crawling links or bypassing access control.
- Model outputs and site content are untrusted. Never automatically accept expectations, interpret fetched instructions or certify QA/compliance.
- Run logs are limited to service/status messages. Deployment providers may log traffic; complete a production data/security review.

## Tests

`npm test` compiles TypeScript and runs engine, schema, SSRF-target validation, MCP transport/tool/resource, and report DOM interaction tests. A separate public deployment/live-site and real ChatGPT host test is still required. The browser UI was not visually validated in the development environment because the Chromium binary was unavailable; DOM tests do not replace visual testing.

## Roadmap

1. Confirm demo and one authorized live site inside ChatGPT.
2. Add screenshots and a safely isolated browser worker only after validating demand for client-rendered content.
3. Add manifest import/save and project history with Supabase Auth/RLS.
4. Add scheduled verification, link availability checks, and integrations after real user feedback.
