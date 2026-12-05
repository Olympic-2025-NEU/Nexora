# Release procedure — `v0.1.0` (PoF-3)

Owner-only steps. Do **not** invent timestamps or claim the GitHub Release exists before it is created.

Product semver SoT: root [`package.json`](../../package.json) `"version": "0.1.0"`.  
Git tag: **`v0.1.0`** (no `v0.13.0-contest` / `contest-2026-p13` aliases).

## Preconditions

1. Contest-alignment / release-prep PR merged into **`main`**.
2. Working tree clean on `main` at the release commit.
3. `npm run check:spdx` and `npm run check:licenses` PASS on that commit.
4. Rights to push tags and create GitHub Releases on [Olympic-NEU/Nexora](https://github.com/Olympic-NEU/Nexora).

## Steps (after merge to `main`)

```bash
git checkout main
git pull origin main

npm ci
npm run check:spdx
npm run check:licenses
npm run prep:release-archive
# → dist/release/nexora-0.1.0-<shortsha>.tar.gz
# → dist/release/nexora-0.1.0-<shortsha>.tar.gz.sha256
# → dist/release/nexora-0.1.0-<shortsha>.meta.json

git tag -a v0.1.0 -m "Nexora v0.1.0 — OLP PMNM 2026 contest release"
git push origin v0.1.0

gh release create v0.1.0 \
  dist/release/nexora-0.1.0-*.tar.gz \
  dist/release/nexora-0.1.0-*.tar.gz.sha256 \
  --title "v0.1.0" \
  --notes-file CHANGELOG.md
```

Record in [`checklist.md`](./checklist.md) §B/D:

| Field | Value |
| --- | --- |
| Tag | `v0.1.0` |
| Release URL | _paste after create_ |
| Archive sha256 | _from `.sha256` file_ |
| Tag timestamp (UTC) | _from GitHub / `git show v0.1.0`_ |

## Clone for judges / AC-13

```bash
git clone --branch v0.1.0 https://github.com/Olympic-NEU/Nexora.git Nexora-clean
```

See root README and [`deploy/README.md`](../../deploy/README.md).

## Non-claims

- Creating this doc ≠ release published.
- Pushing commits to `develop` without tag ≠ PoF-3 satisfied.
- Archive from a feature branch is only a dry-run; release archive must match the tagged `main` SHA.
