# Parser migration verification

The jsdom migration preserves the existing HTML/MCP/report contract and keeps browser acquisition on this experimental branch. The original published browser branch is unchanged.

Security parser tests pass: inert scripts/handlers/resources, surrogate and malformed-HTML behavior, positional selector compatibility, duplicate-ID ambiguity, byte/node/template/depth caps, deadline termination, parent event-loop responsiveness, capacity recovery, worker OOM/crash containment and refusal of host heap overrides.

Full and production-only npm audits report zero vulnerabilities. The complete experimental suite and the separate HTML-only release candidate are tested independently; final counts and CI links will be recorded after those runs.

Generated logs, caches, screenshots, browser downloads and build output are excluded from Git. No secrets, main merge or Render deployment are included.
