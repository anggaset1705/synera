# SYNERA 0.12.0 — Controlled Quality Gates V2

This release extends the isolated Git/text-file workflow. Existing chats, project
context, and owner-review attestations remain available. No paid QA service is
required for the supported checks; Node is bundled and a supported locally
installed Chrome/Edge is used for static browser checks.

## Owner policy

Commit one synera-quality.json (or docs/synera-quality.json) to the clean source
repository before starting. Enable Project Intelligence and the separate
trusted tests/build/static preview option. Only use trusted project code. The
policy and named owner tests/build script are frozen at the initial Git base.

Example:

```json
{
  "schema": 1,
  "assertions": [
    {"op": "exists", "path": "index.html"}
  ],
  "nodeTests": ["tests/site.test.cjs"],
  "nodeBuild": {
    "script": "tools/build.cjs",
    "outputs": ["qa-output/index.html", "qa-output/style.css"]
  },
  "webPreview": {
    "entry": "qa-output/index.html",
    "viewports": [{"width": 375, "height": 667}, {"width": 1280, "height": 800}],
    "selectors": ["main", "h1"],
    "maxLoadMs": 10000,
    "maxAssetBytes": 100000
  },
  "securityScan": true,
  "requiredReviews": []
}
```

- nodeTests: existing committed owner tests, Node TAP. No passing empty, skipped,
  cancelled or todo tests. Each test runs in a fresh bounded candidate copy.
- nodeBuild: existing committed tools/*.js/.cjs/.mjs, explicit consent, 60 second
  timeout, exact list of generated qa-output/ files (maximum 20). No implicit
  npm install, shell, remote access or dependencies added by SYNERA. The copy
  must have no qa-output/ at baseline. The script must not alter tracked input
  files or create undeclared output files. Declared generated files are retained
  separately with SHA-256 evidence.
- webPreview: actual headless Chromium render of local static HTML with a new
  profile; scripts, frames, external resources, and form submission blocked by
  preview policy. Only supported local static asset types are served. Up to four
  declared viewport sizes, visible selectors, horizontal overflow, broken
  images, and screenshot dimensions checked. PNG artifacts retained with hash.
  This is not a visual aesthetic score, interactive SPA test, or screenshot
  baseline comparison.
- maxLoadMs: actual local navigation load-event duration threshold. Not
  production latency, Lighthouse, or Core Web Vitals.
- maxAssetBytes: total relevant static asset bytes in the preview copy, including
  source and generated artifacts. Not network transfer size.
- securityScan: secret heuristic across all tracked and generated output text
  files; unreadable, protected, oversized, binary, or non-UTF-8 files are
  coverage gaps and fail the strict scan. This is not vulnerability/CVE or
  dynamic security testing. For unsupported file types use an appropriate
  independent security test/attestation; do not claim the strict scan passed.
- requiredReviews: categories requiring separate exact-head owner PASS/FAIL
  attestations. Automated checks do not silently waive those requirements.

Node permission restrictions and a bounded copy reduce risks but are not a
complete OS or network sandbox. Do not run untrusted scripts. Node test/build
copies have no inherited application secret environment variables. Static
preview uses restrictive CSP and CDP request interception, not an OS sandbox.

## Review and local delivery

1. All configured final gates must pass at the exact integrated revision.
   Failing gates roll back the affected managed batch and block review.
2. An independent reviewer must read all changed files and pass that revision.
3. Required manual attestations must be present and pass; publish a new local
   review branch with explicit owner confirmation. No automatic push or merge.
4. Use Apply reviewed revision to fast-forward the same source branch only if
   its head still matches the original base and the checkout is clean. Close
   other external Git processes first. An interrupted delivery is journaled
   and must be inspected; no automatic retry. Git operations outside SYNERA
   are not exclusively locked by this software.
5. Rollback delivery requires another explicit confirmation, exact current
   reviewed head, clean checkout, and unchanged review branch. It adds a new
   commit restoring the original tree; it does not erase history or force reset.
   If there are subsequent commits or edits, automatic rollback is refused.
   No push or deployment is performed.

Evidence is stored per run in managed quality-evidence-* directories, never
copied to project source. Build and screenshot evidence hashes are rechecked
before review-branch approval and apply. Unsupported checks remain unverified;
full production security, interactive browser, load and platform-specific
build testing need corresponding adapters. Existing projects without advanced
policy retain their configured earlier quality checks.

## Source-code transport
For a single write of source code, the isolated worker may use a nonce-bound SYNERA-WRITE header, exact raw file content, and matching SYNERA-END footer. This avoids JSON escaping of HTML and other quoted source text. The header identifies the relative path and expected prior hash (or NEW); all normal file and receipt checks still apply. A newline immediately before the footer separates the payload. Malformed/stale/ambiguous frames are rejected. A confirmed malformed JSON reply can receive one corrective prompt with a new nonce; unconfirmed sends cannot be replayed.
