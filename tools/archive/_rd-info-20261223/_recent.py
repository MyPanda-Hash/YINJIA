"""只读核对产品信息表保存冲突，结果仅留本机。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-info-recent.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
$pattern = 'factory=YJ user=xieqin op=RD_PROD_INFO/'
function Format-Event($line) {
    $line -replace ' \+08.*?rid=', ' ' -replace ' peer=.*','' -replace '提交','submit' -replace '查询','query' -replace '保存为草稿','draft'
}
$f = [IO.File]::OpenRead("C:\yinjia\logs\access.2026-12-22.0.log.gz")
$r = [IO.StreamReader]::new([IO.Compression.GzipStream]::new($f,[IO.Compression.CompressionMode]::Decompress))
try {
    while (($l = $r.ReadLine()) -ne $null) {
        if ($l -match '^2026-12-22 17:35:2\d.*user=xieqin ' -and $l -notmatch '/portal/') { Format-Event $l }
        if ($l.Contains($pattern) -and $l.Substring(11,2) -ge '15') { Format-Event $l }
    }
} finally {
    $r.Dispose()
    $f.Dispose()
}
$f = [IO.File]::OpenRead("C:\yinjia\logs\backend.2026-12-22.0.log.gz")
$r = [IO.StreamReader]::new([IO.Compression.GzipStream]::new($f,[IO.Compression.CompressionMode]::Decompress))
try {
    while (($l = $r.ReadLine()) -ne $null) {
        if ($l.Contains('PI-2026-12-0380') -or $l -match 'RD_PROD_INFO.*A-48-01') { Format-Event $l }
    }
} finally {
    $r.Dispose()
    $f.Dispose()
}
Select-String -Path C:\yinjia\logs\access.log -SimpleMatch $pattern -Encoding UTF8 |
    Where-Object { $_.Line -match '^2026-12-23 (0\d|10:[012]\d):' } |
    ForEach-Object { Format-Event $_.Line }
Select-String -Path C:\yinjia\logs\backend.log -Pattern 'RD_PROD_INFO.*A-48-01' -Encoding UTF8 |
    ForEach-Object { Format-Event $_.Line }
""", check=True)[1], file=out, flush=True)
    print(query(session, "HSDZ_MES", """
select n.dh,n.asp_user1,n.asp_time1,h.产品编号,h.asp_user2,h.asp_time2,s.pending,s.shr,a.action,a.operator,a.create_time
from s_allno n
left join rd_prod_info_head h on h.单据编号=n.dh
left join yj_doc_status s on s.panel_code='RD_PROD_INFO' and s.doc_no=n.dh
left join yj_form_approval a on a.panel_code='RD_PROD_INFO' and a.form_no=n.dh
where n.dh like 'PI-2026-12-%' and n.asp_time1 between '20261222 15:05:41' and '20261222 15:05:42'
order by n.dh;
select id,user_name,doc_no,created_at from yj_usage_log where user_name='xieqin'
and panel_name=N'产品信息表' and created_at between '20261222 15:00' and '20261223 10:29';
select 物料编号,asp_user1,asp_time1,asp_user2,asp_time2 from rd_prod_info_detail where 单据编号='PI-2026-12-0380';
select pending_by,pending_at,approve_node,shr from yj_doc_status where panel_code='RD_PROD_INFO' and doc_no='PI-2026-12-0380';
select 'head',单据编号,产品编号,asp_user1,asp_time1,asp_user2,asp_time2,asp_cancel
from rd_prod_info_head where upper(产品编号) like '%A%48%01%' or upper(产品名称) like '%A%48%01%' or upper(产品编号) like 'A-48-%';
select 'detail',单据编号,物料编号 from rd_prod_info_detail where upper(物料编号) like '%A%48%01%';
select 'inventory',存货编码,asp_cancel from bs_inv where upper(存货编码) like '%A-48-01%';
select 'file',doc_no,asp_user1,asp_time1 from yj_attachment where panel_code='RD_PROD_INFO' and upper(file_name) like '%A%48%01%';
select '0380-file',case when upper(file_name) like '%A-48-01%' then 'match' else 'no' end from yj_attachment where id=2249;
select id,doc_no,asp_user1,asp_time1,file_size from yj_attachment
where panel_code='RD_PROD_INFO' and doc_no='PI-2026-12-0380';
"""), file=out, flush=True)
