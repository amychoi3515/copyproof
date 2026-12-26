# Dependency security review: parser migration

Cheerio, cheerio-select, css-select, domutils and htmlparser2 have been removed from the installed tree, together with their cross-major overrides. Pinned jsdom 31.3.0 is now a production dependency; jQuery 4.1.0's slim selector factory and patched css-what 8.1.0 syntax validation preserve legacy selector compatibility without the old DOM dependency chain.

`npm run audit:security` runs full and production-only npm audits. Both currently report zero vulnerabilities; zero unresolved high/critical findings are mandatory, and the command is stricter by failing on any npm finding. No advisories are suppressed or reclassified. Check again for every release: an audit is a current database check, not proof of absence of vulnerabilities.

See [PARSER_SECURITY.md](PARSER_SECURITY.md) for the jsdom evaluation, exact inert configuration, resource bounds, watchdog/heap tests and limits of the security claims. In particular, no independent certification of jsdom 31.3.0 is claimed. Node worker heap bounds are not an absolute RSS or OS sandbox guarantee.

The previous five high package findings were caused by domutils and its parent packages. They are resolved by removing that chain, rather than forcing an incompatible domutils major upgrade or downgrading Cheerio.

This branch keeps experimental Playwright rendering and its mandatory bubblewrap/Seatbelt network controls. The prior Linux Docker run denied namespace creation; migration of the DOM verifier does not resolve that host/runtime limitation. Browser rendering remains experimental and fails closed if isolation cannot start. A separate HTML-only release candidate excludes Playwright and browser acquisition entirely. No branch is merged into main or deployed by this work.

The direct css-what dependency is the patched 8.1.0 release, not the formerly vulnerable 6.x leaf. Its AST validates the legacy pseudo-class set and preserves :matches through its selector hook; a bounded selector hook preserves :icontains. Previously unsupported state pseudo-classes still return unable. No Cheerio DOM dependency or npm override is restored.
