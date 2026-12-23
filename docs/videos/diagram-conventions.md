# Diagram conventions

Use one restrained style throughout the course. Build diagrams from the beats in each [video brief](../brief-template.md).

## Canvas and palette

Use a 1920 by 1080 pixel canvas. Keep all text and essential shapes inside a 96 pixel margin on
every edge. Use a solid `#14161a` background, `#e6e8eb` main text, `#a4acb8` secondary labels,
`#91a7ff` for the main path, `#ff8fab` for failure, and `#69db7c` for recovery. These are the site's
dark theme tokens. Keep labels at strong contrast and avoid thin pale details that disappear after
video compression.

Use a clean sans serif font. Titles are 64 px, node labels 40 px, and secondary labels at least
32 px. These sizes remain legible on a phone. Use 4 px lines and 5 px arrowheads. Arrows point in
the direction of flow; use solid arrows for normal flow and dashed arrows for retries or optional
paths. Show a failure with a red outlined node and a short label naming the failed condition. Do
not rely on color alone: include a break mark or the word “failed.”

One diagram should explain one relationship, with no more than six nodes and eight short labels.
Split a more complex idea across beats instead of shrinking the type.

## Source and export

Store editable sources in `docs/videos/diagrams/<lesson-id>/` and name each file
`<lesson-id>-<beat-number>.svg`. Use SVG, a text-friendly open format that works in ordinary editors,
diffs cleanly in Git, and exports directly to a crisp raster image. Keep the SVG source in the
repository; do not commit only an exported image.

Export each finished diagram as a 1920 by 1080 PNG with a solid background. Check the PNG at a
small preview size for readable labels and clean edges, then add it to OBS as an image source. See
the [recording checklist](recording-checklist.md).
