"""在服务器上跑一段 PowerShell(只读排查用)。
用法: py _run_ps.py "<powershell 脚本>"
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    ps = sys.argv[1]
    s = connect()
    rc, out, err = s.ps(ps)
    print(out)
    if err.strip() and "CLIXML" not in err:
        print("[stderr]", err[:2000])
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
