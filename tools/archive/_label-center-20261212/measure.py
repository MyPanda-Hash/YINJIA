"""Measure the print frame and browser marks on the PDFs produced by round-01."""
from pathlib import Path

import pymupdf

MM = 25.4 / 72
SAMPLES_PER_MM = 10


def measure(path):
    with pymupdf.open(path) as doc:
        assert len(doc) == 1, path
        page = doc[0]
        frames = [shape["rect"] for shape in page.get_drawings()
                  if 74 < shape["rect"].width * MM < 76
                  and 98 < shape["rect"].height * MM < 101]
        frame = min(frames, key=lambda rect: rect.width)
        print(path.stem, "frame origin (mm)", round(frame.x0 * MM, 2),
              round(frame.y0 * MM, 2), end=" ")
        if frame.y0 * MM < 10:
            assert len(page.get_text("blocks")) == 3
            print("no header/footer")
            return

        scale = MM * SAMPLES_PER_MM
        raster = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale),
                                 colorspace=pymupdf.csGRAY)
        data = raster.samples_mv

        # Only use ink in the outer 10 mm. At bottom right this isolates the page number.
        def ink(x0, y0, y1):
            return [(x, y) for y in range(y0, y1) for x in range(x0, raster.width)
                    if data[y * raster.stride + x] < 150]

        def center_y(points):
            ys = [y for _, y in points]
            return (min(ys) + max(ys)) / (2 * SAMPLES_PER_MM)

        band = 10 * SAMPLES_PER_MM
        header = ink(0, 0, band)
        footer = ink(raster.width // 2, raster.height - band, raster.height)
        print("header above / page number below / right of frame (mm)",
              round(frame.y0 * MM - center_y(header), 2),
              round(center_y(footer) - frame.y1 * MM, 2),
              round(max(x for x, _ in footer) / SAMPLES_PER_MM - frame.x1 * MM, 2))


for size in ("75x100", "100x75", "100x120", "100x150", "101.6x152.4", "210x297"):
    measure(Path(__file__).with_name(size + ".pdf"))
