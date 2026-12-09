"""把本地文件按 base64 上传到服务器指定路径(可选:上传后跑 node)。
用法:
  py upload_file.py <本地文件> <远端绝对路径> [--run-node]
"""
import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402

CHUNK = 1800


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    local = Path(sys.argv[1]).resolve()
    remote = sys.argv[2]
    run_node = "--run-node" in sys.argv

    s = connect()
    b64 = base64.b64encode(local.read_bytes()).decode("ascii")
    n = (len(b64) + CHUNK - 1) // CHUNK
    tmp = remote + ".b64"
    print(f"[1] 上传 {local.name} → {remote} ({local.stat().st_size} B,{n} 块)")
    s.ps(f"if (Test-Path '{tmp}') {{ Remove-Item '{tmp}' -Force }}")
    for i in range(n):
        part = b64[i * CHUNK:(i + 1) * CHUNK]
        mode = "WriteAllText" if i == 0 else "AppendAllText"
        rc, out, err = s.ps(f"[IO.File]::{mode}('{tmp}', '{part}')")
        if rc != 0:
            raise SystemExit(f"[失败] 第 {i+1} 块: {err[:200]}")
    rc, out, err = s.ps(rf"""
$b = Get-Content -LiteralPath '{tmp}' -Raw
[IO.File]::WriteAllBytes('{remote}', [Convert]::FromBase64String($b))
Remove-Item '{tmp}' -Force
Write-Output ('WROTE ' + (Get-Item '{remote}').Length + ' B')
""")
    print("    " + out.strip())
    if run_node:
        d, f = remote.rsplit("\\", 1)
        print("[2] 运行 node " + f)
        rc, out, err = s.ps(f"Set-Location '{d}'; node {f}")
        print(out)
        if err.strip() and "CLIXML" not in err:
            print("[stderr]", err[:1500])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
