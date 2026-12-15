# Manufacturing geometry requires an explicit profile shape

Manufacturing estimates and cut exports only support custom parts whose profile is explicitly set to `box`, `cylinder`, or `ring`.

A part with dimensions but no selected shape remains unresolved (`geometry-required`). Dimensions alone are not enough to infer a profile: treating an unspecified part as a ring would produce invented areas, volumes, material estimates, and DXF/PDF cut geometry.

Select and verify the intended profile in the engineering model before generating manufacturing outputs.
