# ForgeECS DevTools guide

[Русский](guide.ru.md) · [Español](guide.es.md)

ForgeECS DevTools is a read-only Chrome DevTools panel for inspecting worlds, entities, queries, resources, state, events and systems. It has two parts: a Chrome extension and the optional `@forge-ecs/devtools` development adapter in your application. Installing the extension alone does not expose a world.

The supported free distribution is **GitHub Releases + Load unpacked**. No Chrome Web Store account or payment is needed to install this build. The screenshots below show the actual panel with its explicitly labelled **Preview fixture** data; they illustrate the interface, not a live gameplay recording or Chrome's outer dock.

## 1. Download matching artifacts

Open [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases) and read the selected release's compatibility notes. Download these files from **Assets**:

| File | Purpose |
| --- | --- |
| `forge-ecs-devtools-chrome.zip` | Chrome extension |
| `forge-ecs-devtools-<version>.tgz` | Application adapter |

Use the extension and adapter from the same release. The automatically generated **Source code** ZIP is the source repository and is not the installable extension. npm registry installation is not required: install the downloaded adapter tarball directly. Keep your application's chosen core version; installing DevTools does not require publishing or automatically upgrading core.

Core 0.5.0 supports the labelled public-query fallback and application marks. Bounded native scans and exact event-send/state-dispatch capture require a core build exposing the optional public diagnostic APIs described in [core integration](core-integration.md). Check capabilities rather than assuming a source version is available in npm. The previous core 0.5.1 GitHub release is not an installation source.

## 2. Install the Chrome extension

1. Extract the extension ZIP into a permanent local folder, for example `tools/forge-ecs-devtools`.
2. Find the folder that directly contains `manifest.json`, `devtools.html`, `panel.html`, `assets` and `icons`. Choose this folder, not the ZIP and not an outer folder containing another directory.
3. Enter `chrome://extensions` in Chrome's address bar.
4. Turn on **Developer mode**, click **Load unpacked**, and select that folder.
5. Confirm that **ForgeECS DevTools** appears without an installation error. Keep the extracted folder in place while the extension is installed.

This is an unpacked installation. Chrome Web Store automatic updates do not apply. If a browser administrator blocks Developer mode, ask the administrator to permit the extension; the ZIP does not override managed browser policy.

## 3. Install and register the adapter

Run this in your application's root, substituting the actual downloaded file path:

```sh
npm install --save-dev ./forge-ecs-devtools-0.1.2.tgz
```

Register your existing world and the definitions you want to inspect. Use a compile-time development guard around the dynamic import and registration. The following Vite helper accepts the world from its owner and returns a cleanup function; it does not dispose the application world.

```ts
import type { World } from '@forge-ecs/core';

export function connectDevelopmentTools(world: World) {
    let disposed = false;
    let connection: { dispose(): void } | undefined;

    if (import.meta.env.DEV && typeof window !== 'undefined') {
        void import('@forge-ecs/devtools').then(({ attachDevtools }) => {
            if (disposed) return;
            connection = attachDevtools({
                enabled: true,
                worlds: [{
                    world,
                    label: 'Game',
                    observeCore: true,
                    // Add your definitions, for example:
                    // descriptors: [{ id: 'position', definition: Position }],
                }],
            });
        }).catch(console.error);
    }

    const dispose = () => {
        disposed = true;
        connection?.dispose();
    };
    import.meta.hot?.dispose(dispose);
    return dispose;
}
```

Call `connectDevelopmentTools(world)` from the module that creates the world. Invoke its returned cleanup before destroying or replacing that world. The `disposed` check prevents a pending import from attaching after teardown. HMR cleanup is registered with the owning module.

Add stable IDs for components, tags, numeric/Multi definitions and relations under `descriptors`; register `resources`, `states`, `events` and `systems` separately. Empty catalogs produce empty corresponding views. Registration does not automatically discover private core storage. See [the complete integration example on the main site](https://forge-ecs.vikbite.eu/devtools) and [the adapter contract](../packages/devtools/CONTRACT.md) for projectors, aliases, providers and profiling.

## 4. Open your application

1. Start the application's **development** server and open its page in Chrome.
2. Open DevTools with F12 or Ctrl+Shift+I; on macOS use Cmd+Option+I.
3. Select **ForgeECS**. If hidden, open the DevTools tab overflow menu `»`. If installed while DevTools was already open, close and reopen DevTools.
4. Leave **Frame** on **Main frame**, then choose your registered **World**.
5. Set **Auto** to the desired refresh interval, or use **Off** and the refresh icon. Selector and icon tooltips explain controls when compact layouts hide labels.

At widths of 620px and above, list and details panes sit side by side, use their own scrollbars and fill the available height. Drag the divider to adjust their widths. On narrower panels, selecting an item opens its details; **Back to list** returns to the list. Component sections start open and retain manual open/closed state while the same selection refreshes.

## 5. Inspect data

### Worlds / Stats

Review registered worlds, descriptor kinds and available counts. The refresh icon next to a count explicitly calculates it; **Exact** and the source describe the result. Search icons open **Entities** with the corresponding type filter, and copy icons copy names. Unknown or unsupported metrics stay labelled instead of being inferred.

### Entities

Use **Filters** to choose **all**, **none** or **any** conditions. **All** requires every chosen type, **None** excludes chosen types, and a non-empty **Any** requires at least one. Click **Add component**, **Add tag** or **Add relation**, then search by name, ID or kind. Selected conditions appear as removable chips. The picker excludes selected types and displays at most 50 matches; refine the search when the catalog is large. These buttons add query conditions, not components to the game.

![Entities: a long list and a separate numeric, tag and Multi inspector](images/entities-dark.png)

Use **Columns** to change the displayed composition. Select a row to inspect numeric fields, objects, Multi records and relation targets. **Pin** keeps the selected inspection target while you navigate; back/forward controls revisit selection history. Relation navigation and graph views are bounded. Multi indices belong to a snapshot and can change when records move; an application revision can make paging safer. Deleting an entity makes its old handle stale even if its numeric slot is reused.

### Queries

Choose an operator, add searchable type conditions, then click **Run query**. Logical groups and relation operators support more detailed expressions. An empty filter can match every entity. Changing the draft does not silently rerun it: displayed results belong to the previous execution until you run again. **Count** counts with bounded work and reports the available result.

![Queries: selected conditions and a searched component picker](images/queries-dark.png)

Give a query a name and click **Save preset**. Use **Export draft** and **Import JSON** to transfer query data. Presets remap uniquely identified types using stable keys. Unresolved or ambiguous definitions require attention after reconnecting. Entity targets remain bound to their original session/world and cannot migrate to an unrelated entity.

### Resources

Browse explicitly registered resources, presence metadata and captured values. Application projectors can expose useful portions of complex values. A state resource alias can point at its corresponding state. Missing resources and registered `undefined` values can be distinguished when the application supplies presence metadata.

### State

**Explorer** shows registered state, captured fields and available dirty-mask/version metadata. **Observed differences** compares visible scalar paths between comparable snapshots. Polling can miss intermediate writes and does not establish exact mutation history.

![State Explorer with metadata and the captured value](images/state-dark.png)

Use **Change log** for dispatch history when the registered core source supports it. Start recording **before** reproducing the action. Available batch metadata and committed/rolled-back outcomes describe captured dispatches; arbitrary field assignments are not reconstructed. **Copy metadata**, **Pin** and **Change log** share a compact action row.

### Events

The channel list shows registered event definitions and available metadata. **History** displays the adapter's bounded journal after **Start recording**. Native send observation and explicit application marks have different provenance. The tool does not invent earlier events or create a gameplay event receiver to retain them.

### Systems

Register system metadata, wrap actual callbacks with `instrumentSystem` or system definitions with `instrumentDefinition`, then click **Start profiling**. Merely registering a name does not measure a system. For rate-limited systems, wrap the inner callback so measurements represent actual executions.

![Systems in the light theme; an uninstrumented system is explicitly labelled](images/systems-light.png)

Timing covers synchronous wrapped calls, not asynchronous completion, rendering cost or the panel's polling requests. The screenshot deliberately shows **Not instrumented** rather than invented timings. Review call count and available last/mean/max/percentile statistics for instrumented sources.

### Settings

Choose `system`, `light` or `dark` theme, density, page limits, precision and section preferences. In the actual DevTools panel, `system` follows the DevTools host theme; the standalone preview follows the OS theme. **Reset preferences** resets local UI settings and does not modify the ECS world.

For an explicitly known **direct iframe**, add its exact URL in Settings and select it under **Frame**. Duplicate URLs are rejected because the target must be unique. Nested frames and worker transport are not supported.

## Recording, limits and privacy

- Recording is opt-in per world and stream and lasts 30 seconds per lease. The panel does not renew automatically: click **Start recording** or **Start profiling** again to renew or restart capture. Reading history and leaving the panel open do not extend it. After closing the panel, the current capture expires within its remaining lease unless explicitly stopped first.
- **Pause** pauses the displayed stream, **Clear view** clears the local display, and **Stop** ends capture owned by that panel. Capture cannot recreate records from before it started. Dropped records and gaps are reported.
- Journals are bounded to 1,000 records and 1 MiB per stream. Responses and value trees are also capped. Narrow the request when a value or result is truncated.
- Entity identity includes session, world, epoch and generation. Structural changes can invalidate page cursors; refresh from the first page when this happens.
- Native scans bound visited slots/neighbours. Legacy query and adjacency sources can materialize larger collections and are labelled with their cost. Page size alone is not a CPU-work guarantee.
- The extension has no backend, telemetry or analytics. Preferences and presets are stored locally. Clipboard/export actions copy data only when requested. See the [privacy policy](privacy.md).

## Production and other bundlers

For Vite, `import.meta.env.DEV` must guard the adapter import and attachment. For esbuild and webpack, define an equivalent literal build flag: `true` for development and `false` for production, with tree shaking/production optimization enabled. `enabled: false` alone is not a recipe for removing imported runtime code.

Check **all** emitted JavaScript chunks, source maps and module graphs for the adapter and bridge. Test that production has no registered bridge, diagnostic sinks or capture timers. Keep SSR imports free of browser access until client startup. [Core integration](core-integration.md) covers the API and [the main-site guide](https://forge-ecs.vikbite.eu/devtools) includes bundler examples. Repository maintainers can run `npm run check:production` for the supported Vite/esbuild/webpack matrix.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Chrome says the manifest is missing | Extract the installable extension ZIP and select the directory directly containing `manifest.json`. |
| ForgeECS tab is missing | Enable the extension, reopen DevTools, and check its tab overflow menu. |
| **No bridge** | Confirm a development build, successful guarded import, actual `attachDevtools` call and correct inspected frame; check the page console. |
| No worlds or types | Register the world and definitions; confirm they have not been disposed. |
| **Unsupported**, **Not captured**, **Unknown** | Check source capabilities and registration; enable recording/profiling before reproducing the action. |
| **Not instrumented** | Wrap the actual system callback and register the same system ID; then enable profiling. |
| Stale handle or invalid cursor | Return to the first page and select a live entity again after reset/load/structural changes. |
| Sluggish inspection | Narrow filters, reduce page size and refresh frequency, and review legacy-source cost warnings or expensive projectors. |
| An iframe cannot be selected | Use a unique exact URL for a direct iframe. Nested frames and workers are unsupported. |
| New UI is absent after updating | Check the loaded directory, press extension **Reload**, and reopen DevTools. Compare artifact versions with the release notes. |

## Update or uninstall

For an update, download the matching ZIP and adapter tarball from the new release. Close DevTools, replace files in the original extension folder, and click **Reload** on `chrome://extensions`. Keeping the same folder avoids unnecessarily replacing the unpacked installation. Alternatively remove the old extension and load a new folder; its local settings may reset. Install the new adapter tarball in the app, restart the development server and reopen DevTools. Updates are manual.

To remove it, click **Remove** on `chrome://extensions`. Remove the adapter registration from your code and run `npm uninstall --save-dev @forge-ecs/devtools` in the application. Delete the extracted extension directory after removing the extension. Projectors, saved presets and copied/exported material should be handled according to the application's own data policy.

## Build from source

For contributors, use Node 24, clone the DevTools repository and the matching core source identified by its CI configuration, then run:

```sh
npm ci --ignore-scripts
npm run use:core -- /path/to/forge-ecs
npm run check
npm run package:extension
npm run dev
```

Load `dist/chrome` unpacked and open the printed fixture URL. `npm run check:pack` produces the adapter in `dist/tarballs`; `npm run package:extension` produces `dist/forge-ecs-devtools-chrome.zip`. `npm run preview:panel` is a UI-only preview and does not verify connection to a real application. Build/test commands do not publish packages or core.
