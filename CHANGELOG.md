# Changelog

## 0.2.0

- Breaking: entity labels come from component display metadata; the `entityLabel` world option is removed. Move formatting to the component's `toString` metadata.

- Keep entity and query results compact inside narrow panes, with keyboard navigation and full-label tooltips.
- Add a highlighted, collapsible JSON viewer that preserves expanded paths during refresh.
- Keep snapshot status steady during automatic refresh; show the capture time in a tooltip.
- Add depth-aware 3D outlines and soft outer highlighting through the optional Pixi adapter, with bounds highlighting for unsupported targets.

## 0.1.3

- Add the Scene inspector and opt-in PixiJS 2D/3D and batch inspection through `@forge-ecs/devtools-pixi` 0.1.0.
- Add renderer picking, selection, highlighting, explicit focus and entity navigation with scoped sessions and cleanup.
- Present metadata, transforms and captured values as readable fields. Improve nested inspectors, compact lists and toolbar alignment.
- Add draggable tab scrolling with overflow indicators, keyboard navigation and stable expanded sections during refresh.

## 0.1.2

- Add responsive split panes, searchable descriptor filters, stable foldouts and localized installation guides.
- Improve entity and catalog navigation, pagination and panel accessibility.

## 0.1.1

- Replace the green dashboard theme with compact Chrome DevTools-style light and dark surfaces, toolbars, tabs, tables, property trees and selection states.
- Follow the Chrome DevTools theme in `system` mode, including host theme changes. Standalone preview follows the OS theme; explicit light/dark preferences remain available.
- Keep dropdown nodes stable during polling and preserve all existing inspection and capture behavior.

## 0.1.0

Initial adapter and Chrome panel release, including entities, queries, resources, state, events and system diagnostics. Fix dropdowns closing during automatic refresh.
