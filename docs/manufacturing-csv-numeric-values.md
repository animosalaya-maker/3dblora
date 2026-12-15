# Manufacturing CSV numeric values

Manufacturing cut-list, assembly-step, and summary CSV exports retain numeric
values as numeric cells, including negative values. Formula-injection
neutralization applies only to user-controlled text fields.

A numeric measurement such as `-125` is data and must not be prefixed with an
apostrophe. A text value beginning with `=`, `+`, `-`, or `@` remains
neutralized before CSV quoting. Keep runtime value types intact when building
CSV rows; do not stringify every field before passing it to the CSV cell
serializer.
