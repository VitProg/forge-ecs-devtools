# Release procedure

## Release status

- Core 0.5.1: [PR #1](https://github.com/VitProg/forge-ecs/pull/1) merged, full CI passed and [GitHub release](https://github.com/VitProg/forge-ecs/releases/tag/v0.5.1) published with the core tarball. The npm trusted-publishing attempt was rejected with registry E404; registry publication still requires account access/configuration.
- DevTools 0.1.0: [GitHub release](https://github.com/VitProg/forge-ecs-devtools/releases/tag/v0.1.0) published with the extension ZIP, adapter tarball and SHA-256 checksums. The dropdown fix and release build passed 36 tests and GitHub CI.
- npm adapter publication: pending authentication for the first publication; local `npm whoami` returned 401.
- Chrome Web Store: not submitted. Icons, [a real fixture screenshot](store-assets/entities-1280x800.png), privacy policy and listing copy are prepared. Google requires reauthentication before upload and submission.
- Website: the [English](https://vitprog.github.io/forge-ecs/devtools), [Russian](https://vitprog.github.io/forge-ecs/ru/devtools) and [Spanish](https://vitprog.github.io/forge-ecs/es/devtools) guides were deployed through the existing GitHub Pages workflow. The separate VPS build is prepared by that workflow; it does not deploy to the custom-domain VPS.

The initial Chrome smoke test was approved by the user. Source releases, registry publication and store approval are separate states. The attached tarballs can be installed directly while registry access is resolved.

## Release status

- Core 0.5.1: [PR #1](https://github.com/VitProg/forge-ecs/pull/1) merged, full CI passed and [GitHub release](https://github.com/VitProg/forge-ecs/releases/tag/v0.5.1) published with a core tarball. The npm trusted-publishing attempt was rejected with registry E404; registry publication still requires account access/configuration.
- DevTools 0.1.0: the dropdown fix passed 36 tests and GitHub CI. ZIP, icons and adapter tarball are prepared for the source release.
- Adapter npm publication: pending authentication for the first publication; local `npm whoami` returned 401.
- Chrome Web Store: not submitted. Google requires reauthentication; a representative real screenshot and listing submission remain to be completed.

The initial Chrome smoke test was approved by the user. Source releases, registry publication and store approval are separate states.

## Versions and artifacts

The intended release is ForgeECS core **0.5.1**, npm adapter **0.1.0**, and Chrome extension **0.1.0**. Verify the actual manifests and the exact source revisions before publishing. The adapter has a peer dependency on core. Full functionality requires the native scan and observer APIs in core 0.5.1.

The extension is distributed as an unsigned ZIP for unpacked testing or Chrome Web Store upload. No custom signing key or CRX signing step is configured. Chrome Web Store distribution is managed by the store.

## Build and verify

Use Node 24 and the committed lockfile. Build and test the core checkout first using its documented package manager commands. From this repository's root

```sh
npm ci
npm run use:core -- /path/to/forge-ecs
npm run check
npm run report
npm run package:extension
```

The check includes type checking, builds, tests, production exclusion and packed-consumer verification. The local core helper links the checkout without updating the lockfile. Ensure its manifest reports 0.5.1. Review `reports/` and inspect the artifacts in `dist/tarballs/` and `dist/forge-ecs-devtools-chrome.zip`. Rebuild after any change. Do not publish from an unverified working tree.

Load `dist/chrome` as an unpacked extension in Chrome's extensions page with Developer mode enabled. Run the development fixture, open DevTools and verify the ForgeECS panel, selection, refresh, capture and settings. See [the Chrome guide](chrome-guide.md). Inspect the ZIP to ensure `manifest.json`, HTML, assets and PNG icons are at the correct paths. The ZIP is intended for store upload, while the directory is used for unpacked loading.

## npm and source releases

Verify npm ownership and authentication with `npm whoami`. Confirm that the version is available and that the published package contents match the tested tarball. Publish core 0.5.1 from the verified core checkout first, then adapter 0.1.0 from its verified tarball. Use the core repository’s configured trusted-publishing workflow where available. A first adapter publication may require an authenticated npm account with permission for the scope. For example, after a dry run

```sh
npm publish ./dist/tarballs/forge-ecs-devtools-0.1.0.tgz --access public --provenance=false --dry-run
npm publish ./dist/tarballs/forge-ecs-devtools-0.1.0.tgz --access public --provenance=false
```

These commands publish externally only when explicitly run by an authorized publisher. Use the organization's configured authentication and 2FA or trusted publishing. Provenance requires a supported CI configuration and is not asserted for a local publish. See [npm publishing](https://docs.npmjs.com/cli/v11/commands/npm-publish/) and [provenance](https://docs.npmjs.com/generating-provenance-statements/).

Tag the verified source revisions and create GitHub releases with the matching artifacts according to repository ownership and release policy. Publish the privacy policy at a stable HTTPS address before submitting to the store.

## Chrome Web Store

1. Sign in to the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/). Register the publisher and complete any required verification and registration payment.
2. Add a new item and upload `dist/forge-ecs-devtools-chrome.zip`. For an update, increment the manifest version and upload the new package to the existing item.
3. Enter the [listing copy](store-listing.md), real screenshots and store icon. Provide the public privacy policy URL, single purpose, permission justification and data-use disclosures. Set distribution preferences and review visibility.
4. Provide reproducible test instructions and submit for review. Review results and publish when approved according to the selected distribution settings.

The store requires a real screenshot and a public policy URL. Publisher login, any fee, review and publication require the account owner's actions. No store approval or publication is implied by a successful local build.

See [Chrome publishing](https://developer.chrome.com/docs/webstore/publish) and [registration](https://developer.chrome.com/docs/webstore/register).
