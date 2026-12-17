"""用部署的只读连接核实存货、配方、未结混料领料、混料实投的单位。只输出物料编码及行数。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / 'tools/archive/_winrm-20261214'))
from _check import server, query, check, DBS

if __name__ == '__main__':
    s = server()
    with (root / '_scratch/release-1218/units.log').open('x', encoding='utf-8') as log:
        def note(line):
            print(line, file=log, flush=True)
        check(s, lambda row: note(row.splitlines()[0]))
        for db in DBS:
            note(db)
            note(query(s, db, """SELECT LOWER(TRIM(计量单位)),COUNT(DISTINCT 存货编码)
              FROM bs_inv WHERE ISNULL(asp_cancel,'N')<>'Y' AND LOWER(TRIM(计量单位)) IN (N'g',N'克',N'mg',N'毫克',N't',N'吨')
              GROUP BY LOWER(TRIM(计量单位));
              SELECT ISNULL(i.计量单位,N'未匹配'), COUNT(DISTINCT b.物料编号),COUNT(DISTINCT b.单据编号)
              FROM bs_mix_bom b LEFT JOIN bs_inv i ON i.存货编码=b.物料编号 AND ISNULL(i.asp_cancel,'N')<>'Y'
              WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND ISNULL(b.物料编号,'')<>N'' GROUP BY i.计量单位;
              SELECT b.物料编号,i.计量单位,COUNT(DISTINCT b.单据编号)
              FROM bs_mix_bom b JOIN bs_inv i ON i.存货编码=b.物料编号 AND ISNULL(i.asp_cancel,'N')<>'Y'
              WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND LOWER(TRIM(i.计量单位)) NOT IN (N'kg',N'公斤',N'千克',N'kgs')
              GROUP BY b.物料编号,i.计量单位 ORDER BY b.物料编号;
              SELECT x.物料编码,x.计量单位,COUNT(*)
              FROM wo_pick_line x JOIN wo_pick_doc d ON x.单头id=d.id
              WHERE d.领料类型=N'混料' AND d.状态=N'未完成' AND ISNULL(x.asp_cancel,'N')<>'Y'
                AND LOWER(TRIM(x.计量单位)) NOT IN (N'kg',N'公斤',N'千克',N'kgs') GROUP BY x.物料编码,x.计量单位;
              SELECT x.物料编码,x.计量单位,x.需求数量 FROM wo_pick_line x JOIN wo_pick_doc d ON x.单头id=d.id
              WHERE d.工单号=N'GD-2026-12-0007' AND x.物料编码=N'HP-08' AND d.领料类型=N'混料';
              SELECT 物料编号,重量单位,COUNT(*) FROM wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'
                AND LOWER(TRIM(重量单位)) IN (N'g',N'克',N'mg',N'毫克',N't',N'吨') GROUP BY 物料编号,重量单位;
              SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
              WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN');"""))
        note("RESULT: CHECK-OK")
