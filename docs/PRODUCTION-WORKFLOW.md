# SYNERA 0.13.0 — local production release workflow

Scope: opt-in isolated Git projects with JavaScript/Node and static or locally
interactive generated web pages. Muse remains the Master Orchestrator.
Existing workflows are unchanged unless the committed quality policy declares
production. No automatic cloud deployment, Git push, image download or
dependency installation.

## Set up a trusted project

1. Use a clean Git repository and choose Isolated parallel files. Enable Project
   Intelligence and explicit trusted tests/build/browser QA consent.
2. Have a trusted locally installed Linux Docker image with Node 22+ and no
   declared writable volumes. Choose an exact image ID (not a tag):
   `docker image inspect --format '{{.Id}} {{.Os}}' node:24-alpine`.
   SYNERA does not pull missing images. The Docker engine must be local.
3. Commit one synera-quality.json, baseline tests and build script. The policy is
   frozen by source revision and cannot be changed by workers during the run.
4. In the manifest, use the 0.12 quality fields (see QUALITY-GATES-V2.md) and add:

```json
{
  "production": {
    "schema": 1,
    "engine": "docker-node",
    "image": "sha256:REPLACE_WITH_EXACT_LOCAL_IMAGE_ID"
  },
  "requiredReviews": ["functional", "build", "visual", "performance", "security"],
  "webInteraction": {
    "entry": "qa-output/index.html",
    "viewport": {"width": 375, "height": 667},
    "steps": [
      {"op": "fill", "selector": "#name", "value": "SYNERA"},
      {"op": "assert-value", "selector": "#name", "value": "SYNERA"},
      {"op": "click", "selector": "#go"},
      {"op": "assert-text", "selector": "#result", "value": "Hello SYNERA"}
    ]
  }
}
```

Merge these fields into the same schema-1 manifest, not a separate file. Also
provide assertions, nodeTests, nodeBuild with declared qa-output files,
securityScan:true, mobile (<=480px) and desktop (>=1024px) webPreview
viewports, maxLoadMs and maxAssetBytes. The interaction entry must be one of the
declared build outputs; list its JS and other assets as outputs too. 2–20
declarative steps; a production test must perform click/fill then an assertion.
Supported steps: click, fill (normal editable text fields), assert-text (exact
trimmed visible text), assert-value, assert-visible. Only trusted local
generated assets are served; no provider-written test expressions.

## Execution and evidence

The production preflight checks the pinned local Linux image before provider
dispatch. Missing engine/image or missing explicit consent blocks the run;
there is no fallback to host execution. Each owner test/build uses a distinct
ephemeral container, network none, non-root UID 10001, no capabilities, no new
privileges, read-only root, no healthcheck, 512 MiB memory, 1 CPU, 64 PIDs,
bounded tmpfs, read-only bind mount of a disposable copied candidate, and no
Docker socket or application account/profile mount. Node permission restrictions
also apply to the script. Build returns only declared bounded output data;
the original input tree is verified. No arbitrary provider commands.
Container execution is not a guarantee against kernel/engine or malicious
image vulnerabilities. The image must be owner-trusted and maintained. Legacy
non-production QA still uses host Node permission restrictions, not a complete
OS sandbox.

The browser executes declared generated JS in a fresh local Chromium profile
with restrictive CSP and CDP interception. It does not use signed-in browser
profiles, remote services, real API calls, or form submissions. Static QA is
separate and scripts remain disabled there. Actual click/input and assertions
use CDP, an isolated evaluation world, and a screenshot. Local navigation
time and asset size are not production Core Web Vitals or load testing. Browser
network controls are not a complete OS-level sandbox. Do not enable for
untrusted code.

After automated checks and independent reviewer pass, all five external owner
review categories must have PASS attestations for the exact integrated head.
Record actual independent evidence, including relevant real environment/API
testing, dependency/CVE scan, accessibility and production load testing.
SYNERA does NOT automatically verify these external attestations. Missing,
failed, or stale evidence blocks local review-branch publication. Owner
approval writes production-release.json in the managed run, with exact head,
context revision, sandbox image, check results, artifact hashes, review receipt
count and hashed owner evidence descriptions. This is a local integrity
record, not a signed third-party certificate. It does not contain raw test
source or secret values. Apply rechecks the exact release packet, screenshot
and build evidence, source head and clean checkout; tampered evidence blocks
apply. Explicit rollback restores base tree through a new commit. No push or
deploy.

## Remaining adapters

No universal native/mobile/desktop/Python build adapter, dependency fetching,
CVE database, full production infrastructure or remote deployment is provided.
The production mode is not a blanket certification of arbitrary applications.
Only use its local reviewed release after appropriate external validation.
