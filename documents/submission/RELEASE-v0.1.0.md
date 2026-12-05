# Release procedure — `v0.1.0` (PoF-3)

**Status (verified 2026-12-05):** GitHub Release **published** — https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0  
Tag commit: `ad7cb026cd9360b3ce66cfde0a5152b86e3ef09f` · publishedAt: `2026-12-05T09:45:35Z`.  
Custom uploaded assets: none yet (GitHub provides Source code tar.gz/zip from the tag).

The source package was prepared locally from the published tag (not from `develop`):

| File | SHA-256 |
| --- | --- |
| `nexora-0.1.0-ad7cb026cd93.tar.gz` | `b6aaa64a687817b2ed6d5a0c83373ca6c77f4096872f6eae1ed38128a91bdab8` |

The matching `.sha256` file is under ignored `dist/release/`. These files are **not yet attached** to GitHub Release; a maintainer with release access must upload them. Regenerate from `v0.1.0` if the local files are unavailable.

Product semver SoT: root [`package.json`](../../package.json) `"version": "0.1.0"`.  
Git tag: **`v0.1.0`**.

## Current release

The public `v0.1.0` tag and GitHub Release already exist. **Do not recreate or move this tag** to include later `develop` changes. Those changes require a new version and release after review.

To verify the published source from a clean checkout:

```bash
git clone --branch v0.1.0 https://github.com/Olympic-NEU/Nexora.git Nexora-clean
cd Nexora-clean
npm ci
npm run check:spdx
npm run check:licenses
```

Record in [`checklist.md`](./checklist.md) §B/D:

| Field | Value |
| --- | --- |
| Tag | `v0.1.0` |
| Release URL | https://github.com/Olympic-NEU/Nexora/releases/tag/v0.1.0 |
| Archive sha256 | `b6aaa64a687817b2ed6d5a0c83373ca6c77f4096872f6eae1ed38128a91bdab8` (prepared locally; upload pending) |
| GitHub Release publication (UTC) | `2026-12-05T09:45:35Z` (not a tag timestamp) |

### Optional: attach custom source archive

From the clean checkout of `v0.1.0` above, run `npm run prep:release-archive`. After checking the generated archive and checksum, an owner with GitHub release access can upload the two exact files using `gh release upload v0.1.0 <archive.tar.gz> <archive.tar.gz.sha256>`. Record the SHA-256 in [`checklist.md`](./checklist.md). This is optional for the PDF rubric because GitHub already provides the tagged source in `.tar.gz` format.

## Clone for judges / AC-13

```bash
git clone --branch v0.1.0 https://github.com/Olympic-NEU/Nexora.git Nexora-clean
```

See root README and [`deploy/README.md`](../../deploy/README.md).

## Non-claims

- Later commits on `develop` are not part of the published `v0.1.0` source.
- The custom release archive must be generated from the published tag, not the current `develop` HEAD.
