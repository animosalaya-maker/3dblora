# Engineering unit conversion validation

BELORA engineering models currently support millimetres (`mm`) and inches (`inch`).

The regression suite in `tests/engineering-units.test.ts` checks:

- Model dimensions, custom-part dimensions and assembly positions.
- Saved 2D CAD drawing coordinates.
- Every explicitly declared length-valued engineering parameter in `lib/engineering-units.ts`.
- Preservation of counts, power, volume/capacity and other non-length parameters.
- Inch-to-mm-to-inch round trips, non-mutating same-unit copies and dimensional bounds.

Manufacturing estimation and manufacturing PDF/DXF export currently require models to be converted to millimetres first. This is intentional: these outputs label their dimensions in mm and must not silently interpret inch values as millimetres.

These automated checks validate numeric conversion and data preservation. They do not replace visual inspection in a CAD application or machine-specific CAM/CNC verification.
