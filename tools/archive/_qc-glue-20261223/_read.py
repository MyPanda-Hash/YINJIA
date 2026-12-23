"""只读核对两张胶粉暂收单，结果仅留在本机。"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import query, server

SQL = """
SELECT DB_NAME(),GETDATE();
SELECT 'recv',d.单据编号,d.id,d.物料编码,d.批次号,d.数量,d.asp_cancel,h.asp_cancel,s.canceled,s.stopped,
CASE WHEN i.来料检验=N'是' THEN 'inspection' ELSE 'skip' END
FROM sl_recv_detail d JOIN sl_recv h ON h.单据编号=d.单据编号
LEFT JOIN bs_inv i ON i.存货编码=d.物料编码
LEFT JOIN yj_doc_status s ON s.panel_code='QC_RECV' AND s.doc_no=h.单据编号
WHERE d.单据编号 IN ('SL-2026-12-0273','SL-2026-12-0274');
SELECT 'link',source_form_no,source_line_key,target_panel_code,target_form_no,linked_quantity,link_status,create_time,release_time
FROM form_flow_link WHERE source_panel_code='QC_RECV' AND source_form_no IN ('SL-2026-12-0273','SL-2026-12-0274');
SELECT 'insp',i.单据编号,i.暂收单号,i.asp_cancel,x.物料编码,x.批次号,x.送检数量,x.asp_cancel
FROM qc_insp i LEFT JOIN qc_insp_detail x ON x.单据编号=i.单据编号
WHERE i.暂收单号 IN ('SL-2026-12-0273','SL-2026-12-0274') OR (x.物料编码='YJ-ZX-004' AND x.批次号='20261221-01');
SELECT 'log',doc_no,CONVERT(varchar(256),CONVERT(varbinary(128),CONVERT(nvarchar(64),action_name)),2),created_at FROM yj_usage_log
WHERE doc_no IN ('SL-2026-12-0273','SL-2026-12-0274') ORDER BY created_at;
"""

if __name__ == "__main__":
    result = query(server(), "HSDZ_MES", SQL)
    lines = []
    for line in result.splitlines():
        fields = line.split("|")
        if fields[0] == "log" and fields[2] != "NULL":
            fields[2] = bytes.fromhex(fields[2]).decode("utf-16le")
        lines.append("|".join(fields))
    (ROOT / "_scratch/glue-0273-0274.log").write_text("\n".join(lines), encoding="utf8")
