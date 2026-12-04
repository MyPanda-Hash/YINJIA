import pymupdf, os
for name in ["oqc-draft.pdf","bhc-draft.pdf"]:
    p = r"D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204/" + name
    d = pymupdf.open(p)
    txt = "\n".join(pg.get_text() for pg in d)
    print("=== ", name, "pages", d.page_count, "chars", len(txt))
    print("HAS END-MARK:", "END-MARK" in txt)
    for needle in ["32*112.2*250mm", "经检验，本批产品外观", "注塑工序连续出现端盖", "问题关闭"]:
        print("  ", needle, "=>", needle in txt)
    # 打印末尾一小段,便于看被截在哪里
    print("  TAIL:", txt.replace("\n"," | ")[-260:])
