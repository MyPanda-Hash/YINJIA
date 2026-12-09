"""上传一个 .ps1 到服务器并执行(只读排查用)。
用法: py _run_ps_file.py <本地 .ps1>
"""
import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402

CHUNK = 1800
REMOTE = r"C:\yinjia\_probe-run.ps1"


def upload(s, local: Path) -> None:
    b64 = base64.b64encode(local.read_bytes()).decode("ascii")
    n = (len(b64) + CHUNK - 1) // CHUNK
    tmp = REMOTE + ".b64"
    s.ps(f"if (Test-Path '{tmp}') {{ Remove-Item '{tmp}' -Force }}")
    for i in range(n):
        part = b64[i * CHUNK:(i + 1) * CHUNK]
        mode = "WriteAllText" if i == 0 else "AppendAllText"
        s.ps(f"[IO.File]::{mode}('{tmp}', '{part}')")
    rc, out, err = s.ps(rf"""
$b = Get-Content -LiteralPath '{tmp}' -Raw
[IO.File]::WriteAllBytes('{REMOTE}', [Convert]::FromBase64String($b))
Remove-Item '{tmp}' -Force
""")
    if rc != 0:
        raise SystemExit(f"[上传失败] {err[:300]}")


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    local = Path(sys.argv[1]).resolve()
    s = connect()
    print(f"[1] 上传 {local.name} → {REMOTE}")
    upload(s, local)
    print("[2] 执行")
    rc, out, err = s.ps(f"Set-Location 'C:\\yinjia'; powershell -NoProfile -ExecutionPolicy Bypass -File '{REMOTE}'")
    print(out)
    if err.strip() and "CLIXML" not in err:
        print("[stderr]", err[:2000])
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
