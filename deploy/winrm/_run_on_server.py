"""把归档里的一个探针脚本传到服务器并执行(通用小工具)。
用法:python _run_on_server.py <本地文件> <远端文件名> [参数...]
只做「上传 + node 运行」,不写业务数据。
"""
import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402

CHUNK = 1800
REMOTE_DIR = r"C:\yinjia\jdy-sync-server"


def upload(s, local: Path, remote: str) -> None:
    b64 = base64.b64encode(local.read_bytes()).decode("ascii")
    n = (len(b64) + CHUNK - 1) // CHUNK
    tmp = remote + ".b64"
    s.ps(f"if (Test-Path '{tmp}') {{ Remove-Item '{tmp}' -Force }}")
    for i in range(n):
        part = b64[i * CHUNK:(i + 1) * CHUNK]
        mode = "WriteAllText" if i == 0 else "AppendAllText"
        ps = f"[IO.File]::{mode}('{tmp}', '{part}')"
        last = None
        for _ in range(3):
            try:
                rc, out, err = s.ps(ps)
                if rc == 0:
                    last = None
                    break
                last = err[:150]
            except Exception as e:  # noqa: BLE001
                last = str(e)[:150]
        if last:
            raise SystemExit(f"[失败] 第 {i+1}/{n} 块:{last}")
    rc, out, err = s.ps(rf"""
$b = Get-Content -LiteralPath '{tmp}' -Raw
[IO.File]::WriteAllBytes('{remote}', [Convert]::FromBase64String($b))
Remove-Item '{tmp}' -Force
Write-Output ('UPLOADED ' + (Get-Item '{remote}').Length + ' B')
""")
    print("  " + out.strip())


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    local = Path(sys.argv[1]).resolve()
    name = sys.argv[2]
    extra = " ".join(f'"{a}"' for a in sys.argv[3:])
    s = connect()
    remote = REMOTE_DIR + "\\" + name
    print(f"[1] 上传 {local.name} → {remote}")
    upload(s, local, remote)
    print("[2] 执行")
    rc, out, err = s.ps(f"Set-Location '{REMOTE_DIR}'; node {name} {extra}")
    print(out)
    if err.strip() and "CLIXML" not in err:
        print("[stderr]", err[:400])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
