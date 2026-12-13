# `_rd-summary-group-20261210` — 菜单新分类「使用记录汇总表」取证

## 用户口径

> 「为当前的三个试验记录汇总表增加一个分类列。」
>
> 追问后澄清：「不是加分类列是增加一个，数据记录表和实验室记录表这种分类，不是为这三个汇总表增加列。」

⇒ **不是给三张汇总表加字段**，而是给它们在左栏加一个**分类（卡片列）**：
研发管理 › 测试记录 ›「数据记录表」「实验室使用记录表」旁边，新增一列「使用记录汇总表」，
收拢 `测试申请汇总表` / `设备使用汇总表` / `仪器使用汇总表`。

## 改了什么

| 文件 | 改动 |
|---|---|
| `frontend/src/business/menus.js` | `rdLab` 回到 4 张登记表；新增分组 `rdSummary`（标题「使用记录汇总表」，2026-12-10 追加改名），三张汇总页按 测试申请 → 设备使用 → 仪器使用 排列 |
| `frontend/src/business/menus.test.js` | 钉住 `rdTest.children = [rdData, rdLab, rdSummary]`、实验室 4 项、汇总 3 项及顺序 |
| `frontend/src/views/modules/qc/testApplySummary.test.js` | 菜单契约改为「归入使用记录汇总表分类」 |
| `frontend/src/core/views/equipSummaryPage.test.js` / `instrSummaryPage.test.js` | 菜单断言改为新分组，顺带断言旧组里不再残留 |
| `frontend/src/i18n/locales/en.js` | `使用记录汇总表` → `Usage Record Summaries` |
| `docs/design/仪器使用汇总表.md` / `设备使用汇总表.md` | 菜单路径改为新分类 |
| `tools/migrate-menu-summary-group-20261210.sql` | 只对齐菜单覆盖层 `yj_menu_node`：若三张汇总页有覆盖行，`parent_code` 改到 `rdSummary`；无覆盖行/表不存在 ⇒ SKIP（两账套均已执行，本机均 SKIP） |

**没动**：页面组件、路由、`panelCode`、后端接口、权限行、`yj_panel` / `yj_field`。
测试申请汇总表仍复用 `RD_DOM_TEST` 查看权；设备/仪器汇总仍是页面级虚拟面板
`EQUIP_SUMMARY` / `INSTR_SUMMARY`。

## 怎么验的

环境：5173（vite，源码即时生效）+ 登录态 `admin`（测试库）。
脚本：`round-03.mjs`（读卡片分组）、`round-05.mjs`（从新分类点进三张页面）。

| 证据 | 结果 |
|---|---|
| `round-03.png` | 「测试记录」浮层三列：数据记录表 / 实验室使用记录表（4 项）/ **使用记录汇总表（3 项）** |
| `round-05-testApply.png` | 点「测试申请汇总表」→ `#/qc/testApplySummary`，标题「测试申请汇总表」，无 403 |
| `round-05-equip.png` | 点「设备使用汇总表」→ `#/rd/equipSummary`，标题「设备使用汇总表」，无 403 |
| `round-05-instr.png` | 点「仪器使用汇总表」→ `#/rd/instrSummary`，标题「仪器使用汇总表」，无 403 |

测试账套的菜单覆盖层有 224 行（2026-11-19 快照），其中**没有**这三张汇总页的行 ⇒
新分组按代码基线直接出现，且旧组不再有汇总页 —— 与截图一致。

前端契约测试：

```bash
cd frontend
node --test --experimental-test-isolation=none \
  src/business/menus.test.js \
  src/views/modules/qc/testApplySummary.test.js \
  src/core/views/equipSummaryPage.test.js \
  src/core/views/instrSummaryPage.test.js \
  src/business/menuCard.test.js
# 54/54 PASS
```

`npm run build` 通过。

## 注意（并行会话）

本轮期间检测到另一个会话在同一工作区改 `frontend/src/core/views/RecordSheetPanels.vue`
并同步 `backend/src/main/resources/static`。为避免把对方的未完成改动打进静态产物，
**本轮没有同步 `static` / 没有重启 8090**；`5173` 已验证。要在 8090 看到本改动，
需在没有并行改动时重新 `npm run build` → 同步 static（或按部署流程换 jar）。
