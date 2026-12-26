> For the Supabase/domain-authorization feature branch, see [DOMAIN_AUTH_TEST_RESULTS.md](DOMAIN_AUTH_TEST_RESULTS.md): 50 Linux tests, both zero-finding audits and final runtime smoke passed. The results below describe the unchanged base HTML release candidate.

# HTML-only release candidate verification

Version 0.2.1-rc.1, derived on a separate release branch from the jsdom parser migration. The original browser experimental branch remains intact. No main merge or Render deployment is authorized.

The regression suite retains HTML comparison, normalization, selector uniqueness, links/base/locale checks, SSRF/DNS-pinned fetching, MCP tools/resources, demo totals and monochrome report interactions. Browser-mode tests are retained on the experimental branch; this candidate instead verifies explicit browser rejection in the schema/MCP/report, even with the old enable environment flag set.

Parser security tests cover inert infinite-loop scripts, handlers and HTTP/file references; a zero-hit HTTP sentinel; malformed HTML and surrogate pairs; selector compatibility and duplicate IDs; byte/node/template/depth caps; watchdog termination, event-loop responsiveness, concurrency recovery, worker heap exhaustion/crash and host heap-override rejection.

A migration-only differential check matched the old verifier on 105 comparisons of status, observed value, evidence and notes. The demo still expects 5 pass, 3 discrepancy, 1 not found, 0 unable.

Local clean dependency installation and the complete Node 24.16.0/macOS suite passed: **32 passed, 0 failed, 0 skipped**. Full and production-only npm audits both report **zero vulnerabilities** (zero high/critical). The release workflow was validated with actionlint 1.7.12.

GitHub run: [51874501929](https://github.com/amychoi3515/copyproof/actions/runs/51874501929), source commit `d7d833974ede026ecb848e9b5970c06c2f0e1f1a`, completed successfully December 26, 2026 UTC.

| Gate | Actual result |
| --- | --- |
| Linux/amd64 Docker verification image | Build passed |
| Linux complete suite | 32 passed, 0 failed, 0 skipped |
| Full npm audit | 0 vulnerabilities |
| Production-only npm audit | 0 vulnerabilities |
| Node 22.22.2 focused engine/parser compatibility | 19 passed, 0 failed |
| Artifact upload | Successful: copyproof-linux-verification-51874501929-1 |

The Linux tests ran with Docker's default security policies, dropped capabilities/no-new-privileges, 512 MiB memory, 2 CPUs and a 128-PID limit. All parser watchdog, heap-exhaustion, crash-recovery, script/resource disabling and limit tests passed without skipped probes or raised limits.

Node 22's first local check and the experimental full local run encountered strict-deadline failures under simultaneous browser/CPU load; the final experimental sequential suite passed 39/39 and the Node 22 focused recheck passed 19/19 without changing deadlines. Complex pages or overloaded hosts can correctly return unable. A warm, small-fixture regression pass is not a guarantee that every page fits these limits.

Generated logs/artifacts are excluded from Git. No main merge, Render deployment or GitHub release publication occurred. This verifies the HTML-only container; it does not validate experimental browser isolation or constitute an actual Render test.

The expanded 33-selector differential corpus also preserves :icontains and :matches and the old unsupported-selector outcomes. Together with the original corpus, 105 comparisons match the prior verifier's status, observed value, evidence and note. The complete compatibility follow-up passed the current 32-test Docker run and both audits.
