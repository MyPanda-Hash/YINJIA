# -*- coding: utf-8 -*-
"""部署构建失败排查:看服务器上 _src 解压出来的树到底缺什么 + C 盘空间。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy" / "winrm"))
from winrm_client import Server  # noqa: E402

s = Server()
src = r"C:\yj-deploy\_src\YINJIA-f109392d4"
cmds = [
    rf"if (Test-Path '{src}') {{ Get-ChildItem '{src}' | Select-Object -First 25 -ExpandProperty Name }} else {{ 'NO_SRC' }}",
    rf"if (Test-Path '{src}\frontend') {{ (Get-ChildItem '{src}\frontend' | Measure-Object).Count; Get-ChildItem '{src}\frontend' | Select-Object -First 15 -ExpandProperty Name }} else {{ 'NO_FRONTEND' }}",
    rf"if (Test-Path '{src}\frontend\package.json') {{ 'PKG_YES' }} else {{ 'PKG_NO' }}",
    "Get-PSDrive C | ForEach-Object { 'C: free=' + [math]::Round($_.Free/1GB,1) + 'GB used=' + [math]::Round($_.Used/1GB,1) + 'GB' }",
    r"Get-ChildItem 'C:\yj-deploy\_src' | Select-Object -ExpandProperty Name",
]
for c in cmds:
    print("\n>>> " + c[:80])
    r = s.ps(c)
    out = r[1] if isinstance(r, tuple) else r
    print((out or "").strip()[:1500])
