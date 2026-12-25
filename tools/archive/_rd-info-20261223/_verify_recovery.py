"""只读核对产品信息表保存冲突，结果仅留本机。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-info-verify.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
Get-Date -Format s
Select-String -Path C:\yinjia\logs\access.log -SimpleMatch 'user=xieqin op=RD_PROD_INFO/' -Encoding UTF8 |
    Select-Object -Last 6 | ForEach-Object {
        $_.Line -replace ' \+08.*?rid=', ' ' -replace ' peer=.*','' -replace '保存为草稿','draft' -replace '提交','submit' -replace '查询','query'
    }
""", check=True)[1], file=out, flush=True)
    print(query(session, "HSDZ_MES", """
select h.单据编号,h.产品编号,h.asp_user1,h.asp_time1,h.asp_user2,h.asp_time2,s.pending,s.pending_by,s.shr,s.saved,
(select count(*) from rd_prod_info_detail d where d.单据编号=h.单据编号 and isnull(d.asp_cancel,'N')<>'Y') as lines,
(select count(*) from yj_attachment a where a.panel_code='RD_PROD_INFO' and a.doc_no=h.单据编号) as files
from rd_prod_info_head h left join yj_doc_status s on s.panel_code='RD_PROD_INFO' and s.doc_no=h.单据编号
where h.单据编号='PI-2026-12-0380' or h.产品编号='A-48-01';
select id,doc_no,asp_user1,file_size,convert(varchar(128),convert(varbinary(64),field_key),2)
from yj_attachment where panel_code='RD_PROD_INFO' and file_name like '%A-48-01%';
select count(*) from yj_field where panel_code='RD_PROD_INFO' and label=N'产品编号' and col_name=N'产品编号';
"""), file=out, flush=True)
