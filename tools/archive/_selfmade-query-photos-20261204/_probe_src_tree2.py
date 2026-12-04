# -*- coding: utf-8 -*-
"""再看一眼:解压是不是还在跑/是不是残缺;顺便看有没有 tar/curl 残留进程。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy" / "winrm"))
from winrm_client import Server  # noqa: E402

s = Server()
src = r"C:\yj-deploy\_src\YINJIA-f109392d4"
cmds = [
    rf"Get-ChildItem '{src}' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object | Select-Object -ExpandProperty Count",
    rf"Test-Path '{src}\frontend\package.json'; Test-Path '{src}\backend\pom.xml'; Test-Path '{src}\AGENTS.md'",
    "Get-Process tar,curl,bsdtar,node,npm -ErrorAction SilentlyContinue | Select-Object Name,Id,StartTime | Format-Table -AutoSize | Out-String",
    r"Get-ChildItem 'C:\yj-deploy\_src\YINJIA-f109392d4\frontend' -Force | Select-Object -ExpandProperty Name",
]
for c in cmds:
    print("\n>>> " + c[:70])
    r = s.ps(c)
    out = r[1] if isinstance(r, tuple) else r
    print((out or "").strip()[:1500])
