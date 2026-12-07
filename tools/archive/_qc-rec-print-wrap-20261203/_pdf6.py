import pymupdf
p = r"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/round-06-print.pdf"
d = pymupdf.open(p)
print("pages", d.page_count, d[0].rect)
for i, pg in enumerate(d):
    pix = pg.get_pixmap(dpi=110)
    pix.save(rf"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/round-06-pdf-page{i+1}.png")
