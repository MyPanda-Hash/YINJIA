#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_record_ledger.py — 把本次部署(2026-11-30 13:51, ref f0c99b699)写进 deploy/部署台账.md

为什么用脚本写:台账是 append-only 的权威记录,表格行 + 详细小节两处都要动,
手抄一次容易漏(规范要求三条指纹 + 迁移条数 + 剔除理由 + 验收 + 回滚点)。
幂等:已存在「| 77 |」或「## 部署 #77」时直接跳过。
"""
from pathlib import Path

REPO = Path(r"D:\YINJIA-main")
LEDGER = REPO / "deploy" / "部署台账.md"

ROW = (
    "| 77 | 2026-11-30 13:51 | `deploy_src.py --ref f0c99b699`<br>(WinRM · basic · 39 提交 = 本地 38 + 合并 1:"
    "左栏选单三项(订单号只印一个+`...` / 自动宽到列全显示 / **删除展开按钮**)、手机扫码生单类型与物料码信息条、"
    "特采下线、选单窗翻页、品质监控) | 增量(**先库后 jar**:2 条迁移两账套先跑,再备份库 276.1 MB 换 jar) | 2 | "
    "jar `37C6A048…` / `index-BDrPANgy.js` / built `2026-11-29 00:40:51` | "
    "jar `96E7629D…` / `index-B7uA7944.js` / built `2026-11-30 13:51:45` | 908 → **910** | — | "
    "**ALL-OK**(线上 ego 两单:无横滑 / 列全在 / 无展开按钮) | "
    "`app-20261130-135201.jar` + `pre-deploy-20261130-135147.bak`(276.1 MB) |"
)

SECTION = """
---

## 部署 #77(2026-11-30 13:51)—— 左栏选单三项 + 手机扫码 + 特采下线(合并云端后首推)

**范围**:`deploy_src.py --ref f0c99b699`(服务器自拉 GitHub 源码 → 本地 mvn+npm 构建 → 备份库 → 停 → 换 jar → 起 → 验收)。
39 提交 = 本地 38 条(左栏选单 5 条 + 手机扫码/安卓包、选单窗翻页、特采下线链、品质监控、金蝶仓位取证…)
+ 1 条合并提交(云端 `b6b7c2ceb` 的销售出库业务类型回灌修复/部署台账/两处断言修正)。

### 迁移(两账套各 2 条 = 4/4 成功并补登台账)

| # | 脚本 | HSDZ_MES | HSDZ_MES_TEST |
|---|---|---|---|
| 1 | `migrate-saleout-order-no-20261130.sql` | OK:表头销售订单号回填 **5624** 行,自检 5628 张有值 / 多单省略 1414 张 / 漏填 **0** | OK:回填 1 行,自检 5 张有值 / 省略 1 张 / 漏填 0 |
| 2 | `migrate-qc-insp-drop-tc-20261202.sql` | OK:`yj_field(QC_INSP, 特采)` 删 1 行;`qc_insp_detail.特采` 物理列保留并改注明「已停用」 | 同上(删 1 行) |

### 未执行(故意剔除,别当漏跑)

- **迁移链里 493 条历史脚本本地字节与服务器台账哈希不一致**(本地 `tools/db-migrations.txt` 875 条 vs 服务器台账 908 个脚本名):
  这些是历史上脚本被改过、服务器跑的是旧字节。**整链重放 = 把四单/面板登记撞回上一代**(AGENTS §2.5 的 2026-10-05 教训),
  所以本次只跑上面 2 条指定脚本,其余一律不动。
- `migrate-org-from-server-20261111.sql` 继续不跑(会重灌用户/权限并重置口令,存量风险,同 #76 记录)。

### 三条指纹

| 项 | 部署前 | 部署后 |
|---|---|---|
| jar SHA256 | `37C6A048FA49B077381BAAB928BE699093F21FB4E1092830629A3F78C02641A1`(94.3 MB) | **`96E7629DA3E54FD334CC89F6557669D17B2CE2BF71E68603FC9DAEC557E9A7DB`**(94.3 MB) |
| 前端入口 | `assets/index-BDrPANgy.js` | **`assets/index-B7uA7944.js`** |
| 构建时间 | 2026-11-29 00:40:51 | **2026-11-30 13:51:45** |
| `yj_schema_log` | 908 | **910**(+2 本批迁移) |

### 验收

- 部署脚本第 6 步「登录验证通过(第 1 次探测)」,第 7 步三条指纹与预期一致(入口 chunk 变了 ⇒ 前端确实更新)。
- 本地 `FourDocAudit`:HSDZ_MES / HSDZ_MES_TEST 双双 **[PASS]**(四单 73/59/39/165,越界污染 0)。
- **线上 ego 实测**(`http://36.140.66.163:8090`,视口 1155×600,正式库):
  - 送料暂收单:栏宽 609/716、横向滚动 0、6 列全在、**无展开按钮**、多单只印首个号 + `...`
    (实例 `YJ-20261118-07...` 悬停 title = `YJ-20261118-07、YJ-20261114-02、YJ-20261030-03`);
  - 来料检验单:栏宽 660/716、横向滚动 0、7 列全在、无展开按钮。
  - 截图:`tools/archive/_rail-expand-po-20261202/round-24-{recv,insp}-prod-1155.png`。

### 回滚点

- jar:`C:\\yinjia\\backup\\app-20261130-135201.jar`(换回即可,`deploy_src.py --rollback-to <路径>`)
- 正式库:`C:\\yinjia\\backup\\pre-deploy-20261130-135147.bak`(276.1 MB,部署前新打)
- 迁移侧:两个脚本都是幂等 + 自检型;`saleout-order-no` 只填「表头为空」的单(可 `SET NULL` 撤回),
  `qc-insp-drop-tc` 只删 `yj_field` 一行(物理列未删,回滚 = 把该行插回)。

### 环境备注(下次照抄)

- WinRM:服务器只开 **5985(HTTP)**,认证用 **basic**;账号 `administrator`。
- **pywinrm 0.5.0 的 Session 签名变了**(`Session(endpoint, auth=(u,p), transport=...)`,`run_ps` 不再收 `timeout=`):
  仓库 `winrm_client.py` 的写法仍然兼容,不用改代码。
- **requests 会吃 Windows 系统代理**(WinINET `ProxyServer=127.0.0.1:7890`)⇒ 连 5985 会 502。
  跑脚本前必须 `NO_PROXY=36.140.66.163`(no_proxy 同名小写也设上)。
"""


def main() -> None:
    text = LEDGER.read_text(encoding="utf-8")
    if "| 77 |" in text and "## 部署 #77" in text:
        print("[skip] 台账里已有 #77")
        return
    lines = text.splitlines()
    idx = next((i for i, ln in enumerate(lines) if ln.startswith("| 76 | ")), None)
    if idx is None:
        raise SystemExit("[FATAL] 台账表格里找不到 `| 76 |` 行")
    if "| 77 |" not in text:
        lines.insert(idx + 1, ROW)
    out = "\n".join(lines).rstrip("\n") + "\n" + SECTION
    LEDGER.write_text(out, encoding="utf-8", newline="\n")
    print(f"[ok] 已写入台账:#77 表格行(插在 {idx + 2} 行)+ 详细小节")


if __name__ == "__main__":
    main()
