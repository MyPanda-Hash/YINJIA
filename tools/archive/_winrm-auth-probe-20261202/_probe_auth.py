"""一次性探针:WinRM 认证失败时逐个试账号写法(不改服务器任何东西)。"""
import json
import sys

import winrm

cfg = json.load(open("config.json", encoding="utf-8"))
host = cfg["server"]["host"]
pw = cfg["server"]["pass"]
candidates = [
    "administrator",
    "ecs-38508784\\administrator",
    "36.140.66.163\\administrator",
    ".\\administrator",
]
for user in candidates:
    for transport in ("ntlm", "basic"):
        try:
            s = winrm.Session(f"http://{host}:5985/wsman", auth=(user, pw), transport=transport)
            r = s.run_ps("hostname")
            out = r.std_out.decode("utf-8", "replace").strip()
            print(f"{user!r:35} {transport:6} status={r.status_code} out={out!r}")
            if r.status_code == 0 and out:
                sys.exit(0)
        except Exception as e:  # noqa: BLE001
            print(f"{user!r:35} {transport:6} ERR {type(e).__name__}")
print("ALL-REJECTED")
