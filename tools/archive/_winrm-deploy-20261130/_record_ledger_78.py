#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_record_ledger_78.py — 把部署 #78(2026-11-30 14:35, ref 88c9fca97)写进 deploy/部署台账.md
幂等:已存在「| 78 |」/「## 部署 #78」就跳过。
"""
from pathlib import Path

LEDGER = Path(r"D:\YINJIA-main\deploy\部署台账.md")

ROW = (
    "| 78 | 2026-11-30 14:35 | `deploy_src.py --ref 88c9fca97`<br>(WinRM · basic · 1 提交:"
    "单据明细/档案格**不再省略** —— 列宽按内容自适应 + 关掉 show-overflow-tooltip + 懒渲染格改换行) | "
    "增量(**只换 jar** + 库备份 274.1 MB;本批 0 条迁移) | 0 | "
    "jar `96E7629D…` / `index-B7uA7944.js` / built `2026-11-30 13:51:45` | "
    "jar `B51E3BEB…` / `index-iTD8NX5J.js` / built `2026-11-30 14:35:25` | 910 → **910** | — | "
    "**ALL-OK**(线上明细表逐格量:被切格 0 个) | "
    "`app-20261130-143534.jar` + `pre-deploy-20261130-143528.bak`(274.1 MB) |"
)

SECTION = """
---

## 部署 #78(2026-11-30 14:35)—— 单据明细/档案格不再省略

**范围**:`deploy_src.py --ref 88c9fca97`(WinRM;服务器自拉源码 → mvn+npm 构建 → 备份库 → 停 → 换 jar → 起 → 验收)。
单条提交,纯前端 + 一处列宽口径,无库改动。

### 改了什么(用户口径 2026-11-30「不要出现图一那样格子内信息被省略的情况」)

| 层 | 根因 | 改法 |
|---|---|---|
| 列宽 | `blockCols()` 只按列名给宽(2 字以上中文一律 96px、数值 104px)⇒ 值比列名长就截 | 复用报表那套 `core/report/colWidth`:宽 = max(列名宽, `yj_field.width`, 当前页真实内容宽 + 内边距),上限 360;撞上限的长段落标 wrap |
| 省略号 | Element Plus 给 `show-overflow-tooltip` 的单元格加 `.cell.el-tooltip{white-space:nowrap}`,固定长字段被一刀切 | 明细网格列 `:show-overflow-tooltip="false"`(字已完整显示,不需要悬停) |
| 懒渲染格 | `.cell-lazy / .cell-locked / .inline-computed-value` 自带 nowrap+overflow:hidden+ellipsis | 统一改成换行(`overflow:visible; white-space:normal; overflow-wrap:anywhere`),行高随内容变高 |

档案页(singleDocMode)不动:列宽由 `archColsMap` 按「铺满容器」分配,且可能几千行。

### 三条指纹

| 项 | 部署前 | 部署后 |
|---|---|---|
| jar SHA256 | `96E7629DA3E54FD334CC89F6557669D17B2CE2BF71E68603FC9DAEC557E9A7DB` | **`B51E3BEB0D02EB892B459DB1203FD6D0537A65648D8951ACAF17267B0896E169`**(94.3 MB) |
| 前端入口 | `assets/index-B7uA7944.js` | **`assets/index-iTD8NX5J.js`** |
| 构建时间 | 2026-11-30 13:51:45 | **2026-11-30 14:35:25** |
| `yj_schema_log` | 910 | **910**(本批无迁移) |

### 验收

- 部署脚本第 6 步「登录验证通过(第 1 次探测)」;入口 chunk 变化 ⇒ 前端确实更新。
- **线上 ego 实测**(`http://36.140.66.163:8090`,1440×900,正式库):送料暂收单明细表逐格量
  `clippedCount = 0`;单号 `SL-2026-11-0193`、采购单号 `YJ-20261120-04`、采购订单行号 `1.0000` 全部单行完整。
  截图:`tools/archive/_rail-expand-po-20261202/round-32-detail-prod.png`。
- 本机 5173 扫 送料暂收单 / 来料检验单 / 采购订单 / 采购入库 四个面板:被切格数全 0,行高 31~33(无异常折行)。
- `node --test`:2642/2646(4 条既有红灯与本批无关:手机扫码 `物料码` 2 条、特采链 `chainPoNo` 1 条、活库 `RD_EXTRA_REC_FILE` 1 条)。

### 回滚点

- jar:`C:\\yinjia\\backup\\app-20261130-143534.jar`(`deploy_src.py --rollback-to <路径>`)
- 正式库:`C:\\yinjia\\backup\\pre-deploy-20261130-143528.bak`(274.1 MB;本批 0 迁移,回滚只需换 jar)

### 遗留(下次看)

- `采购订单行号` 在明细里显示成 `1.0000 / 7.0000`(4 位小数):该字段 `data_type` 是数值型,
  按数量精度格式化。行号本应是整数 —— 属**显示口径**问题(不是本次的省略问题),要改需动字段类型/格式化规则,单独立项。
"""


def main() -> None:
    t = LEDGER.read_text(encoding="utf-8")
    if "| 78 |" in t and "## 部署 #78" in t:
        print("[skip] 台账里已有 #78")
        return
    lines = t.splitlines()
    idx = next((i for i, ln in enumerate(lines) if ln.startswith("| 77 | ")), None)
    if idx is None:
        raise SystemExit("[FATAL] 台账表格里找不到 `| 77 |` 行")
    if "| 78 |" not in t:
        lines.insert(idx + 1, ROW)
    out = "\n".join(lines).rstrip("\n") + "\n" + SECTION
    LEDGER.write_text(out, encoding="utf-8", newline="\n")
    print(f"[ok] 已写入台账:#78 表格行(插在 {idx + 2} 行)+ 详细小节")


if __name__ == "__main__":
    main()
