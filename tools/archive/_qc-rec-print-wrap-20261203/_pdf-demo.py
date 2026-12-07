import pymupdf
p = r"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/demo-record-print.pdf"
d = pymupdf.open(p)
print("pages", d.page_count, d[0].rect)
d[0].get_pixmap(dpi=110).save(r"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/demo-record-pdf-page1.png")
