# HTML-only dependency security gate

Cheerio, cheerio-select, css-select, domutils and htmlparser2 are removed, together with their cross-major overrides. The previous five high npm package findings are resolved by removing that dependency chain. Playwright/playwright-core are also absent from this HTML-only release candidate; browser acquisition is preserved separately on the experimental branch.

The maintained parser is pinned jsdom 31.3.0 with jQuery 4.1.0's slim selector factory and patched css-what 8.1.0 syntax validation for legacy compatibility. Both full and production-only npm audits currently report zero vulnerabilities. `npm run audit:security` reruns both and fails on any npm finding: no ignored advisory, accepted high/critical finding, forced downgrade or severity exception is present. A future high/critical finding blocks the release.

See [PARSER_SECURITY.md](PARSER_SECURITY.md) for the application-specific audit, inert configuration and independently enforced bounds. No independent certification of jsdom 31.3.0 is claimed; a zero npm result and targeted review do not prove absence of vulnerabilities. jsdom's upstream performance threat model is why the verifier uses disposable workers, heap bounds and a hard parent watchdog.

The [actual GitHub Docker run](https://github.com/amychoi3515/copyproof/actions/runs/51872575073) passed all 32 tests and both audits with zero vulnerabilities. Actual local and GitHub results are recorded in TEST_RESULTS.md. The release workflow has no deployment, merge, image-push or production-secret step.

The direct css-what dependency is the patched 8.1.0 release, not the formerly vulnerable 6.x leaf. Its AST validates the legacy pseudo-class set and preserves :matches through its selector hook; a bounded selector hook preserves :icontains. Previously unsupported state pseudo-classes still return unable. No Cheerio DOM dependency or npm override is restored.
