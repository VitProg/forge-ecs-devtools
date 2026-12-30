# Store screenshot

`entities-1280x800.png` is an unmodified Chrome screenshot at 1280×800 pixels. It shows the shipped panel UI mounted against the running public Vite fixture's real adapter bridge, using JSON request/response serialization. The selected Alpha entity contains actual numeric, object and Multi data from that fixture.

For capture, the panel was mounted in the fixture document through the exported `mountPanel` entry with its public `request` option. The fixture's original canvas UI was hidden. This capture represents the panel and live fixture data; it is not a screenshot of Chrome's outer DevTools dock and is not an additional extension-host acceptance test.

Suggested caption: “Inspect entities, numeric components and Multi data in ForgeECS worlds.”
