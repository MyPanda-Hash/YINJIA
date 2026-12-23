from pathlib import Path
import pymupdf

for path in sorted(Path(__file__).parent.glob('*.pdf')):
    with pymupdf.open(path) as doc:
        name, size = path.stem.split('-')
        a4 = size == 'A4'
        width, height = (210, 297) if a4 else (100, 75) if size == '100x75' else (75, 100)
        assert len(doc) == (1 if a4 else 3), path
        for page in doc:
            assert abs(page.rect.width * 25.4 / 72 - width) < 0.5
            assert abs(page.rect.height * 25.4 / 72 - height) < 0.5
            images = page.get_image_info()
            assert len(images) == (3 if a4 else 1)
            for image in images:
                box = pymupdf.Rect(image['bbox'])
                assert page.rect.contains(box)
                assert not any(box.intersects(w[:4]) for w in page.get_text('words'))
            assert '页眉' not in page.get_text()
        print(path.name, len(doc), 'OK')
