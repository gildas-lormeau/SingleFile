# Releasing NB Clipper

The **Release NB Clipper** workflow builds `master` (MV2) and `mv3-port` (MV3) and publishes one GitHub release containing both ZIPs and `SHA256SUMS.txt`.

## One-time setup

1. Merge `.github/workflows/release.yml`, `scripts/release-version.cjs`, and `tests/release-version.test.cjs` into the default branch (`master`). These files are only needed on that branch.
2. In repository **Settings → Secrets and variables → Actions → Variables**, add `NORMANDY_BACKEND_URL`, for example `https://normandy-backend.azurewebsites.net/api`. This is public extension configuration, not a login token. The workflow writes it to each build's `.env` and excludes `.env` from the ZIPs.
3. Allow GitHub Actions to write repository contents. The workflow requests `contents: write` using the built-in token; no personal access token is required. Branch and tag rules must permit the workflow's manifest commits and release tags. The workflow does not bypass protections.
4. Push or merge extension changes into **both** `master` and `mv3-port` before releasing. The local `.mv3-port` worktree is ignored and is not uploaded with `master`.

## Run a release

Open **Actions → Release NB Clipper → Run workflow**. Run the workflow from `master`.

- Leave **version** empty to increment the final component of the highest version found in the two manifests and existing release tags.
- Enter an explicit version, such as `1.22.99`, to release that version. It may match a current manifest version, but cannot be lower than either branch or reuse an existing release version.
- Browser manifest versions accept one to four numeric components, each at most 65535. Build suffixes such as `+1.0` are invalid. Use `version_name` for a display label if needed.

Both manifests receive the same version. Only manifests that actually change are committed, and only after both builds and ZIP validation succeed. The workflow atomically pushes both branch tips and the `v<version>` and `mv3-v<version>` source tags. The GitHub release is attached to `v<version>` and records both source commit hashes in its notes.

Assets:

- `nb-clipper-mv2-<version>.zip`
- `nb-clipper-mv3-<version>.zip`
- `SHA256SUMS.txt`

The archives are extension packages for manual installation, not browser-store submissions or signed Firefox XPIs. Existing branch manifests and authentication settings are preserved.

## Validation and recovery

Run `node tests/release-version.test.cjs` locally to check version rules.

The workflow installs from lockfiles using `npm ci`, tests the popup when its test file exists, builds using each branch's Rollup configuration, and validates archive integrity, manifest versions, required entry points, and exclusion of `.env` files. It does not use the older shell packaging scripts that update dependencies during a build.

If a protected branch rejects the atomic push, no branch or tag is updated. Resolve the permissions or branch changes before running again. If publishing fails after the tags are pushed, recover the existing tagged release using those exact source commits; do not reuse that version for different source code. Release runs are serialized to prevent simultaneous version updates.
