"""2026-12-15 · 审批留痕丢失遗留单据取证(只读)。

环境变量:
  YJ_API_BASE  默认 http://36.140.66.163:8090
  YJ_API_USER  登录账号(必填)
  YJ_API_PASS  登录口令(必填)

用法:
  py -3 probe-api.py [--out evidence.json]

只读:不提交审批、不改数据。会:
  1. 查 /api/build 指纹;
  2. 查 JYSJ-2026-12-0048 / 0049、EU-2026-12-0002 / 0008 的 getApprovalHistory;
  3. 取 /api/dashboard/stats 的待办前 50 条,逐单查审批留痕,列出「审批中但 0 行」的单据。
"""
import argparse
import json
import os

import requests


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    base = os.environ.get("YJ_API_BASE", "http://36.140.66.163:8090").rstrip("/")
    user = os.environ["YJ_API_USER"]
    password = os.environ["YJ_API_PASS"]

    s = requests.Session()
    s.trust_env = False  # 不走本机 http_proxy(它会把 36.140.66.163 的请求也接走)
    r = s.post(base + "/api/auth/login", json={"userName": user, "password": password}, timeout=20)
    r.raise_for_status()
    token = r.json()["data"]["token"]
    s.headers.update({"Authorization": "Bearer " + token})

    out = {"build": s.get(base + "/api/build", timeout=20).json().get("data")}
    for panel, doc in (
        ("QC_INSP_REC", "JYSJ-2026-12-0048"),
        ("QC_INSP_REC", "JYSJ-2026-12-0049"),
        ("RD_EQUIP_USE", "EU-2026-12-0002"),
        ("RD_EQUIP_USE", "EU-2026-11-0008"),
    ):
        rr = s.get(base + "/api/px/getApprovalHistory", params={"panelCode": panel, "code": doc}, timeout=30)
        out["history:" + doc] = rr.json()

    stats = s.get(base + "/api/dashboard/stats", timeout=60).json().get("data") or {}
    blocked = []
    for t in stats.get("todos") or []:
        rr = s.get(base + "/api/px/getApprovalHistory",
                   params={"panelCode": t["panelCode"], "code": t["docNo"]}, timeout=30)
        rows = rr.json().get("data") or []
        last = rows[-1] if rows else {}
        # 二级待办最后一条是 APPROVE_L1/L1_PASSED，是正常状态，不算截断
        if not rows or (last.get("action") != "SUBMIT" and last.get("action") != "APPROVE_L1"):
            blocked.append({
                "panel": t["panelCode"], "doc": t["docNo"],
                "pendingAt": t.get("pendingAt"), "pendingBy": t.get("pendingBy"),
                "rows": len(rows), "last": last.get("action"),
            })
    out["approvePending"] = (stats.get("kpis") or {}).get("approvePending")
    out["todosScanned"] = len(stats.get("todos") or [])
    out["blocked"] = blocked

    text = json.dumps(out, ensure_ascii=False, indent=1)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(text)
    print(text)


if __name__ == "__main__":
    main()
