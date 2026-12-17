"""区分配方引用停用存货、空白单位、称重单据已用单位三种情况。"""
from _units import root, server, query, DBS

if __name__ == '__main__':
    s = server()
    with (root / '_scratch/release-1218/missing.log').open('x', encoding='utf-8') as fp:
        for db in DBS:
            print(db, query(s, db, """SELECT i.存货编码,ISNULL(i.asp_cancel,'N'),
                CASE WHEN NULLIF(TRIM(i.计量单位),'') IS NULL THEN 'empty' ELSE i.计量单位 END,
                (SELECT COUNT(*) FROM wo_pick_line l WHERE ISNULL(l.asp_cancel,'N')<>'Y' AND l.物料编码=i.存货编码),
                (SELECT COUNT(*) FROM wo_mixing_list l WHERE ISNULL(l.asp_cancel,'N')<>'Y' AND l.物料编号=i.存货编码)
               FROM bs_inv i WHERE i.存货编码 IN ('Sr-35200','HP-08');
               SELECT 物料编号,COUNT(*) FROM wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'
                 AND NULLIF(TRIM(重量单位),'') IS NULL GROUP BY 物料编号;
               SELECT COUNT(*) FROM bs_mix_bom
                 WHERE 物料编号='Sr-35200' AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(状态,N'启用')<>N'停用';"""),
                sep='\n',file=fp,flush=True)
