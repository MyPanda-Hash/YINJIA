#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_probe.py — WinRM 连通性 + 服务器现状只读体检(2026-11-30)

只做三件事,不改服务器任何东西:
  ① 试两个账号(administrator / Xtf0109)看哪个能过 basic 认证;
  ② 打印机器名/时间/WinRM 是否可用;
  ③ 若连上,读部署基线:计划任务/服务状态、jar 路径+大小+时间、static 入口 chunk、
     yj_schema_log 行数(走 sqlcmd 不可用就直接跳过)、8090 监听。

口令一律走环境变量 YJ_PROBE_PASS,不落盘。
"""
import os
import sys

from winrm import Session

HOST = os.environ.get("YJ_PROBE_HOST", "36.140.66.163")
PORT = int(os.environ.get("YJ_PROBE_PORT", "5985"))
PASS = os.environ.get("YJ_PROBE_PASS", "")
CANDIDATES = ["administrator", "Xtf0109"]

if not PASS:
    print("[FATAL] 缺 YJ_PROBE_PASS")
    sys.exit(2)


def ps(sess: Session, script: str, timeout: int = 60):
    r = sess.run_ps(script)
    out = (r.std_out or b"").decode("utf-8", "replace").strip()
    err = (r.std_err or b"").decode("utf-8", "replace").strip()
    return r.status_code, out, err


def main() -> None:
    for user in CANDIDATES:
        print(f"\n=== 试账号 {user} ===")
        try:
            endpoint = f"http://{HOST}:{PORT}/wsman"
            sess = Session(endpoint, auth=(user, PASS), transport="basic",
                           operation_timeout_sec=40, read_timeout_sec=60)
            rc, out, err = ps(sess, "$env:COMPUTERNAME + ' | ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
            print(f"  认证 OK (rc={rc}) -> {out}")
            if rc != 0:
                print(f"  stderr: {err[:300]}")
                continue
            # ── 只读体检 ──
            probe = r"""
$ErrorActionPreference = 'SilentlyContinue'
"机器名      : $env:COMPUTERNAME"
"用户        : $env:USERNAME"
"时间        : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
"--- 计划任务 YINJIA-MES ---"
$t = Get-ScheduledTask -TaskName 'YINJIA-MES'
if ($t) { "存在: $($t.State) | 上次运行 $(($t | Get-ScheduledTaskInfo).LastRunTime) | 上次结果 $(($t | Get-ScheduledTaskInfo).LastTaskResult)" } else { "(没有这个计划任务)" }
"--- 服务/进程(8090) ---"
$c = Get-NetTCPConnection -LocalPort 8090 -State Listen
if ($c) { "监听中 pid=$($c.OwningProcess) | 进程=$((Get-Process -Id $c.OwningProcess).ProcessName)" } else { "(8090 没在监听)" }
"--- 安装目录 ---"
foreach ($d in @('C:\yinjia','C:\yj-deploy')) { if (Test-Path $d) { "$d : $((Get-ChildItem $d -File | Measure-Object).Count) 个文件" } else { "$d : 不存在" } }
$jar = Get-ChildItem 'C:\yinjia\*.jar' -File
foreach ($j in $jar) { "jar: $($j.FullName) | $([math]::Round($j.Length/1MB,1)) MB | $($j.LastWriteTime)" }
if ($jar) { "jar SHA256(前16): " + (Get-FileHash $jar[0].FullName -Algorithm SHA256).Hash.Substring(0,16) }
"--- 前端入口 chunk(jar 内 static/index.html)---"
$zip = 'C:\yinjia\yinjia-mes-backend-0.1.0.jar'
if (Test-Path $zip) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $z = [System.IO.Compression.ZipFile]::OpenRead($zip)
  $e = $z.Entries | Where-Object { $_.FullName -eq 'BOOT-INF/classes/static/index.html' }
  if ($e) {
    $sr = New-Object System.IO.StreamReader($e.Open())
    $html = $sr.ReadToEnd(); $sr.Close()
    $m = [regex]::Match($html, 'assets/index-[A-Za-z0-9_-]+\.js')
    "入口: $($m.Value)"
  } else { "(jar 里没有 static/index.html)" }
  $z.Dispose()
}
"--- 服务器能否上 GitHub ---"
$r = Invoke-WebRequest -Uri 'https://codeload.github.com/MyPanda-Hash/YINJIA/tar.gz/refs/heads/main' -Method Head -TimeoutSec 20 -UseBasicParsing
"codeload HTTP $($r.StatusCode)"
"""
            rc2, out2, err2 = ps(sess, probe, timeout=180)
            print(out2)
            if err2:
                print("  [stderr]", err2[:400])
            return
        except Exception as exc:  # noqa: BLE001
            print(f"  失败: {type(exc).__name__}: {str(exc)[:200]}")


if __name__ == "__main__":
    main()
