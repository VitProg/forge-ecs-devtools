# Release procedure

## Distribution

ForgeECS DevTools is distributed free through [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases). Install the Chrome extension with **Load unpacked** and the adapter from the matching `.tgz`. Neither npm authentication nor a paid Chrome Web Store publisher account is required.

Release **0.1.2** includes responsive panes, searchable filters, stable foldouts and installation/usage guides in [English](guide.md), [Russian](guide.ru.md) and [Spanish](guide.es.md). The [screenshots](images/README.md) show public Preview fixture data with the official logo. Main-site guides are listed under optional packages: [English](https://forge-ecs.vikbite.eu/devtools), [Russian](https://forge-ecs.vikbite.eu/ru/devtools), [Spanish](https://forge-ecs.vikbite.eu/es/devtools).

**Core publication is independent.** The former core 0.5.1 release was removed at the owner's request. Do not recreate it or publish core as part of DevTools releases. Core 0.5.0 supports the labelled fallback. Native features use a source build exposing the required public APIs; CI pins the source revision. Source metadata does not prove registry availability.

## Build and validate

Use Node 24 and the committed lockfile. Build the matching core checkout first, then run in this repository:

```sh
npm ci --ignore-scripts
npm run use:core -- /path/to/forge-ecs
npm run check
npm run package:extension
```

The check runs type checks, builds, runtime/DOM tests, Vite/esbuild/webpack production-exclusion checks and a fresh packed consumer. Load `dist/chrome` unpacked for the Chrome walkthrough. Confirm matching manifest/package versions and review the release artifacts.

## GitHub release

1. Update DevTools workspace/package/fixture versions, extension manifest and lockfile together. Do not change core versions.
2. Verify guides, localized links, screenshots, source revision and clean working tree.
3. Tag the tested DevTools commit and publish a GitHub Release with `dist/forge-ecs-devtools-chrome.zip` and **only** `dist/tarballs/forge-ecs-devtools-<version>.tgz`.
4. Do not upload a core tarball produced by local consumer checks. Explain core capabilities and reference the full installation guides.
5. Verify public downloads, archive paths and checksums. Unpacked users update manually and press **Reload** in Chrome before reopening DevTools.

The ZIP root contains `manifest.json`, HTML, assets and icons. GitHub's generated source-code archives are not installable extension packages. No CRX signing step is needed.

## Optional future channels

The adapter has not been published to npm. A future registry release requires an authenticated publisher with scope permission and the appropriate 2FA/trusted-publishing setup. Do not infer publication from a local tarball test.

Chrome Web Store is not part of this release. Its publisher registration, fee and review can be considered separately later. [Listing copy](store-listing.md) and the [privacy policy](privacy.md) remain available for that future process.
