# 取证/探针 — 生单带入金蝶「行关闭状态」(2026-12-05)

对应文档:`docs/development/生单带入金蝶行关闭状态-20261205.md`

## 界面截图(ego 浏览器,2026-12-05)

| 图 | 说明 |
|---|---|
| `生单-金蝶已关闭-分批送料-20261205.png` | **核心证据**:「分批送料 · YJ-20261120-01」—— 行2~5 状态列红标 **金蝶已关闭**、可送上限 **0**、本次送料数量输入框禁用;行1 灰标 `已完成`(金蝶未入库 −20);底部「已选 0 行 · 本次合计 0」。改动前这些行是可勾、可填(截图里第6行能算到 48000) |
| `采购订单-可补0-20261205.png` | 采购订单页 YJ-20261120-01:「送料 已送 0 批 / 剩余 0 / **可补 0**」—— 该单已无可送量 |

截图环境:`vite 5175 → 新后端 8091`(见 `_vite-5175-proxy-8091.config.js`),**不动**用户正在看的 8090/5173;
账套 = 本机正式库 `HSDZ_MES`;复跑脚本 `round-01/04/05/14.mjs`。

## 数据侧探针(全只读,不写金蝶、不写 MES)

| 文件 | 用途 |
|---|---|
| `_q-po-close.mjs` | 单张采购订单的**表头+行全字段** dump(看 `close_state` / `entry_realio_status` 到底什么值) |
| `_q-close-census.mjs` | 近 N 张已审核订单的**行级 close_state 普查**(close_state × 入库状态 × 有无余量 交叉计数) |
| `_q-mat-open-lines.mjs` | 按**物料**跨单找「未关闭且还有未入库量」的订单行(回答"还能挂哪张单") |
| `_q-po-close-state.sql` | MES 侧:`bl_pu_order` 三列是否落地 / 取值分布 / 「关闭且有量」行数 |
| `_q-cols.sql` `_q-pu-fields.sql` `_q-fields.sql` | 列与 `yj_field` 登记(含 visible/hidden) |
| `_q-which-db.sql` `_q-one-po.sql` `_q-state2.sql` `_q-fresh.sql` | 定位「截图是哪个库」/ 单号核对 / 近期更新行的状态新鲜度 |
| `_q-test-target.sql` `_q-open-target.sql` | 挑验证用的单据(关闭有量 / 未关闭有量) |
| `_verify-batchLines.mjs` | **端到端**:分批送料候选接口——关闭行必须 `已完成=true`、`金蝶已关闭=true`、`可送上限=0` |
| `_verify-voucherSources.mjs` | **端到端**:合单选单候选接口——同口径 |

## 跑法(仓库根目录)

```powershell
# 金蝶真实账套
node tools\archive\_erp-guard-20261128\_q-po-lines.mjs prod YJ-20261123-06
node tools\archive\_erp-close-20261205\_q-po-close.mjs YJ-20261123-06
node tools\archive\_erp-close-20261205\_q-close-census.mjs 40
node tools\archive\_erp-close-20261205\_q-mat-open-lines.mjs YJ-SX-003-1 YJ-SX-003-2 YJ-SX-035

# MES(只读 SQL)
$env:YINJIA_SQL_PASS="<密码>"
java "-Dstdout.encoding=UTF-8" -cp tools\lib\mssql-jdbc.jar tools\SqlRunner.java `
  "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true" `
  yinjia env tools\archive\_erp-close-20261205\_q-po-close-state.sql

# 端到端(新代码跑在临时 8091)
cd backend; ..\tools\apache-maven-3.9.9\bin\mvn.cmd -o -DskipTests spring-boot:run "-Dspring-boot.run.arguments=--server.port=8091"
node tools\archive\_erp-close-20261205\_verify-batchLines.mjs     http://127.0.0.1:8091 YJ-20261120-01 YJ-20261121-01
node tools\archive\_erp-close-20261205\_verify-voucherSources.mjs http://127.0.0.1:8091

# 界面截图(见上表)
cd frontend; npx vite --config ..\tools\archive\_erp-close-20261205\_vite-5175-proxy-8091.config.js
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_erp-close-20261205/round-14.mjs')"
```

## 两个坑

1. **`ego page.screenshot()` 返回的是临时文件路径(字符串),不是 Buffer** —— 直接
   `fs.writeFile(dst, buf)` 会把那 62 字节的路径当图片写下去;要 `fs.copyFile(tmp, dst)`。
   截图前先 `Browser.getWindowForTarget` + `Browser.setWindowBounds {windowState:'normal'}`,
   否则窗口最小化时拿到的是占位图。
2. **`SqlRunner` 单条语句输出上限 50 行**;`SET NOCOUNT ON`/`PRINT` 会让同批次后续 SELECT 不执行
   (`execute()` 返 false 且 `updateCount=-1` 会 break)⇒ 脚本里每段用 `GO` 分隔、不要靠 PRINT。
