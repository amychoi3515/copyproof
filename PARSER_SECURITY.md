# Inert HTML parser security review

## Choice and review scope

The verifier now uses pinned jsdom 31.3.0 instead of Cheerio. jsdom has active releases, a public security policy and a maintained HTML/DOM implementation backed by parse5. Its current dependency tree is checked with full and production-only npm audits. jQuery 4.1.0's slim factory supplies legacy selector compatibility (including positional selectors and :icontains); only its selector API is used. Patched css-what 8.1.0 validates the previous supported pseudo-class set and preserves :matches through its selector hook. Standard CSS uses exhaustive native selection first, so duplicate IDs remain ambiguous instead of accidentally selecting the first match.

Sources: [jsdom releases](https://github.com/jsdom/jsdom/releases), [security policy](https://github.com/jsdom/jsdom/security), [configuration](https://github.com/jsdom/jsdom#executing-scripts). An independent review located for [jsdom 27.4.0](https://github.com/LeakIX/audit-dependencies/blob/main/javascript/jsdom/v27.4.0.md) is for an older version. This release does not claim independent certification of jsdom 31.3.0. The review here is an application-specific configuration, dependency and regression audit, not proof that no vulnerabilities exist.

jsdom's maintainers do not classify all performance/ReDoS hazards as security bugs. Accordingly, the application enforces limits outside the parser; npm audit alone is insufficient protection.

## Fixed configuration

Fetched HTML is passed only to `new JSDOM(html, fixedOptions)`, never fromURL/fromFile. `runScripts` and `resources` are explicitly undefined: jsdom's inert defaults, not "dangerously", "outside-only" or "usable". No caller can supply parser options. Event handlers and inline/external scripts are not executed, and stylesheets, images, frames, imports and file resources are not loaded. Window fetch, XMLHttpRequest and WebSocket entry points are disabled as additional defense. No eval, DOM insertion or jQuery AJAX API is invoked on page content. Only source attributes and text are compared. The DOM is closed after each page.

This inert configuration applies to parsing a browser snapshot too. Experimental Playwright page execution remains a separate, explicitly chosen acquisition mode with unchanged OS network isolation; jsdom never executes its scripts again.

## Enforced limits

Every production verification call runs in a disposable worker; the main HTTP/MCP event loop imports no DOM implementation. One page is parsed once for all its checks. The parent terminates a stalled worker after 2,000 ms, including startup, parsing and all selector/text work. Timeout, worker crash/OOM, incomplete output and capacity exhaustion return unable with no observed value or partial-page passes.

Limits: 1,000,000 UTF-8 input bytes, 20,000 DOM nodes (including text/comments/template content), depth 128, 20 checks, 200 characters per selector, and at most two parser workers per process. DOM counts are checked iteratively before selector/cleanup/text operations. The byte limit is checked before creating a worker. Workers request 128 MiB old-generation, 16 MiB young-generation and 4 MiB stack limits, have an empty environment, and do not inherit preload/CLI arguments. Host heap flags that can override worker constraints are rejected. Workers are terminated and their capacity released on every completion/failure.

V8 resourceLimits constrain the JavaScript engine, not total process RSS, native allocations or ArrayBuffers. This is not a filesystem or OS process sandbox. Inert HTML cannot run code, input/output sizes are bounded, and hosting memory/CPU quotas are still required. Highly complex but legitimate pages may return unable instead of blocking the server.

## Regression and release gates

Existing normalization, literal/token-aware text, exact selector uniqueness, links/base resolution, language, hidden content, demo totals, MCP transport and monochrome report tests are retained. New tests exercise malformed HTML, surrogate pairs, selector compatibility, duplicate IDs, inline infinite-loop scripts, handlers, HTTP/file references, a zero-hit HTTP sentinel, byte/node/template/depth rejection, stalled workers, heap exhaustion, crash recovery and parser concurrency.

`npm run audit:security` runs full and production-only audits and fails on any unresolved npm finding (stricter than the required zero high/critical findings). No advisory is ignored, downgraded or accepted. Current audit and test results are in TEST_RESULTS.md. No branch is deployed or merged by these checks.
