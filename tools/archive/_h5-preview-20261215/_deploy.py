"""H5 预备包。复用 #154 的目标核对及 WinRM 会话。每次只运行一个指定阶段。"""
import argparse
import base64
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "_winrm-20261214"))
from _check import ROOT, server

PACKAGE = ROOT / "deploy/yinjia-h5-preview-2.11.9.zip"
SHA = "38FDB29483527DBF513D667753903A3CF293EE36E1885B87533B6AEB9A45CC07"
WORK = r"C:\yj-deploy\h5-4aa1ed82b-38fdb294"
OUT = ROOT / "_scratch/h5-gateway"
PREAMBLE = rf"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:COMPUTERNAME -ne 'ECS-38508784') {{throw 'Host'}}
$dir = '{WORK}'
$zip = "$dir\{PACKAGE.name}"
$app = "$dir\preview"
$sha = '{SHA}'
"""
INSPECT = r"""
"TIME " + (Get-Date -Format s)
"SERVICE " + (Get-CimInstance Win32_Service -Filter "Name='YinjiaMesH5'" |
    ForEach-Object { "$($_.State) $($_.StartMode) PID=$($_.ProcessId)" })
"TASK " + (Get-ScheduledTask -TaskName 'YINJIA-MES').State
"SSTP " + (Get-Service -Name SstpSvc).Status
Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 80,443,8090,18443 |
    ForEach-Object { "LISTEN $($_.LocalAddress) $($_.LocalPort) $($_.OwningProcess)" }
foreach ($file in @($dir,$zip,$app,'C:\Program Files\YinjiaMesH5')) {
    "EXISTS $file " + (Test-Path -LiteralPath $file)
}
if (Test-Path -LiteralPath $zip) {
    "ZIP " + (Get-FileHash -LiteralPath $zip).Hash
}
foreach ($command in 'sqlcmd.exe','node.exe','curl.exe') {
    "TOOL $command " + [bool](Get-Command $command -ErrorAction SilentlyContinue)
}
"BACKUP " + ((Get-ChildItem 'C:\yinjia\backup' -File |
    Where-Object Name -Match '^app-.*\.jar$|^pre-deploy-.*\.bak$' |
    Sort-Object LastWriteTime -Descending | Select-Object -First 6 -ExpandProperty Name) -join ',')
"""


def upload(s, data, record):
    # Avoid Windows command-line limits. Only the ZIP goes to stdin on this WinRM session.
    script = PREAMBLE + r"""
if (Test-Path -LiteralPath $dir) { throw 'Existing staging directory' }
New-Item -ItemType Directory -Path $dir | Out-Null
$file = [IO.File]::Open($zip, 'CreateNew', 'Write', 'None')
try { [Console]::OpenStandardInput().CopyTo($file) } finally { $file.Dispose() }
if ((Get-FileHash -LiteralPath $zip).Hash -ne $sha) { throw 'Zip mismatch' }
Write-Output 'UPLOADED'
"""
    encoded = base64.b64encode(script.encode("utf-16le")).decode("ascii")
    protocol = s._s.protocol
    shell = protocol.open_shell()
    try:
        cmd = protocol.run_command(shell, "powershell.exe",
                                   ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
                                   console_mode_stdin=False)
        try:
            chunk = 96 * 1024
            for offset in range(0, len(data), chunk):
                end = min(offset + chunk, len(data))
                protocol.send_command_input(shell, cmd, data[offset:end], end=end == len(data))
                if offset % (16 * chunk) == 0 or end == len(data):
                    record(f"SENT {end}/{len(data)}")
            stdout, _, rc = protocol.get_command_output(shell, cmd)
            if rc or b'UPLOADED' not in stdout:
                raise RuntimeError("transfer")
            record("ZIP " + SHA)
        finally:
            protocol.cleanup_command(shell, cmd)
    finally:
        protocol.close_shell(shell)


def run(mode, record):
    data = PACKAGE.read_bytes()
    if hashlib.sha256(data).hexdigest().upper() != SHA:
        raise ValueError("package")
    s = server()
    record("CONNECTED")
    if mode == "UPLOAD":
        return upload(s, data, record)
    if mode == "INSPECT":
        script = INSPECT
    else:
        script = "if ((Get-FileHash -LiteralPath $zip).Hash -ne $sha) {throw 'ZIP'}\n"
        if mode == "STAGE":
            script += r"""
if (Test-Path -LiteralPath $app) { throw 'Existing extraction' }
Expand-Archive -LiteralPath $zip -DestinationPath $app
"""
            mode = "CHECK"
        # Verify the staged files again before executing the installer.
        with ZipFile(PACKAGE) as z:
            for name in z.namelist():
                digest = hashlib.sha256(z.read(name)).hexdigest()
                script += rf"""if ((Get-FileHash -LiteralPath "$app\{name}").Hash -ne '{digest}') {{throw 'File'}}""" + "\n"
        script += rf"""
try {{
    & "$app\Install.ps1" {mode}
}} catch {{
    "FAIL LINE " + $_.InvocationInfo.ScriptLineNumber + " " + $_.Exception.GetType().Name
    "FAIL ID " + ($_.FullyQualifiedErrorId -replace '[^a-zA-Z0-9 ,._-]','')
    exit 1
}}
"""
    rc, output, _ = s.ps(PREAMBLE + script)
    for line in output.splitlines():
        if line.startswith(("TIME ", "SERVICE ", "TASK ", "SSTP ", "LISTEN ", "EXISTS ", "ZIP ",
                            "BACKUP ", "TOOL ", "CHECK ", "AFTER ", "HTTPS-OK ", "RESULT: ", "FAIL ")):
            record(line)
    if rc or (mode != "INSPECT" and "RESULT: " not in output):
        raise RuntimeError("step")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["INSPECT", "UPLOAD", "STAGE", "CHECK", "GO", "VERIFY"])
    mode = parser.parse_args().mode
    OUT.mkdir(exist_ok=True, parents=True)
    with (OUT / "remote-status.log").open("a", encoding="utf-8") as fp:
        def record(line):
            print(line, file=fp, flush=True)
        record(mode)
        try:
            run(mode, record)
            record("DONE " + mode)
        except Exception as exc:
            record("STOP " + type(exc).__name__)
            raise SystemExit(1)
