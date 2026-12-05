"""探针:二分出服务器 WinRM 能用多大的「单条 PowerShell 命令」。
只读——只在 C:\\yj-deploy 下写临时文件,不动应用。
用法:python _probe_winrm_chunk.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from winrm_client import connect  # noqa: E402


def try_size(s, n: int) -> tuple[bool, str]:
    """发一条长度约 n 字符的 PS 命令,返回 (成功, 错误摘要)"""
    payload = "A" * n
    ps = f"$x = '{payload}'; Write-Output ('LEN=' + $x.Length)"
    try:
        rc, out, err = s.ps(ps)
        if rc == 0 and "LEN=" in out:
            return True, out.strip()
        return False, (err or out)[:160]
    except Exception as e:
        return False, str(e)[:160]


s = connect()
print("[ok] 已连接", flush=True)

for n in (200, 500, 1000, 2000, 4000, 6000, 8000, 12000, 16000, 24000):
    ok, msg = try_size(s, n)
    print(f"  {n:>6} 字符 → {'OK  ' if ok else 'FAIL'} {msg}", flush=True)
    if not ok:
        print(f"\n[结论] 单条命令在 {n} 字符时失败,安全块 ≤ 上一次通过值的 60%", flush=True)
        break
