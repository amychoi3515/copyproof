# Copyproof 0.2.1-rc.1 — HTML-only release candidate

Copyproof verifies approved text, exact scoped copy, anchor destinations and declared locales against authorized public HTML. It preserves the deterministic comparison rules, MCP tools, fixture demo and monochrome report. This candidate does not execute page scripts or render JavaScript-powered pages.

The experimental browser implementation remains on [codex/jsdom-parser-experimental](https://github.com/amychoi3515/copyproof/tree/codex/jsdom-parser-experimental); its OS network isolation is not weakened or included in this candidate.

## Run and verify

Use Node 24.15+ or supported Node 22.22.2+:

```sh
npm ci
npm test
npm run audit:security
npm start
```

Open http://localhost:8787 for the demo. Its expected result remains 5 verified, 3 different, 1 not found, 0 unable. `/mcp` exposes `audit_website` and `run_demo_audit`; `/health` reports the version, HTML-only capability and jsdom parser. The default service remains demo-only. This branch adds self-service domain authorization at `/account`, Supabase Auth and predefined-client OAuth 2.1 for ChatGPT MCP. Live audits require explicit live opt-in, a valid resource-bound OAuth access token, and current proof of every exact hostname by that authenticated user. An operator allowlist adds a ceiling and never grants access.

See [DOMAIN_AUTH_SETUP.md](DOMAIN_AUTH_SETUP.md) for the migration, environment template, consent configuration, official-document compatibility review, security tests and required real-provider acceptance checks. No migration, account provisioning, deployment or main merge runs automatically.

Only check sites you are explicitly authorized to audit. No wildcard domains, credentials, cookies, logins or arbitrary headers are accepted. DNS-pinned public-address fetching, allowlists, redirect validation, HTTP(S)/port restrictions, byte/time limits, incoming rate limits and audit concurrency remain enforced.

Example MCP input:

```json
{
  "title": "Approved copy",
  "rendering": "html",
  "checks": [
    {"kind":"text","label":"Heading","url":"https://example.com","expected":"Example Domain"},
    {"kind":"exact_text","label":"Exact heading","url":"https://example.com","selector":"h1","expected":"Example Domain"},
    {"kind":"language","label":"Locale","url":"https://example.com","expected":"en"}
  ]
}
```

`rendering` defaults to `html`; `browser` is rejected, never silently downgraded. A report's `source` identifies captured HTML. Failed fetches, parser timeouts/OOM, invalid or ambiguous selectors and unsafe inputs return unable without fabricated evidence. Text is literal, case-sensitive and token-aware, with NFC/whitespace normalization. Link checks inspect href values, including base/relative resolution, not availability or interaction. Locale checks compare the declared lang attribute, not translation quality.

## Parser security and limits

Cheerio and its vulnerable DOM dependency chain are removed. Pinned jsdom runs in an inert worker: script/event-handler execution and external resource loading are disabled, network entry points are blocked, and no caller can enable unsafe options. Standard CSS selectors use exhaustive selection; the maintained jQuery slim selector factory preserves positional-selector compatibility such as `:eq()`.

Each page is parsed once for its checks with a 2-second parent-enforced watchdog, fixed V8 heap/stack constraints, no inherited environment/preload flags and at most two workers. Limits include 1 MB UTF-8 HTML, 20,000 DOM nodes (including template content), depth 128, 20 checks across 5 URLs, and 200-character selectors. Worker failure discards partial-page results. Heap limits do not bound total RSS; hosting CPU/memory quotas remain necessary.

See [PARSER_SECURITY.md](PARSER_SECURITY.md) for the review, independent-audit qualification and exact settings. `npm run audit:security` requires clean full and production-only audits; zero unresolved high/critical findings are mandatory, with no suppressions. See [TEST_RESULTS.md](TEST_RESULTS.md) for actual test evidence.

## Scope and release gate

HTML extraction does not prove content is absent from a rendered page. Not-found/unable results require review. Scripts, computed CSS/layout, interactions, screenshots, destination health, translation quality and accessibility certification are outside this candidate's scope. Known non-content/hidden source DOM is excluded as before.

No deployment or main merge is authorized. The [CI workflow](.github/workflows/copyproof-verification.yml) builds and runs the HTML-only Docker verification target and audits dependencies without publishing an image. See [DEPLOYMENT.md](DEPLOYMENT.md) for build commands and remaining production/host checks. Generated files and secrets are excluded from Git.
