"""在本机对 _read.py 的 2026-12-17 快照分组并交叉核对。禁止用于自动删单。"""
from collections import Counter
from datetime import datetime
from pathlib import Path
import csv
import json
import re

from _read import HEADS, OUT, ROOT


def load(name):
    return json.loads((OUT / (name + ".json")).read_text(encoding="utf-8"))


def correct_time(value):
    if value and value.startswith("Sep "):
        return datetime.strptime(value[4:], "%d %Y %I:%M%p").replace(month=9).isoformat()
    return value


def on_minute(value):
    return value and re.search(r":00(?:\.0+)?$", value)


names = dict(zip(HEADS, "生产领料单 采购入库单 产成品入库单 销售出库单 其他入库单 其他出库单 生产退料单 销售退货单 调拨单 盘点单".split()))
pairs, refs, loose, missing, same_item, ledger = load("extras")
incoming, outgoing, mobile, bins = load("flows")
assert len(pairs) == 56 and all(x["matched"] and x["inDate"][:10] == x["outDate"][:10] for x in pairs)
peer = {p["ll"]: p["rk"] for p in pairs}
peer.update({p["rk"]: p["ll"] for p in pairs})
assert len(peer) == 112
linked = {p["doc"]: p["refs"] for p in refs}
flows = {p["doc"]: p for p in ledger}
assert {x["单据编号"]: x["n"] for x in incoming + outgoing if x["src"]} == {k: v["n"] for k, v in flows.items()}
assert not missing and not bins
kinds = ["领料补录", "配对入库", "模拟领料", "销售测试", "负库存配平", "待核草稿", "金蝶旧批", "金蝶同步", "业务关联"]
rows, excluded, seen = [], [], set()
for h, label in names.items():
    src = ROOT / "tools/archive/_dump-out/kingdee-data-1014" / ("bd_" + h + ".csv")
    old = set()
    if src.exists():
        with src.open(encoding="utf-8-sig", newline="") as f:
            old = {x["单据编号"] for x in csv.DictReader(f)}
    meta, docs = load(h)
    assert len(docs) == meta[0]["n"]
    for r in docs:
        no, day, user = r["单据编号"], r["单据日期"], r.get("asp_user1", "")
        assert no not in seen
        seen.add(no)
        flow = flows.get(no, {})
        count = flow.get("n", 0)
        if r.get("asp_cancel") == "Y" or r.get("canceled") == "Y":
            excluded.append([no, label, day, user, r.get("asp_cancel"), r.get("canceled"), count])
            continue
        status = "缺状态" if "canceled" not in r else "已审核" if r.get("shr") else "审批中" if r.get("pending") == "Y" else "草稿"
        erp = r.get("ERP单号")
        note = r.get("note", "")
        source = peer.get(no) or r.get("加工单号") or r.get("来源单号")
        if no in peer:
            k = 0 if h == "material_out" else 1
            assert r["shsj"].endswith("17:30:00") and count == 1 and not erp
            reason = "补录领料与入库流水逐项相抵"
        elif user == "wo-pick-20261018":
            k, reason = 2, "脚本模拟领料，工单仍引用"
            assert linked[no] == 1 and not count
        elif user == "test-seed" or no == "TEST-SALE-001":
            k = 3
            assert "测试" in note
            reason = "备注标注测试数据" if user else "推送测试，备注中的金蝶号另有同号单"
            if not user:
                source = "XSCK-20260916-00002"
        elif note.startswith("负库存配平"):
            k, reason = 4, "负库存补至 1，影响历史结存"
        elif user.lower() == "admin" and status == "草稿" and not erp:
            k = 5
            reason = ("无明细" if not r.get("n") else "移动端扫码" if "扫码" in note else "有来源关联") + "，用途待核"
        elif user in ("试运行", "jdy-sync") and erp == no:
            assert r.get("是否已转ERP") == "是"
            if user == "jdy-sync":
                assert r.get("外部数据ID")
            if no in old:
                k, reason = 6, "10月14日归档同号，ERP同号"
                if user == "jdy-sync":
                    reason = "旧批同号，现由金蝶同步"
            else:
                assert user == "jdy-sync"
                k, reason = 7, "金蝶同步，有外部数据ID"
            if no == "XSCK-20260916-00002":
                assert same_item == [{"n": 0}]
                reason = "测试备注提及，存货编码不同，保留"
        else:
            k = 8
            if h == "material_out":
                assert any(x.get("领料单号") == no for x in mobile)
                reason = "当日手机扫码生成，有工单"
            elif h == "finish_in":
                assert "自制" in note
                reason, source = "当日自制检验生成", "ZZJY-2026-12-0006"
            else:
                assert h == "purchase_in" and r.get("links")
                reason = "采购链关联，已转ERP" if erp else "采购链关联，待审"
        ops = [v for key, v in [("asp_user1","制单"),("asp_user2","修改"),("shr","审核"),("转ERP操作人","转ERP")]
               if r.get(key, "").lower() == "admin"]
        ops += [v for tag, v in [(r.get("lineAdmin"),"明细"),(r.get("adminOp"),"审批"),(flow.get("adminLines"),"流水")] if tag]
        created = correct_time(r.get("创建时间"))
        times = [v for t, v in [(created,"创建"),(r.get("asp_time1"),"写入"),(r.get("shsj"),"审核"),
                                (r.get("asp_time2"),"修改")] if on_minute(t)]
        rows.append([no, label, kinds[k], day, status, source, reason, user, r.get("asp_time1"),
                     created if created and len(created)>10 else None, r.get("shr"), r.get("shsj"),
                     r.get("是否已转ERP") or "未标记", erp, r.get("转ERP操作人"), r.get("n",0), count,
                     flow.get("firstAt"), "、".join(ops), "、".join(times), r.get("asp_user2"),
                     r.get("asp_time2"), r.get("events",0), r.get("links",0), linked.get(no,0),
                     flow.get("roundLines",0), r.get("领用人") or r.get("经手人")])
rows.sort(key=lambda x:(kinds.index(x[2]),x[1],x[3],x[0]), reverse=False)
orphan = [[x["doc"], x["dt"], x["u"], x["n"]] for x in loose]
assert set(flows) - seen == {x[0] for x in orphan}
assert set(peer).issubset({r[0] for r in rows})
assert len(rows) == 7523 and len(excluded) == 912
assert sum(x[1] == "生产领料单" for x in rows) == 578
assert sum("LL2610170008" <= x[0] <= "LL2610210009" for x in rows if x[2] == kinds[0]) == 33
print(Counter(x[2] for x in rows))
print("有流水的停用或作废单数、流水行数", sum(bool(x[-1]) for x in excluded), sum(x[-1] for x in excluded))
print("各类流水行数", {k: sum(r[16] for r in rows if r[2] == k) for k in kinds})
(OUT / "review.json").write_text(json.dumps([list(names.values()), kinds, rows, excluded, orphan], ensure_ascii=False), encoding="utf-8")
