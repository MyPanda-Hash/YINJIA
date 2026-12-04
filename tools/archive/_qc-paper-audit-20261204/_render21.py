import pymupdf
p = r"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/bhc-long.pdf"
d = pymupdf.open(p)
print("pages", d.page_count)
for i, pg in enumerate(d):
    pg.get_pixmap(dpi=110).save(rf"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/bhc-long-p{i+1}.png")
txt = "\n".join(pg.get_text() for pg in d)
print("TAIL in text:", "TAIL-MARK-600" in txt)
print("chars", len(txt))
