# HTML-only release candidate verification

Version 0.2.1-rc.1, derived on a separate release branch from the jsdom parser migration. The original browser experimental branch remains intact. No main merge or Render deployment is authorized.

The regression suite retains HTML comparison, normalization, selector uniqueness, links/base/locale checks, SSRF/DNS-pinned fetching, MCP tools/resources, demo totals and monochrome report interactions. Browser-mode tests are retained on the experimental branch; this candidate instead verifies explicit browser rejection in the schema/MCP/report, even with the old enable environment flag set.

Parser security tests cover inert infinite-loop scripts, handlers and HTTP/file references; a zero-hit HTTP sentinel; malformed HTML and surrogate pairs; selector compatibility and duplicate IDs; byte/node/template/depth caps; watchdog termination, event-loop responsiveness, concurrency recovery, worker heap exhaustion/crash and host heap-override rejection.

A migration-only differential check matched the old verifier on 63 comparisons of status, observed value, evidence and notes. The demo still expects 5 pass, 3 discrepancy, 1 not found, 0 unable.

Local clean dependency installation and the complete Node 24.16.0/macOS suite passed: **32 passed, 0 failed, 0 skipped**. Full and production-only npm audits both report **zero vulnerabilities** (zero high/critical). The release workflow was validated with actionlint 1.7.12.

The GitHub Docker verification run is pending. Its actual result and the Node 22 compatibility result will be recorded after completion. Generated logs/artifacts are excluded from Git. No main merge, Render deployment or GitHub release publication is part of this candidate.
