import pymupdf
base = r"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/"
for name in ["oqc-fixed2","commission-fixed2","bhc-spec"]:
    d = pymupdf.open(base + name + ".pdf")
    for i, pg in enumerate(d):
        pg.get_pixmap(dpi=110).save(base + f"{name}-p{i+1}.png")
    print(name, d.page_count)
