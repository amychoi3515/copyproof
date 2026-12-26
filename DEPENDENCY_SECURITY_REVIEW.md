# Dependency review and Linux CI

Reviewed December 25, 2026. This public verification branch preserves the existing amychoi3515/copyproof main history and reconciles the updated app with the repository root. Only a separate verification branch is published; main is unchanged and no Render deployment is authorized.

## Changes and advisory disposition

The original npm report contained **nine affected package entries (8 high, 1 moderate)**, representing ten distinct advisories plus propagation through parent packages. Exact npm overrides now select `parse5@8.1.1` and `css-what@8.1.0`; the lockfile includes their integrity hashes. These are deliberately tested cross-major overrides, not an assertion that their consumers' declared semver ranges already include them. Cheerio and its DOM model remain unchanged. Remove/revisit the overrides when compatible upstream releases include the fixes.

| Original npm package finding | Installed before → after | Result |
| --- | --- | --- |
| parse5 | 7.3.0 → 8.1.1 | Fixed: low-surrogate exception advisory |
| parse5-htmlparser2-tree-adapter | 7.1.0 unchanged; parse5 now 8.1.1 | Transitive finding cleared |
| parse5-parser-stream | 7.1.2 unchanged; parse5 now 8.1.1 | Transitive finding cleared |
| css-what | 6.2.2 → 8.1.0 | Fixed: selector parsing recursion, serialization recursion, delimiter escaping |
| domutils | 3.2.2 unchanged | Remaining high finding; patched 4.x is incompatible with Cheerio 1.2.0 |
| cheerio | 1.2.0 unchanged | Remaining high finding propagated from domutils |
| cheerio-select | 2.1.0 unchanged | Remaining high finding propagated from domutils |
| css-select | 5.2.2 unchanged | Remaining high finding propagated from domutils |
| htmlparser2 | 10.1.0 unchanged | Remaining high finding propagated from domutils |

The installed tree now reports **five high package findings, zero moderate/low/critical**, in both full and production-only audits. These five entries represent the **six unresolved domutils advisories**, not five independent fixes left available through `npm audit fix`. No findings are suppressed or reclassified. The production audit exits 1.

Generated audit reports are excluded from Git. Reproduce with `npm audit --json` or `npm audit --omit=dev --json`; GitHub Actions publishes the current full audit as a run artifact.

### Fixed advisories

- [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84): parse5 can throw on consecutive low surrogates; patched in 8.1.1. Regression tests exercise the pair, malformed markup, fragment parsing, cloning and serialization through Cheerio, plus the retained 7.x stream/tree-adapter packages with the overridden parser.
- [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4): css-what structural delimiters can escape a stylesheet selector scope. Copyproof does not emit selectors into stylesheets, but the dependency is patched in 8.1.0 and escaping/rejection behavior is tested.
- [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff): deep selector parsing/serialization recursion. Patched in 8.1.0; tests parse and serialize 10,000 nested pseudo-classes in a child with a hard timeout. The existing 200-character input selector cap remains in place.

### Unresolved domutils advisories

| Advisory | Risk and Copyproof exposure |
| --- | --- |
| [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) | Excessive CPU in removeSubsets; Cheerio selection/find operations can reach this path |
| [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) | Quadratic traversal for deeply nested documents; selection/manipulation can reach this path |
| [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) | Recursive text extraction can overflow; Copyproof extracts text |
| [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) | Recursive element lookup can overflow; selector operations use element traversal |
| [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) | Quadratic position comparisons; node collection/ordering paths may be affected |
| [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) | Feed-media amplification; Copyproof does not call getFeed/parseFeed, but the vulnerable package remains installed |

The upstream [domutils advisory](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) states there is no 3.x fix and Cheerio 1.2.0 does not work with domutils 4. `npm view cheerio version dependencies --json` confirmed 1.2.0 is the published latest and still requires domutils 3.2.2. Forcing domutils 4.x or downgrading Cheerio to npm's suggested 0.22.0 would change/break the current parser/selector contract; neither was done. A compatible upstream release, reviewed backport, or separately qualified parser migration is still required.

Existing size, request, concurrency and browser network limits remain enforced. They **do not eliminate parser CPU/stack risks**, and browser network isolation does not isolate Cheerio's comparison work in the Node service. Production exposure remains blocked on these unresolved findings; passing functional tests is not a security clearance.

## GitHub Actions

[The workflow](.github/workflows/copyproof-verification.yml) belongs at the repository root. It runs on relevant pull requests, pushes to `codex/**`, or manual dispatch. It has read-only repository permissions, immutable action pins, no persisted checkout credentials and no deploy/publish step.

On an Ubuntu 24.04 amd64 runner it:

1. Records Docker/kernel security settings without changing them.
2. Builds the supplied Dockerfile's `verification` target for `linux/amd64`.
3. Runs `npm test` in that image: all engine, MCP, report, parser, JavaScript fixture, SSRF and Linux bubblewrap/raw-socket/Chromium bypass tests. There is no skip, retry without isolation, or fallback.
4. Runs the complete npm audit even after a test failure, and uploads build/test/audit evidence. Pipe failure statuses are preserved. The remaining high findings intentionally fail this audit step.

Docker uses its default seccomp/AppArmor policy, with all outer capabilities dropped and no-new-privileges enabled. The workflow does not grant privileges, share the host network, disable security profiles, change sysctls, or push an image. Its tests use synthetic fixture traffic; there are no live-site credentials or deployment secrets.

## Render and Linux blockers

Docker's [default seccomp profile](https://docs.docker.com/engine/security/seccomp/) restricts namespace creation and mount-related syscalls. Bubblewrap needs user/network/mount/PID namespaces. A normal hosted Docker runner can therefore reject the sandbox even when the image builds. That is a real failed gate: do not add privileged flags, unconfined profiles or host-policy changes just to make CI green. A CI run on one permitted host would still not establish Render's permissions.

[Render documents Docker support](https://render.com/docs/docker), but does not promise the nested namespace permissions required by this implementation. The target Render runtime must pass the same isolation tests; otherwise browser mode remains unavailable. Native Node/HTML/demo compatibility does not establish browser compatibility.

Workflow syntax was checked locally with checksum-verified actionlint 1.7.12. The [GitHub run](https://github.com/amychoi3515/copyproof/actions/runs/51869124989) built the image successfully, executed 34 tests (29 passed, 5 failed, 0 skipped), and reported five high audit findings. Bubblewrap namespace creation was denied; browser isolation and the audit gates remain failed. Generated evidence is attached to that run. See [deployment instructions](DEPLOYMENT.md) and [test results](TEST_RESULTS.md) for the actual outcome. No Render deployment is part of this verification.
