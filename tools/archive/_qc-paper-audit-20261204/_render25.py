import pymupdf
p = r"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/bhc-fixed.pdf"
d = pymupdf.open(p)
for i, pg in enumerate(d):
    pg.get_pixmap(dpi=110).save(rf"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/bhc-fixed-p{i+1}.png")
print("pages", d.page_count)
