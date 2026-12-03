# 日排产历史格锁定（2026-12-03）

## 用户口径

> 「工单排产还有生产工单中的这个排产日期，当前如果是历史的报工完成量的内容不能再修改。」

追问「已经超过了当天的量的话」，回答：

> 「历史格存在对应的报工就不再修改。」

`ask_user_question` 拍板：**只读，完全不能改** —— 历史日期（< 今天）且当天已有已审报工的格子，
点格不再弹输入框，只提示；空的历史格（报工 0，含 `原计划/0` 欠产格、`/` 区间外格）仍可补填；
今天/未来不受影响。

## 实现

| 层 | 文件 | 改动 |
|---|---|---|
| 前端纯逻辑 | `frontend/src/business/dayPlan.js` | 新增 `isDayPlanLocked(date, today, actual)` = 历史 + 报工>0 |
| 单测 | `frontend/src/business/dayPlan.test.js` | +1 条（历史+报工锁；空历史/今天/未来/无今天不锁） |
| 生产工单 | `WorkOrderList.vue` | `buildRowDayCells` 预计算 `locked`；点格守卫提示；`.dp-plan.locked{cursor:not-allowed}`；tooltip 同句 |
| 工单排产 | `WorkOrderBoard.vue` | `isLocked()` + `startQtyEdit` 守卫 + `dayTitle` 锁定文案 + 同样式 |
| 后端 | `WorkOrderDayPlanService.save` | 二道闸：历史日期 + 该 (行, 工序) 已审报工 > 0 ⇒ 抛 `IllegalArgumentException`（含清空），整笔回滚 |
| i18n | `frontend/src/i18n/locales/en.js` | `该日期已有报工完成量，不能再修改` |
| 文档 | `docs/development/日排产-原计划与报工对照.md` | §9 规则/落点/验证 |

## 验证（ego 浏览器，测试库 `HSDZ_MES_TEST`）

**后端二道闸**（`POST /api/px/scheduleBoard/dayPlan/save`，行 4211 / 成型 / 2026-11-20，该日已报 100）：

```
HTTP 400
{"code":400,"message":"该日期已有报工完成量,不能再修改:GD-2026-11-0010#4 2026-11-20","data":null}
```

**生产工单页**（`round-04-locked.png`）：GD-2026-11-0010 的 `11-20` 格 `4500/100`，
class `dp-plan actual short locked`；点击后 `hasInput: false`，提示「该日期已有报工完成量，不能再修改」。

**空历史格仍可编辑**（`round-05-short.png`）：GD-2026-10-0228 的历史 `11-20` 格为 `/`（无报工），
点击后 `hasInput: true`（编辑框正常打开）。

**工单排产页**（`round-06-board-locked.png`）：开工日期切到 2026-11-24 → 选 2号车间 →
GD-2026-10-0228 的 `11-05` 格 `237/300`，class `dp-plan actual locked`；点击后 `hasInput: false`，
提示同句；整页 `lockedCells = 1`。

**纯逻辑**：`node --test src/business/dayPlan.test.js` → 16/16；
连同 `woBoardColumns` / `workOrderRecipe` → 31/31 通过。

## 复跑

```powershell
cd frontend
node --test src/business/dayPlan.test.js src/business/woBoardColumns.test.js src/views/modules/plan/workOrderRecipe.test.js

# 界面（ego；先登录测试库 YINJIA-MES·测试库）
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_wo-dayplan-lock-20261203/round-04.mjs')"   # 生产工单页
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_wo-dayplan-lock-20261203/round-06.mjs')"   # 工单排产页
```

## 备注

- 8090 已用 `tools/scripts/rebuild-prod.ps1 -SkipFrontend` 重打包重启（新 jar SHA256 `48DE43…`），
  5173（vite）与 8090（jar 内 static）两处行为一致。
- 锁定只针对「日期格里的当天计划量」；行级的「计划开工/完工日期」与「排产快速调整」本次不改口径。
- 历史格上的「报工量」本来就只读，本次锁的是它的**计划量**，避免历史欠产/完成率被改写。
