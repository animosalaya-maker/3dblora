# Engineering artifact integration validation

The integration tests in `tests/engineering-artifact-integration.test.ts` generate BELORA engineering and preliminary manufacturing PDFs and DXFs from a schema-valid mechanical assembly fixture.

## What the automated checks establish

- PDF outputs are non-empty PDF byte streams that can be loaded by `pdf-lib`; document titles and page dimensions are checked.
- Engineering and manufacturing DXF strings are checked for the millimetre `$INSUNITS` header, parsed back through BELORA's DXF importer, and checked for finite geometry.
- The fixture contains positioned custom parts and a CAD drawing, so the tests exercise representative engineering and manufacturing export paths.
- The 3D-related check validates the project model and the AABB-based potential-intersection calculation for a deliberately overlapping pair of boxes.

## What these checks do not establish

- They do not prove that a DXF opens identically in AutoCAD, LibreCAD, Fusion, or a CAM application.
- They do not validate machine-specific toolpaths, nesting, kerf compensation, feeds/speeds, tolerances, or post-processors.
- PDF byte parsing does not replace visual inspection in a PDF viewer or verify every text glyph's appearance.
- The intersection check is a conservative axis-aligned bounding-box warning, not exact solid interference analysis and not a browser-render test of the Three.js viewport.

All manufacturing values remain preliminary estimates. A qualified engineer and the target fabrication shop must verify materials, dimensions, tolerances, tooling, and safety before production.
