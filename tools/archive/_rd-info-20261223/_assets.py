"""只读核对产品信息表保存冲突，结果仅留本机。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query

(root / "_scratch").mkdir(exist_ok=True)
with (root / "_scratch/rd-assets.log").open("w", encoding="utf8") as out:
    session = server()
    print(session.ps(r"""
Set-Location 'C:\yj-deploy\p1223105409\_src\YINJIA-12ad3cbc2695429d2e298f020ed47779e8a00ec6\frontend'
node.exe --version
Get-Content ..\..\..\build.log -Encoding Unicode -Tail 4
Get-ChildItem dist\assets -Filter *.js | Where-Object Name -match '^(PanelxList|index-|vue-vendor|element-plus)' | ForEach-Object { "$($_.Name) $($_.Length)" }
Get-FileHash src\business\print-formats.js | ForEach-Object Hash
Get-ChildItem dist -Recurse -File | ForEach-Object { "$($_.Name)|$($_.Length)" }
""", check=True)[1], file=out, flush=True)
