#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""一次性探针(2026-12-04):部署卡在拉源码,怀疑服务器磁盘满/残留目录删不掉。

只读为主:看 C: 剩余空间、_src 残留、下载缓存大小;带 --clean 才删 C:\yj-deploy\_src。
"""
import sys
from pathlib import Path

sys.path.insert(0, r"D:\YINJIA-main\deploy\winrm")
from winrm_client import connect  # noqa: E402


def main() -> int:
    s = connect()
    clean = "--clean" in sys.argv
    code, out, err = s.ps(r"""
$d = Get-PSDrive C
'C: free(GB) = {0:N2} / total {1:N2}' -f ($d.Free/1GB), (($d.Free+$d.Used)/1GB)
'--- _src ---'
if (Test-Path C:\yj-deploy\_src) {
  $sum = (Get-ChildItem C:\yj-deploy\_src -Recurse -File -ErrorAction SilentlyContinue |
          Measure-Object Length -Sum)
  'src files={0} size(GB)={1:N2}' -f $sum.Count, ($sum.Sum/1GB)
  Get-ChildItem C:\yj-deploy\_src | Select-Object -First 5 Name
} else { 'no _src' }
'--- yj-deploy 占用 ---'
$s2 = (Get-ChildItem C:\yj-deploy -Recurse -File -ErrorAction SilentlyContinue |
       Measure-Object Length -Sum)
'yj-deploy files={0} size(GB)={1:N2}' -f $s2.Count, ($s2.Sum/1GB)
'--- yinjia 备份目录 ---'
if (Test-Path C:\yinjia\backup) {
  Get-ChildItem C:\yinjia\backup -File | Sort-Object LastWriteTime -Descending |
    Select-Object -First 3 Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
}
""")
    print(out)
    if err.strip():
        print("[stderr]", err[:1500], file=sys.stderr)
    if clean:
        code, out, err = s.ps(r"""
if (Test-Path C:\yj-deploy\_src) {
  cmd /c rmdir /s /q C:\yj-deploy\_src 2>&1 | Out-Null
}
if (Test-Path C:\yj-deploy\_src) { 'STILL-THERE' } else { 'SRC-CLEARED' }
""")
        print(out)
        if err.strip():
            print("[stderr]", err[:800], file=sys.stderr)
    return 0 if code == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())

