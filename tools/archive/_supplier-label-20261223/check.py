"""检查 round-02、03、06、07 生成的浏览器打印结果。"""
from pathlib import Path
import pymupdf

root = Path(__file__).parent
mm = 25.4 / 72


def check(kind, paper, count):
    path = root / f"{kind}-{paper}.pdf"
    w, h = map(int, paper.split("x"))
    with pymupdf.open(path) as doc:
        assert len(doc) == count, path
        for page in doc:
            assert abs(page.rect.width * mm - w) < 0.5, path
            assert abs(page.rect.height * mm - h) < 0.5, path
            images = page.get_image_info()
            assert len(images) == 1 and "http" not in page.get_text(), path
            image = pymupdf.Rect(images[0]["bbox"])
            assert page.rect.contains(image), (path, image)
            assert all(not image.intersects(word[:4]) for word in page.get_text("words")), path
            if kind in ("supplier", "reference", "product", "selfmade"):
                frames = [x["rect"] for x in page.get_drawings()
                          if x["type"] == "s" and x["rect"].height > 100]
                assert len(frames) == 1 and frames[0].contains(image), path
                coords = tuple(round(v * mm, 2) for v in frames[0])
                assert all(abs(a - b) < 0.5 for a, b in zip(coords, (3, 3, w-3, h-3))), coords
        print(path.name, len(doc), "OK")
        if count == 1:
            return coords


for paper in ("75x100", "100x75"):
    assert check("supplier", paper, 1) == check("reference", paper, 1)
    for kind in ("product", "location", "barcode", "semi", "selfmade", "finish"):
        check(kind, paper, 3)
    for kind in ("margin", "driver", "footer"):
        with pymupdf.open(root / f"{kind}-{paper}.pdf") as doc:
            print(kind, paper, len(doc), "pages", "URL" if "http" in doc[0].get_text() else "")
