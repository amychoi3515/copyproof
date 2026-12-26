# Experimental parser migration verification

Version: 0.2.1-experimental.1. This branch replaces Cheerio with inert, bounded jsdom workers while retaining Playwright and every existing browser network control. The original published browser branch is unchanged. The separate HTML-only candidate is [release/v0.2.1-html-rc.1](https://github.com/amychoi3515/copyproof/tree/release/v0.2.1-html-rc.1).

## Actual local results

- Complete Node 24.16.0/macOS suite: **39 passed, 0 failed, 0 skipped**, including positive JavaScript/CDN/redirect rendering, direct OS TCP/UDP and Chromium bypass tests, MCP and report regressions.
- Full and production-only npm audits: **zero vulnerabilities**.
- Differential comparison against the old verifier: **105 matched comparisons** of status, observed value, evidence and notes.
- Parser security checks pass: inert scripts/handlers/resources; malformed HTML/surrogates; positional selectors and duplicate-ID ambiguity; bytes/nodes/template/depth limits; watchdog/event-loop/capacity recovery; worker OOM/crash and host heap-override rejection.
- Earlier local concurrent-load runs hit existing browser/parser deadlines. A focused browser/MCP recheck passed 7/7 and the final complete sequential run passed 39/39 without raising deadlines. Complex pages or overloaded hosts can correctly return unable.

## Linux release distinction

The [HTML-only candidate Docker run](https://github.com/amychoi3515/copyproof/actions/runs/51874501929) passed all 32 tests and full/production zero-finding audits under CPU/memory/PID quotas. Its shared HTML engine/parser checks also passed 19/19 on Node 22.22.2.

This experimental branch retains mandatory bubblewrap namespaces. The earlier browser Linux container denied namespace creation; a parser migration does not remove that runtime requirement. The [current experimental Linux run](https://github.com/amychoi3515/copyproof/actions/runs/51874503068) built successfully and executed all 39 tests: 34 passed, 5 failed, 0 skipped. The positive browser/raw-socket tests failed because bubblewrap was denied namespace creation. Both full and production audits passed with zero vulnerabilities; logs/artifacts were uploaded. This is an environment isolation blocker, not an accepted dependency vulnerability. No ordinary-browser fallback, privileged flag, relaxed host profile or skipped isolation probe is introduced.

Generated logs, browser downloads, build output and credentials are excluded from Git. No main merge, Render deployment or public release publication is performed.

The expanded 33-selector differential corpus also preserves :icontains and :matches and the old unsupported-selector outcomes. Together with the original corpus, 105 comparisons match the prior verifier's status, observed value, evidence and note. The expanded compatibility follow-up passed the current HTML-only Docker run and all experimental non-browser checks.
