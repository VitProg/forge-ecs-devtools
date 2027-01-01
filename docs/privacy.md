# ForgeECS DevTools Privacy Policy

ForgeECS DevTools is a browser developer tool for inspecting ForgeECS applications. The application explicitly connects an adapter to an ECS world. By default, the adapter automatically discovers types registered in Core and exposes diagnostic data on the inspected page. The extension reads this data when the page is inspected.

## Data handled

The inspected data may include world and entity identifiers, component values, resource and state values, event payloads, and system diagnostics. The contents depend on the types registered in the ECS world, their values, and the enabled diagnostic features, and may include information from the application. The extension uses this data to display inspection results and locally capture diagnostics when the developer enables recording.

The extension stores interface preferences, known frame URLs entered by the user, and saved query presets in Chrome's local extension storage. These settings remain on the device until removed or reset. Presets can contain identifiers and query filters. Inspection results and capture history are held for the active inspection session. The adapter may retain its bounded diagnostic buffers in the inspected application's memory while connected.

## Sharing and control

The extension has no backend, analytics, advertising, or telemetry. It does not send inspected data to a remote service. Copy and query export actions initiated by the user can place selected data on the clipboard. The user controls any subsequent sharing of that material.

Recording is opt-in and expires after a 30-second lease. The panel does not renew automatically; the user can press Start recording or Start profiling again to renew or restart capture. Reading history or leaving the panel open does not extend the lease. Stop ends capture owned by that panel. After closing the panel, capture ends within the remaining lease. Reset preferences in Settings, remove saved presets in Queries, or remove the extension to delete its local storage. Application-owned diagnostic buffers are released when the adapter is disposed or the page is closed.

For privacy questions, use the project's issue tracker at https://github.com/VitProg/forge-ecs-devtools/issues.
