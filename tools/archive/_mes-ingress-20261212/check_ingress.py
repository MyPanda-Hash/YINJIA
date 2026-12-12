"""仅用于本项目 MES 的入站连通性诊断，需 pypsrp 和服务端 Windows PktMon。

只统计开发机到三个既有服务端口的 TCP SYN，不记录报文或改动防火墙。
单次运行期间请勿启动第二个 PktMon 会话。报告只写入已忽略的 _scratch。
使用 Python -I 启动，唯一参数为开发机当前的公网 IPv4。
"""
import ipaddress
import json
import os
from pathlib import Path
import socket
import sys
import threading
import time
from datetime import datetime

ROOT = Path(__file__).resolve().parents[3]
SCRATCH = ROOT / "_scratch"
REPORT = SCRATCH / "mes-ingress-check.json"
SERVER = "36.140.66.163"
PORTS = (8090, 443, 80)

# 服务端先验证连接来源和监视器状态，只清理本次启动的计数与筛选器。
COUNTERS = r"""
$ErrorActionPreference = 'Stop'
$mon = Join-Path $env:windir 'System32\pktmon.exe'
if (!(Test-Path $mon)) { throw 'PktMon unavailable' }
"Server time: $(Get-Date -Format o)"
Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 80,443,8090 |
    Format-Table LocalAddress,LocalPort,OwningProcess
$source = '__SOURCE__'
$clients = Get-NetTCPConnection -State Established -LocalPort 5985 -ErrorAction SilentlyContinue |
    ForEach-Object { $_.RemoteAddress -replace '^::ffff:', '' }
if ($source -notin $clients) {
    "Source address not confirmed by WinRM socket"
    return
}
# 同机回访公网地址只能作为附加对照，云网络不一定支持回环。
foreach ($addr in '127.0.0.1','__SERVER__') {
    foreach ($port in 8090,443) {
        $tcp = [Net.Sockets.TcpClient]::new()
        try {
            $done = $tcp.ConnectAsync($addr, $port).Wait(2000)
            "From ECS to ${addr}:$port connected=$($done -and $tcp.Connected)"
        } catch { "From ECS to ${addr}:$port error=$($_.Exception.GetType().Name)" }
        finally { $tcp.Dispose() }
    }
}
$null = & $mon list
$ErrorActionPreference = 'Continue'
$status = (& $mon status 2>&1 | Out-String).Trim()
$filters = (& $mon filter list 2>&1 | Out-String).Trim()
$filterRc = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
"Prior state: $status"
"Prior filters: $filters"
if ($filterRc -ne 0 -or $filters.Length -gt 150 -or $filters -match '\d|----' -or $status -match '\d|----') {
    throw 'Prior state not clear. No changes.'
}
foreach ($p in 8090,443,80) {
    $name = "MEScheck$p"
    $started = $false
    $added = $false
    "Port $p"
    try {
        & $mon filter add $name -i $source -t TCP SYN -p $p
        if ($LASTEXITCODE -ne 0) { throw 'No filter added' }
        $added = $true
        & $mon start --capture --counters-only --comp nics
        if ($LASTEXITCODE -ne 0) { throw 'Counter session did not start' }
        $started = $true
        "Start: $(Get-Date -Format o)"
        Start-Sleep -Seconds 6
        & $mon counters
        "End: $(Get-Date -Format o)"
    } finally {
        if ($started) { & $mon stop }
        if ($added) {
            $active = (& $mon filter list | Out-String).Trim()
            "Filter: $active"
            $others = @($active -split '\r?\n' | Where-Object {$_ -match '^\s*\d+\s+' -and $_ -notmatch $name})
            if ($active -notmatch $name -or $others.Count -ne 0) {
                throw 'Unexpected filters. Stopped before cleanup.'
            }
            & $mon filter remove
            if ($LASTEXITCODE -ne 0) { throw 'Could not remove temporary filter' }
        }
    }
}
& $mon filter list
'Completed'
"""


def probe(port, stop, results):
    samples = results[port] = []
    for _ in range(20):
        if stop.is_set():
            break
        start = time.monotonic()
        timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
        try:
            with socket.create_connection((SERVER, port), timeout=1.4):
                status = "connected"
        except OSError as exc:
            status = type(exc).__name__
        samples.append([timestamp, status])
        stop.wait(max(0, 2 - (time.monotonic() - start)))


def measure(client, source, report):
    name, _, error = client.execute_ps("hostname")
    if error or name.strip().lower() != "ecs-38508784":
        raise RuntimeError("Unexpected host")
    stop = threading.Event()
    threads = [threading.Thread(target=probe, args=(p, stop, report["client"])) for p in PORTS]
    for t in threads:
        t.start()
    try:
        script = COUNTERS.replace("__SOURCE__", str(source)).replace("__SERVER__", SERVER)
        output, streams, error = client.execute_ps(script)
        report["server"] = output
        report["errors"] = [str(e.reason) for e in streams.error]
        return not error and "Completed" in output
    finally:
        stop.set()
        for t in threads:
            t.join()


def main():
    source = ipaddress.IPv4Address(sys.argv[1])
    if not source.is_global:
        raise ValueError("Expected a public source IPv4 address")
    SCRATCH.mkdir(exist_ok=True)
    report = {"client": {}, "server": "", "completed": False}
    try:
        password = os.environ.pop("YJ_SERVER_PASS")
        sys.path.insert(0, str(SCRATCH / "mes-psrp-client"))
        from pypsrp.client import Client

        with Client(SERVER, username="administrator", password=password, ssl=False,
                    port=5985, auth="negotiate", encryption="always", no_proxy=True,
                    reconnection_retries=0) as client:
            report["completed"] = measure(client, source, report)
    except Exception as exc:
        # 只记异常类型，不序列化认证对象、请求或环境。
        report["error_type"] = type(exc).__name__
    finally:
        REPORT.write_text(json.dumps(report, ensure_ascii=False), encoding="utf-8")
    return 0 if report["completed"] else 1


if __name__ == "__main__":
    sys.exit(main())
