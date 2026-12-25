"""只读核对产品信息表保存冲突，结果仅留本机。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-info-1223.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
$f = [IO.File]::OpenRead("C:\yinjia\logs\access.2026-12-22.0.log.gz")
$r = [IO.StreamReader]::new([IO.Compression.GzipStream]::new($f,[IO.Compression.CompressionMode]::Decompress))
try {
    while (($l = $r.ReadLine()) -ne $null) {
        if ($l -match '14:(2[89]|3[0-5]):' -and $l -match 'user=Lily op=RD_PROD_INFO/') {
            $l -replace ' \+08.*?rid=', ' ' -replace ' peer=.*','' -replace '提交','submit' -replace '查询','query'
        }
    }
} finally {
    $r.Dispose()
    $f.Dispose()
}
""")[1], file=out, flush=True)
    print(query(session, "HSDZ_MES", """
select h.单据编号,h.产品编号,h.asp_user1,h.asp_time1,h.asp_user2,h.asp_time2,s.pending,s.pending_by,s.pending_at,s.shr,a.action,a.operator,a.create_time
from rd_prod_info_head h
left join yj_doc_status s on s.panel_code='RD_PROD_INFO' and s.doc_no=h.单据编号
left join yj_form_approval a on a.panel_code='RD_PROD_INFO' and a.form_no=h.单据编号
where h.单据编号 between 'PI-2026-12-0363' and 'PI-2026-12-0367' or h.产品编号 like '%95-12%'
order by h.单据编号;
select 单据编号,物料编号,尺寸规格,数量
from rd_prod_info_detail
where 单据编号 between 'PI-2026-12-0363' and 'PI-2026-12-0367' or 物料编号 like 'C-95-12%'
order by 单据编号,id;
"""), file=out, flush=True)
