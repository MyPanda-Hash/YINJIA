#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""取服务器部署指纹:app.jar SHA256 / 启动时间 / 前端入口 / 目录。"""
import sys

sys.path.insert(0, r"D:\YINJIA-main\deploy\winrm")
from winrm_client import connect  # noqa: E402


def main() -> int:
    s = connect()
    code, out, err = s.ps(r"""
'--- jar ---'
$h = (Get-FileHash C:\yinjia\app.jar -Algorithm SHA256).Hash
$len = (Get-Item C:\yinjia\app.jar).Length
'jar sha256 = ' + $h
'jar MB = ' + [math]::Round($len/1MB,1)
'jar mtime = ' + (Get-Item C:\yinjia\app.jar).LastWriteTime
'--- app 进程 ---'
Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
  Select-Object ProcessId, @{n='Start';e={$_.CreationDate}} | Format-Table -AutoSize | Out-String -Width 120
'--- 前端 static 入口 ---'
$idx = 'C:\yinjia\static\index.html'
if (-not (Test-Path $idx)) { $idx = (Get-ChildItem C:\yinjia -Recurse -Filter index.html -ErrorAction SilentlyContinue | Select-Object -First 1).FullName }
$idx
if ($idx -and (Test-Path $idx)) {
  (Select-String -Path $idx -Pattern 'assets/index-[A-Za-z0-9_-]+\.js').Matches.Value | Select-Object -Unique
  'index.html mtime = ' + (Get-Item $idx).LastWriteTime
}
""")
    print(out)
    if err.strip():
        print("[stderr]", err[:600], file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
