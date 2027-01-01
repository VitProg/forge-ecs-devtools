# Changelog

## 0.2.0 — 2027-01-01

- Breaking: remove the world-level `entityLabel` option. Entity names are resolved from component-owned `toString` display metadata; migrate custom formatters to the component definition.
- Keep entity and query results compact in narrow list panes, with keyboard navigation and tooltips for full labels.
- Add a locally bundled, highlighted and collapsible Raw data viewer. Expanded JSON paths survive automatic refresh; copying retains the original JSON.
- Keep the auto-refresh snapshot indicator steady and show the capture time in its tooltip.
- Include third-party license notices in the Chrome extension archive.

Install the matching Chrome extension ZIP from this release and reload the unpacked extension. The optional Pixi adapter is released separately as `@forge-ecs/devtools-pixi` 0.2.0. No core package is published by this release.
