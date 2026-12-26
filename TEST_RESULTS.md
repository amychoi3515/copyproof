# Copyproof 0.2.0 verification

The updated app is published only to a separate verification branch based on the existing v0.1.1 GitHub main history. No merge or Render deployment is authorized.

## Prior local results

- Node 24.16.0 / macOS arm64 clean-install suite: 34 passed, 0 failed, 0 skipped, including actual JavaScript fixture rendering and OS network isolation.
- Node 22.22.2 engine/parser compatibility: 14 passed.
- Advisory regression tests cover consecutive low surrogates, deeply nested CSS selectors, delimiter escaping, and the retained stream/tree adapter with the patched parser.
- Demo remains 5 verified, 3 different, 1 not found, 0 unable. MCP and monochrome report regressions pass.
- Full and production-only npm audits report five high domutils-related package findings, down from nine. Audits correctly exit nonzero; see [dependency review](DEPENDENCY_SECURITY_REVIEW.md).

## GitHub Linux verification

The root [workflow](.github/workflows/copyproof-verification.yml) builds the Docker verification target, runs all tests under Linux, then runs the full audit and uploads logs. A namespace denial or unresolved audit finding fails CI; security controls are not relaxed.

Run: [GitHub Actions 51869124989](https://github.com/amychoi3515/copyproof/actions/runs/51869124989), completed December 26, 2026 UTC for source commit `822ae4f74f89dda3705a00841ab8e3a9c7b78138`.

| Gate | Actual Linux result |
| --- | --- |
| Docker verification image | Built successfully for linux/amd64 |
| Full suite | 34 executed: 29 passed, 5 failed, 0 skipped |
| Browser fixtures | Three positive render/CDN/redirect tests failed because OS isolation could not start |
| Raw-socket/Chromium isolation | Both tests failed: the runtime denied bubblewrap namespace creation |
| npm audit | Failed: five high findings, zero moderate/low/critical; all from domutils and affected parents |
| Evidence upload | Successful: `copyproof-linux-verification-51869124989-1` artifact |
| Overall conclusion | Failure; browser release remains blocked |

Bubblewrap 0.12.0 reported: "No permissions to create a new namespace". Docker reported built-in seccomp and AppArmor protection. This establishes a namespace-permission blocker in this test runtime; it does not establish which individual host/container policy caused the denial. No security profiles, privileges or host settings were relaxed, and there was no ordinary-browser fallback.

The five failures were the positive JS fixture, authorized CDN, subresource redirect, raw TCP/UDP isolation, and direct Chromium loopback-sentinel tests. Other tests expecting blocked/unable outcomes can pass even when sandbox startup is unavailable; they are not evidence that a browser rendered successfully. The positive and direct isolation failures keep the gate closed.

Generated build, runtime, test and audit evidence is attached to the run rather than committed to the repository. This result does not prove Render browser compatibility. Render must permit the mandatory namespaces and pass the same suite before browser mode can be enabled; no Render deployment was attempted.

## Publication checks

Secrets and generated artifacts are excluded: no .env, credentials, node_modules, dist, browser cache, local QA screenshots/logs, ZIPs, or submission output. package-lock.json is intentionally included for reproducible dependency installation. Gitleaks 8.30.1 found no leaks in the complete publication directory or the existing upstream commit history before publication. A separate filename/content review found no credentials, private-key files, machine-specific paths or generated artifacts in the upload candidate.
