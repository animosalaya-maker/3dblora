# Engineering CSV numeric values

Engineering parts and assembly CSV exports preserve numeric values as numeric
cells, including negative assembly coordinates. Formula-like user-controlled
text remains prefixed with an apostrophe before CSV quoting to reduce
spreadsheet formula-injection risk.

This distinction is important: a negative coordinate such as `-125` is a
measurement, not a spreadsheet formula. Do not apply text formula neutralization
to values whose runtime type is number.
