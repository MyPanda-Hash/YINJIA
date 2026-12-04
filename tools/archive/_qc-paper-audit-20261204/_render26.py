import pymupdf
p = r"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/commission-fixed.pdf"
d = pymupdf.open(p)
for i, pg in enumerate(d):
    pg.get_pixmap(dpi=110).save(rf"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/commission-fixed-p{i+1}.png")
print("pages", d.page_count)
