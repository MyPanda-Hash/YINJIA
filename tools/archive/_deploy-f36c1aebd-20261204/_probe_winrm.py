# -*- coding: utf-8 -*-
"""打印 WinRM 连接的详细错误,区分「密码不对」「账号锁定」「认证方式被禁」。"""
import json
import sys
from pathlib import Path

import winrm

cfg = json.loads(Path("deploy/winrm/config.json").read_text(encoding="utf-8-sig"))
s = cfg["server"]
for transport in ("basic", "ntlm"):
    print(f"=== transport={transport} user={s['user']} ===")
    try:
        sess = winrm.Session(
            f"http://{s['host']}:{s['winrm_port']}/wsman",
            auth=(s["user"], s["pass"]),
            transport=transport,
        )
        r = sess.run_cmd("hostname")
        print("rc=", r.status_code, "out=", r.std_out.decode("gbk", "replace").strip(),
              "err=", r.std_err.decode("gbk", "replace").strip()[:400])
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        print(type(e).__name__, ":", msg[:1200])
        resp = getattr(e, "response", None)
        if resp is not None:
            body = getattr(resp, "_content", b"")
            print("HTTP", getattr(resp, "status_code", "?"), body[:1500])
sys.exit(0)
