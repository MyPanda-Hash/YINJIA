import fitz
p = r"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/round-04-print.pdf"
d = fitz.open(p)
print("pages", d.page_count)
for i, pg in enumerate(d):
    print(i, pg.rect)
    pix = pg.get_pixmap(dpi=110)
    pix.save(rf"D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203/round-04-pdf-page{i+1}.png")
    txt = pg.get_text()
    print(txt[:600].replace("\n", " | "))
