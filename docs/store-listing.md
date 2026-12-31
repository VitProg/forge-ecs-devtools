# Chrome Web Store listing

## Listing copy

**Name**

ForgeECS DevTools

**Summary**

Inspect ForgeECS worlds, entities, state and diagnostics in Chrome DevTools.

**Description**

ForgeECS DevTools adds a read-only inspection panel to Chrome DevTools for applications using the ForgeECS development adapter.

Browse registered worlds and descriptor catalogs, filter entities, inspect numeric and Multi components, and navigate relations. Build and save queries, inspect registered resources and state, and review bounded event and state logs. Optional system profiling measures explicitly wrapped calls.

The application must expose the development adapter. Data is read locally from the inspected page. Recording and profiling are opt-in. The extension stores interface preferences and query presets locally and has no analytics or backend.

**Language**

English

**Suggested category**

Productivity

## Privacy practices

**Single purpose**

Inspect and diagnose ForgeECS applications through their explicitly registered development adapter.

**Storage permission justification**

The storage permission saves panel preferences, user-entered frame URLs and saved query presets in Chrome local extension storage.

The panel reads the inspected page through the Chrome DevTools inspectedWindow API. The manifest requests no host permissions or content scripts. Review the current code and privacy policy when completing the dashboard's data-use declarations. Declare the inspected application data accurately even though processing is local. Complete the applicable limited-use certifications only after verifying them.

**Privacy policy**

Publish [the privacy policy](privacy.md) at a publicly accessible HTTPS URL and enter that URL in the dashboard. Confirm the contact link works before submission.

## Assets and review

The extension includes PNG icons at 16, 32, 48 and 128 pixels in `apps/chrome/public/icons`. Use the 128-pixel PNG as the store icon. The 1280×800 Entities screenshots show [dark](store-assets/entities-dark-1280x800.png) and [light](store-assets/entities-light-1280x800.png) themes in Chrome using the panel's explicitly labelled Preview fixture. [Capture details](store-assets/README.md) describe the setup and the original 0.1.0 live-fixture capture. Optional promotional tiles are 440×280 and 1400×560.

Follow the current [listing requirements](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [image guidance](https://developer.chrome.com/docs/webstore/images), and [privacy fields guidance](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy). A publisher account, verified contact details and any applicable registration fee are handled by the publisher. Review approval is not guaranteed.
