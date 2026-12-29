# Progress Report — HTML replica

An HTML recreation of the photographed **Progress Report (Grand Final – 2026)**
of *LUTFUR RAHMAN ALIM (CADET) MADRASAH* — A K M Sakibul Hossain,
Dakhil Nine (Boys), Science.

The design stage is a fixed **1600 × 900** canvas, i.e. the same 16:9
ratio as the source photograph (4160 × 2340). `app.js` scales the whole
stage to the viewport, so size, ratio and style stay exactly proportional
on any screen. The sheet sits on the blue floral cloth, tilted ~1°,
exactly as photographed.

## Run it

`index.html` is **standalone** — CSS, JS and every image/font are embedded
in the single file, so just open it in a browser (no server, no other
files needed, nothing to scroll: the page locks to the 16:9 photo frame).

Optionally, serve this folder:
```sh
python3 -m http.server 8734   # from this folder
# open http://localhost:8734/
```
The separate `style.css`, `app.js` and `assets/` are the editable sources
that were inlined into `index.html`.

## What is HTML, what is delivered as images (via JS)

HTML/CSS (`index.html` + `style.css`) draws everything HTML can draw:
all text, the marks table, the summary table, GPA scale, comments box,
checkboxes (drawn with CSS), borders, the gold rule and the paper/cloth look.

These parts cannot be drawn with HTML, so they are cropped from the
original photograph, saved in `assets/`, and delivered/mapped from
`app.js` (`ASSETS` object) at runtime:

| Asset | Used for |
|---|---|
| `assets/student-photo.jpg` | student photograph (top-left) |
| `assets/logo.png` | madrasah seal (transparent crop) |
| `assets/signature-class-teacher.png` | Class Teacher signature + handwritten `24/12/26` |
| `assets/signature-principal.png` | Principal signature |
| `assets/hand-77.png` / `hand-33.png` / `hand-44.png` | handwritten attendance numbers |
| `assets/cloth.jpg` | blue floral cloth behind the paper |
| `assets/fonts/bismillah.woff2` | subset Arabic font (DejaVu Sans) for the Bismillah line only |

Signature/logo/handwriting crops have the paper background removed
(transparent PNGs), so they sit naturally on the sheet.

## Print

Printing uses an `@media print` stylesheet: the cloth and tilt are
removed and the sheet prints flat on A4 landscape.
