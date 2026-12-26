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

The first remote run is pending. Actual outcome and run link will be recorded after completion. A successful Docker image build alone does not verify browser isolation or Render compatibility.

## Publication checks

Secrets and generated artifacts are excluded: no .env, credentials, node_modules, dist, browser cache, local QA screenshots/logs, ZIPs, or submission output. package-lock.json is intentionally included for reproducible dependency installation. Gitleaks 8.30.1 found no leaks in the complete publication directory or the existing upstream commit history before publication. A separate filename/content review found no credentials, private-key files, machine-specific paths or generated artifacts in the upload candidate.
