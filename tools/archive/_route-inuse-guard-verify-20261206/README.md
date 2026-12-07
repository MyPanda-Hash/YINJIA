# 工艺路线「在用不许改工序」——复验取证(2026-12-06)

> 被验提交:`d64da4e7c feat: 工艺路线在用不许改工序(在用 = 还挂着未完工工单)`
> 口径与实现:`docs/development/工艺路线-在用不许改工序-20261204.md`
> 结论:**PASS**(闸门生效、无假阳性、测试数据未变)

## 1. 环境

| 项 | 值 |
|---|---|
| 后端 | 本机 8090,`yinjia-mes-backend-0.1.0.jar` 构建于 2026-12-06 15:38:52(含 `BOOT-INF/classes/com/yinjia/mes/service/RouteUsage*.class`) |
| 前端 | `http://localhost:5173`(vite,源码即时生效) |
| 账套 | 登录工厂 **YJ_TEST** = `HSDZ_MES_TEST` |
| 账号 | admin / 123456 |

> 📷 **截图只留本地,不入库**(用户口径 2026-10-15「截图一律不入库」,见 `.gitignore`)。
> 本次实拍在 `C:\Users\vigna\ego\route-inuse-guard-20261206\`(同目录下 `shots/` 是副本,同样只在本机),
> 文件名见下表「证据」列;文字结论与接口输出(已入库)足以复跑。

## 2. 结果总表

| # | 场景 | 期望 | 实测 | 证据 |
|---|---|---|---|---|
| ① | 弃审 **在用** 路线 `GY-CB-STD`(21 张未完工) | 409 | **409**「…正在被 21 张未完工工单使用(GD-2026-11-0027#1、…),不能弃审(修改)。…」 | `shots/06-unaudit-blocked-409.png`、`probe-output.txt` ① |
| ② | 弃审 **在用** 路线 `GY-2026-11-0001`(11 张未完工) | 409 | **409**(点名 11 张) | `shots/07-second-inuse-blocked.png` |
| ③ | 保存 **在用** 路线 + 工序原样(只改表头/备注口径) | 放行(不得报"不能修改工序") | 闸门放行,落到下一道门「已审核单据不可保存」 | `probe-output.txt` ② |
| ④ | 保存 **在用** 路线 + 加一道「投料」 | 409 | **409**「…不能修改工序(增删/排序/换算率)。…」 | `probe-output.txt` ③ |
| ⑤ | 保存 **在用** 路线 + 换算率 1→1.5 | 409 | **409**(同文案) | `probe-output.txt` ④ |
| ⑥ | 保存 **在用** 路线 + 工序名 切炭→切炭X | 409 | **409**(同文案) | `probe-output.txt` ⑤ |
| ⑦ | 审核 / 弃审 **没在用** 的 `GY-001` | 200 / 200 | **200 / 200**,测完回到草稿 | `shots/11-gy001-audited.png`、`shots/12-gy001-back-to-draft.png`、`guard-test-output.txt` ② |
| ⑧ | 前端护栏单测 | 4 条全绿 | **4/4 pass** | `node --test frontend/src/views/modules/plan/routeUsageGuard.test.js` |
| ⑨ | 复跑既有复验脚本 `_route-inuse-guard-20261204/guard-test.ps1` | PASS | **RESULT: PASS** | `guard-test-output.txt` |

界面侧的复现路径(截图所见):`#/panelx/list/ROUTE` → 左栏选中路线 → 工具栏「审批 ▾ → 弃审 → 确定」。
在用的路线当场弹红条拦下,单据状态仍是「已审核」;没用过的路线「审核 / 弃审」都执行成功。

## 3. 说明(本次没覆盖 / 已知边界)

1. **「作废」在本面板不可达**:`callButton ROUTE/作废` 返回「未定义按钮规则:作废」——
   `voidDoc` 里那处 `ensureRouteNotInUse(no, "作废/删除")` 属防御性闸门,**不是**本面板能点到的入口
   (`ROUTE` 只有「删除 / 删除单据」)。本次**没有**点「删除单据」实测:它是破坏性动作,
   且已审核路线本来就删不掉(状态门),不构成这次改动的验收点。
2. **「保存」在界面上点不到**:在用路线一定是已审核(工单只能结转到已审核路线),已审核时「保存」置灰,
   所以界面上唯一的"改工序"入口就是「弃审」——正是 ① 被拦的这一下;④⑤⑥ 用接口复验同一道闸门,
   证明即便绕过界面也拦得住。
3. **`GY-001` 测试账套里有 2 组重复工序(下料/车削/检验 ×2)是存量数据**,与本提交无关
   (测前 `db-state` 就是 6 行);本次只在它身上做了「审核 → 弃审」,已回到草稿。
4. 测试前后数据库一致(`db-state-after.txt` 与测前同值):`GY-CB-STD` 3 行 / 在用 21 张、
   `GY-2026-11-0001` 2 行 / 在用 11 张、各路线有效行数 3/6/8/6/2/1/4/2 未变。

## 4. 复跑

```powershell
# ① 前端护栏(4 条)
cd frontend; node --test src/views/modules/plan/routeUsageGuard.test.js

# ② 接口闸门(测试账套;被拦的请求不改数据,放行的只做可回退动作)
node tools/archive/_route-inuse-guard-verify-20261206/probe.mjs

# ③ 数据侧核对(只读)
java -Dstdout.encoding=UTF-8 -cp tools/lib/mssql-jdbc.jar tools/archive/_route-inuse-guard-verify-20261206/RouteStateProbe.java
```

> `RouteStateProbe.java` 里的连接串/账号与 `backend/src/main/resources/application.yml` 同源(本机开发库),
> 只做 SELECT。
