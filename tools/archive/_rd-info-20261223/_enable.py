"""备份和上线复验通过后，启用单次旧页恢复。配置仅作用于指定业务组合。"""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

sha = sys.argv[1]
assert re.fullmatch("[0-9a-f]{40}", sha)
bundle = root / "_scratch" / ("release-rd-" + sha[:10])
backup = (bundle / "backup-verified.log").read_text("utf8")
assert "RESULT: BACKUP-OK" in backup and backup.count("VERIFIED ") == 2
assert (bundle / "verify-live.log").read_text("utf8").rstrip().endswith("RESULT: ALL-OK")
candidate = re.search(r"CANDIDATE assets/index-[\w-]+\.js ([0-9A-Fa-f]{64})", backup)[1]
s = server()
assert s.ps(r"(Get-FileHash C:\yinjia\app.jar).Hash", check=True)[1].upper() == candidate.upper()
assert query(s, "HSDZ_MES", """
    SELECT COUNT(*) FROM rd_prod_info_head h
    JOIN yj_doc_status s ON s.panel_code='RD_PROD_INFO' AND s.doc_no=h.单据编号
    JOIN yj_attachment a ON a.panel_code=s.panel_code AND a.doc_no=s.doc_no
    WHERE h.单据编号='PI-2026-12-0380' AND h.asp_user1='xieqin' AND h.产品编号='AGC-2040'
    AND s.pending='Y' AND s.pending_by='Facai_Zhen' AND a.id=2249 AND a.asp_user1='xieqin'
    AND a.file_name like '%A-48-01%' AND a.file_size=206946
    AND NOT EXISTS (SELECT 1 FROM rd_prod_info_head WHERE 产品编号='A-48-01')
    """).strip() == "1"
result = s.ps(r"""
$ErrorActionPreference='Stop'
$dir='C:\yinjia\backup'
$path=Join-Path $dir 'product-draft-recovery.json'
$permit=@{factory='YJ';user='xieqin';source='PI-2026-12-0380';original='AGC-2040';
          product='A-48-01';attachment=2249;expires=[DateTimeOffset]::Now.AddHours(8).ToUnixTimeSeconds()}
$tmp=Join-Path $dir ([guid]::NewGuid().ToString()+'.tmp')
[IO.File]::WriteAllText($tmp,($permit | ConvertTo-Json -Compress))
[IO.File]::Move($tmp,$path)
if ((Get-Content $path -Raw | ConvertFrom-Json).expires -ne $permit.expires) {exit 2}
'ENABLED '+[DateTimeOffset]::FromUnixTimeSeconds($permit.expires).ToLocalTime().ToString('s')
""",check=True)[1]
(bundle / 'permit.log').write_text(result, encoding='utf8')
