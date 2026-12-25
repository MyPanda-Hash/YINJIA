"""新草稿和附件核实后，归档指定的一次性恢复配置，保留输入备份。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-close.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
$ErrorActionPreference='Stop'
$path='C:\yinjia\backup\product-draft-recovery.json'
$p=Get-Content -LiteralPath $path -Encoding UTF8 -Raw | ConvertFrom-Json
if($p.user -ne 'xieqin' -or $p.source -ne 'PI-2026-12-0380' -or $p.product -ne 'A-48-01' -or $p.attachment -ne 2249 -or $p.expires -ne 1798024037){exit 2}
$ok=sqlcmd -E -S localhost -d HSDZ_MES -b -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM rd_prod_info_head h JOIN yj_attachment a ON h.单据编号=a.doc_no WHERE h.产品编号='A-48-01' AND h.单据编号='PI-2026-12-0444' AND h.asp_user1='xieqin' AND a.id=2250"
if($LASTEXITCODE -or $ok.Trim() -ne '1'){exit 3}
Rename-Item -LiteralPath $path -NewName 'product-draft-recovery-0444.closed.json'
"ACTIVE="+(Test-Path -LiteralPath $path)
"INPUT-BACKUP="+(Test-Path -LiteralPath 'C:\yinjia\backup\draft-input-174679720127046251.json')
""", check=True)[1], file=out, flush=True)
    print(query(session, "HSDZ_MES", """
select h.单据编号,h.产品编号,h.asp_cancel,s.canceled,s.pending,s.shr,s.archived,s.stopped,s.saved from rd_prod_info_head h join yj_doc_status s on s.doc_no=h.单据编号 where s.panel_code='RD_PROD_INFO' and h.单据编号 in ('PI-2026-12-0380','PI-2026-12-0444')
"""), file=out, flush=True)
