# MVP verification record

Verified in development environment, December 23, 2026.

- TypeScript compilation: pass.
- Node automated tests: 14/14 passed.
- Actual local MCP Streamable HTTP connection via official SDK: pass. Tool discovery, resource read, run_demo_audit, live-audit-disabled error and rejected untrusted browser origin verified.
- Demo fixture report: 9 checks — 5 verified, 3 different, 1 not found, 0 unable.
- Engine tests: Unicode and whitespace normalization, case sensitivity, token boundaries, hidden DOM exclusions, selector ambiguity, block boundaries, link targets, language declarations, thin SPA handling, fetch error handling, input bounds, URL/SSRF restrictions.
- UI DOM test: report renders, filters, search, CSV text export fallback, rerun; no DOM runtime errors.
- Public live fetch: NOT verified. A benign example.com test failed because external DNS/network access is restricted in the development environment. Deploy to a network-enabled host and verify.
- Browser visual and accessibility test: pass in headless Chromium, at 1100, 390 and 320 CSS pixels in both dark and light themes. All six configurations returned zero automated axe-core WCAG 2.0/2.1/2.2 A/AA violations and no incomplete checks. No horizontal overflow or page errors; all 9 demo results, review/verified filters, and search verified. Keyboard focus indicator is solid 2px; minimum measured control height 28px.
- Palette contrast: automated contrast test passes in both themes. Main body text exceeds 17:1; tested text pairs exceed 4.5:1 and tested control/focus pairs exceed 3:1. Automated checks are not full WCAG conformance certification; manual assistive technology and actual ChatGPT host testing remain outstanding.
- In-ChatGPT / Claude installation: NOT performed; requires a remotely accessible HTTPS endpoint or supported secure tunnel, and account/workspace controls.
- Public submission: NOT performed; package template supplied, actual deployment URL and policies required.

No user or client website was fetched in these tests. The package defaults to demo-only. Live mode must be explicitly configured.
