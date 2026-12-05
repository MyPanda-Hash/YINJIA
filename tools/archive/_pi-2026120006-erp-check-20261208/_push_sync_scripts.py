"""把本地 deploy 下的同步脚本传到服务器 C:\\yinjia\\jdy-sync-server\\(同 patch_jar 的分块手法)。
只碰同步器脚本,不动 jar / 不动数据库。
用法:python _push_sync_scripts.py
"""
import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]          # 仓库根
SRC = ROOT / "deploy"
REMOTE_DIR = r"C:\yinjia\jdy-sync-server"
CHUNK = 1800

FILES = ["pur-ret-sync.mjs", "sync.mjs"]


def upload(s, local: Path, remote: str) -> None:
    b64 = base64.b64encode(local.read_bytes()).decode("ascii")
    n = (len(b64) + CHUNK - 1) // CHUNK
    tmp = remote + ".b64"
    print(f"  [上传] {local.name} {local.stat().st_size} B → {n} 块", flush=True)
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
                last = err[:160]
            except Exception as e:                     # noqa: BLE001
                last = str(e)[:160]
        if last:
            raise SystemExit(f"[失败] {local.name} 第 {i+1}/{n} 块:{last}")
    rc, out, err = s.ps(rf"""
$out = '{remote}'
if (Test-Path $out) {{ Copy-Item $out ($out + '.bak-20261208') -Force }}
$b = Get-Content -LiteralPath '{tmp}' -Raw
[IO.File]::WriteAllBytes($out, [Convert]::FromBase64String($b))
Remove-Item '{tmp}' -Force
Write-Output ('OK sha=' + (Get-FileHash $out -Algorithm SHA256).Hash + ' size=' + (Get-Item $out).Length)
""")
    print("       " + out.strip(), flush=True)


def main() -> int:
    s = connect()
    rc, out, err = s.ps(f"Test-Path '{REMOTE_DIR}'")
    if "True" not in out:
        print(f"[失败] 远端目录不存在:{REMOTE_DIR}")
        return 1
    rc, out, err = s.ps("Test-Path 'C:\\yinjia\\jdy-sync-server\\node_modules\\mssql'")
    print("[依赖] node_modules/mssql 存在 =", out.strip(), flush=True)
    for name in FILES:
        local = SRC / name
        if not local.exists():
            print(f"[跳过] 本地没有 {name}")
            continue
        upload(s, local, REMOTE_DIR + "\\" + name)
    print("[完成]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
