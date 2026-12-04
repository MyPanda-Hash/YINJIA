# _mix-paper-20261206 — 混料记录纸面(图1 工艺参数)验收证据

任务:`docs/development/混料记录纸面-工艺参数与确认人-20261206.md`(2026-12-06)。

## 文件

| 文件 | 用途 |
|---|---|
| `_Q.java` | 只读探针:`java -cp ..\..\lib\mssql-jdbc.jar _Q.java "<SQL>" [库名]`(默认 `HSDZ_MES`) |
| `_X.java` | 造数/清理探针:`_X.java "<SQL>"`;**只允许打 `HSDZ_MES_TEST`**(内置库名闸门) |
| `dbnorm-prod.txt` | `verify/DbNormAudit.java HSDZ_MES` 的输出(FAIL-7 是**历史欠账**,清单里没有任何 `wo_mixing_list` / 本次 5 列相关项) |
| `ego/round-00…14.mjs` | ego 浏览器取证脚本(按轮次,不覆盖) |
| `ego/*.png` | 对应截图 |

## 复跑

```powershell
# 只读:纸面 11 格取值
cd tools\archive\_mix-paper-20261206
java -cp ..\..\lib\mssql-jdbc.jar _Q.java "SELECT 单据编号, 开始时间, 结束时间, 转速, 物料水分, 确认人, 配方版本 FROM wo_mixing_list WHERE ISNULL(asp_cancel,'N')<>'Y'" HSDZ_MES_TEST

# 界面:ego(8090 打包版;登录工厂选「YINJIA-MES·测试库」)
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_mix-paper-20261206/ego/round-14.mjs')"
```

## 结论(2026-12-06 实测)

| # | 取证 | 结果 |
|---|---|---|
| 1 | `round-05` 旧单 PL2611180001 | 17 列表头逐字对上;11 个单据级格子 `rowspan=5`;第二行起只剩中间 6 列 |
| 2 | `round-06` `POST /api/px/mix/save`(造数草稿 GD-2026-11-0007#5,带 开始 08:31 / 结束 09:12 / 转速 1200 / 水分 8.5%) | `200`,单号 `PL2612040001` |
| 3 | `round-06` `GET /api/px/mix/doc` | `配方版本号=V0001`、`开始时间=2026-12-06 08:31`、`结束时间=09:12`、`转速=1200`、`物料水分=8.5%`、`配料人=admin`、`确认人=admin`、`序号=1` |
| 4 | `round-14` 面板选中该单(最终版式) | 17 列一屏铺满(`horizontalScroll=0`,表宽 968 / 容器 1000),11 格值如上,`r14-final.png` |
| 5 | `round-09/10` 手机混料明细 | 「工艺参数」四格在,开始/结束已预填可改,抬头 `配方版本号=V0001` |

**造数已清理**:`DELETE FROM wo_mixing_list WHERE 工单号=N'GD-2026-11-0007' AND 工单行号=5` ⇒ `[updated] 2`,复查残留 0 行。
