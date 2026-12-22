"""只读核对单张采购订单的原量、打印快照、批次和生单时间。结果仅存本机 _scratch。"""
from datetime import datetime
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import query, server


# 与 PuLabelService 一致，按初次打印账号匹配覆盖比例，重打人不参与。
# 只取账号类别和当前比例。表中没有保存每张材料码打印当时的比例。
READS = {
    "settings": """SELECT DB_NAME(),SYSDATETIME(),setting_key,setting_value,asp_time1,asp_time2
        FROM yj_app_setting WHERE setting_key IN ('receive_over_ratio','supplier_portal.print_over_ratio')""",
    "order": """SELECT id,行号,物料编码,数量,行已执行数量,行未执行数量,asp_cancel
        FROM bl_pu_order WHERE 单据编号=@po ORDER BY 行号,id""",
    "receipts": """SELECT 'SL',d.采购订单行号,d.单据编号,d.数量,s.canceled
        FROM sl_recv_detail d JOIN sl_recv h ON h.单据编号=d.单据编号
        LEFT JOIN yj_doc_status s ON s.panel_code='QC_RECV' AND s.doc_no=h.单据编号
        WHERE d.采购单号=@po AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y';
        SELECT 'PI',p.源单行号,h.单据编号,p.实收数量,s.canceled,
        CASE WHEN h.是否已转ERP=N'是' THEN 'posted' ELSE 'pending' END
        FROM bl_purchase_in p JOIN bd_purchase_in h ON h.单据编号=p.单据编号
        LEFT JOIN yj_doc_status s ON s.panel_code='PURCHASE_IN' AND s.doc_no=h.单据编号
        WHERE p.源单编号=@po AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(p.asp_cancel,'N')<>'Y'""",
    "labels": """SELECT l.采购订单行id,l.id,h.单据编号,h.批次号,l.打印数量,l.补登,h.来源打印单号,
        h.asp_time1,h.打印次数,h.asp_cancel,l.asp_cancel,
        CASE WHEN a.id IS NULL THEN 'internal' ELSE 'supplier' END,a.print_over_ratio
        FROM bd_pu_label h JOIN bl_pu_label l ON h.单据编号=l.单据编号
        LEFT JOIN yj_supplier_account a ON a.username=h.asp_user1
        WHERE h.采购订单号=@po ORDER BY l.采购订单行id,h.asp_time1,l.id""",
    "links": """SELECT source_line_key,target_form_no,linked_quantity,link_status,create_time,release_time
        FROM form_flow_link WHERE source_panel_code='PU_ORDER' AND source_form_no=@po ORDER BY create_time,id""",
    "prints": """SELECT l.采购订单行id,h.单据编号,l.订单数量,l.打印数量,l.赠品数量,h.asp_time1,h.asp_cancel,l.asp_cancel
        FROM bd_pu_print h JOIN bl_pu_print l ON l.单据编号=h.单据编号
        WHERE h.采购订单号=@po AND h.打印版式=N'无金额' ORDER BY l.采购订单行id,h.asp_time1""",
    "returns": """SELECT d.采购订单行号,d.退货数量,d.单据编号 FROM qc_return_detail d
        JOIN qc_return h ON h.单据编号=d.单据编号
        WHERE COALESCE(NULLIF(TRIM(d.采购单号),N''),h.采购订单号)=@po
        AND ISNULL(d.asp_cancel,'N')<>'Y' AND ISNULL(h.asp_cancel,'N')<>'Y'
        AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='QC_RETURN' AND s.doc_no=h.单据编号
                    AND s.shr IS NOT NULL AND ISNULL(s.canceled,'N')<>'Y');
        SELECT 采购订单行号,退货数量,退货单号 FROM erp_pur_ret_line
        WHERE 采购订单号=@po AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(金蝶单据状态,'C') IN ('C','Z')""",
}


# 访问日志不含订单号。只统计当天活动日志的路由、响应码及时间范围，不归因到单张订单。
SEND_LOG = r"""$ErrorActionPreference='Stop'
$day=Get-Date -Format yyyy-MM-dd
$reader=[IO.StreamReader]::new([IO.File]::Open('C:\yinjia\logs\access.log','Open','Read','ReadWrite'))
$hits=@{}; $first=@{}; $last=@{}; $begin=$null; $end=$null
try {
  while($null -ne ($line=$reader.ReadLine())){
    if(!$line.StartsWith($day) -or $line.Length -lt 23){continue}
    if(!$begin){$begin=$line.Substring(0,23)}
    $end=$line.Substring(0,23)
    if(!$line.Contains('/api/px/batchFlow/') -or !$line.Contains('factory=YJ ')){continue}
    if($line -notmatch 'POST /api/px/batchFlow/(lines|generate) \d+ms status=(\d+) code=([\d-]+)'){continue}
    $key="$($end.Substring(11,2)) $($Matches[1]) $($Matches[2]) $($Matches[3])"
    if(!$hits.ContainsKey($key)){$first[$key]=$end}
    $hits[$key]++; $last[$key]=$end
  }
} finally {$reader.Dispose()}
"active log $begin / $end"
foreach($key in ($hits.Keys | Sort-Object)){"$key $($hits[$key]) $($first[$key]) $($last[$key])"}
"""


# 从金蝶同步前快照只取该订单行号、物料和数量。文件名时间为 UTC。
FIRST_SNAPSHOT = r"""$ErrorActionPreference='Stop'
$folder='C:\yinjia\jdy-sync-server\backup'
if(!(Test-Path -LiteralPath $folder)){'no snapshots';return}
$files=Get-ChildItem -LiteralPath $folder -Filter 'PU_ORDER-*.jsonl' -File |
    Where-Object {$_.Name -ge "PU_ORDER-$since"} | Sort-Object Name
foreach($file in $files){
  $found=$false
  foreach($line in [IO.File]::ReadLines($file.FullName)){
    if(!$line.Contains($po)){continue}
    $row=$line | ConvertFrom-Json
    if($row.t -ne 'line' -or $row.单据编号 -ne $po){continue}
    $found=$true
    ($file.Name,$row.行号,$row.物料编码,$row.数量,$row.行已执行数量,$row.行未执行数量) -join '|'
  }
  if($found){break}
}
"""


def main():
    if (len(sys.argv) < 2 or not re.fullmatch(r"[A-Za-z0-9-]{1,60}", sys.argv[1])
            or sys.argv[2:] not in ([], ["--history"])):
        raise SystemExit("用法: _read.py 采购订单号 [--history]")
    order = sys.argv[1]
    folder = ROOT / "_scratch/pu-label-quota-20261218"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / datetime.now().strftime("%Y%m%d-%H%M%S.log")).open("x", encoding="utf-8") as log:
        try:
            session = server()
            for name, sql in READS.items():
                print(name, file=log, flush=True)
                batch = f"SET LOCK_TIMEOUT 4000; DECLARE @po nvarchar(60)=N'{order}'; " + sql
                print(query(session, "HSDZ_MES", batch), file=log, flush=True)
            print(session.ps(SEND_LOG, check=True)[1], file=log, flush=True)
            match = re.fullmatch(r"YJ-(\d{4})(\d{2})(\d{2})-\d+", order)
            # 查历史快照可能需要扫描多天的备份，日常核对生单时跳过。
            if match and sys.argv[2:]:
                since = "-".join(match.groups())
                script = f"$po='{order}'; $since='{since}'\n" + FIRST_SNAPSHOT
                print(session.ps(script, check=True)[1], file=log)
        except Exception as exc:
            print(type(exc).__name__, file=log)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
