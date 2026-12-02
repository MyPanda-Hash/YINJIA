# 混料记录 · 单据式列表 —— 取证脚本与截图（2026-12-02）

任务：把「生产过程 → 混料记录」（`WO_MIXING_LIST`）改成单据式列表（单据为父行、物料为子行、
投料数量逐行记）。文档见 `docs/development/混料记录-单据式列表-20261202.md`。

## 截图（本轮定稿）

| 文件 | 说明 |
|---|---|
| `screen-1523.png` | **开发机真实窗口**（1536px 屏、内容区 1264px）：16 列一屏铺满，不横向滚动 |
| `screen-1680.png` | 1920 屏宽度（内容区 ≈1680px）：文字列自动变宽，同样的数据 |

截图方式见下面「make-screenshot 的坑」——**不是** `page.screenshot`。

## Q.java / Q2.java（库侧只读取证）

```powershell
cd tools\archive\_mix-record-20261202
# 默认连 HSDZ_MES;要看测试库加 YINJIA_SQL_DB=HSDZ_MES_TEST
java "-Dstdout.encoding=UTF-8" -cp "..\..\lib\mssql-jdbc.jar" Q.java
$env:YINJIA_SQL_DB="HSDZ_MES_TEST"; java "-Dstdout.encoding=UTF-8" -cp "..\..\lib\mssql-jdbc.jar" Q2.java
```

- `Q.java`：`wo_mixing_list` 的规模/单据数/无单号行、按单据分组的行数与应投/实投合计、物料行样例、
  以及物料在 `bs_inv` 里的规格型号/计量单位。
- `Q2.java`：`PL2610210002` 的逐行明细 —— 证明老系统那批里有一行
  `工单号/序号/物料编号` 全 NULL、`计划用量=1` 的**合计占位行**（本次在服务端剔除，不算物料、不进合计）。

结论（2026-12-02 实测）：正式库 `HSDZ_MES` 该表 **0 行**；测试库 `HSDZ_MES_TEST` **19 行 / 6 组**
（5 张已保存单 + 1 组未保存草稿：`GD-2026-10-0089#3`）。

## ego 脚本（`round-01..23.mjs`）

界面验证地址 `http://localhost:5173/#/panelx/list/WO_MIXING_LIST`（vite 源码版）+ 8090 后端；
账套 **YJ_TEST**（正式库是空表，只能验空状态）。

| 脚本 | 作用 |
|---|---|
| `round-01` | 首屏（当时还在 YJ 正式库 ⇒ 空状态；核对表头） |
| `round-02/03` | 登录页结构探查、切 YJ_TEST（工厂下拉里是「YINJIA-MES·测试库」，不是 `YJ_TEST` 字样） |
| `round-04` | 单据级列合并证据（首行 `rowspan=[5,5,5,5,5,5,5,5,5]`，物料列 `1`） |
| `round-05/06` | 全量 6 组 / 关键字查询 / 清空复原 |
| `round-09` | 剔除「合计占位行」后复验：18 行、组跨度 `5,2,2,2,2,5`、页脚 768.052 / 483.772 |
| `round-10/11` | 新窗口复测 —— 用来判定"截图失败"是环境问题（任何页面都超时） |
| `round-12` | 把 ego 登录态**还原成正式账套 YJ** |
| `round-13/14` | 截图排障：`Page.stopLoading` + 窗口 bounds + CDP 直取，全部超时（窗口无表面可抓） |
| `round-15/16` | 摆好页面 / 打印工厂下拉候选（顺手修掉"用 YJ_TEST 字样找选项"的错） |
| `round-17` | 登录 + 打开页面 + 表格滚到指定位置（`SCROLL=top|bottom`） |
| `round-18` | **DOM → PNG**（`modern-screenshot`），第一次成功出图 |
| `round-19..23` | 画布宽度/列宽迭代：2000px 全列 → 发现 1264px 内容区塞不下 18 列 → 定稿 16 列 + 数量列紧跟物料 |

## make-screenshot 的坑（下次直接用这套）

`page.screenshot()` 与 `page.cdp('Page.captureScreenshot')` 在本机对**任何**页面都超时：
`a main-frame navigation had started but not committed`（连登录页、仪表盘也一样；`Page.stopLoading`
能成功，说明 CDP 通、只是合成器不出帧）。改用**页面内 DOM→PNG**：

```js
// 1) 先解除 el-table 的内部滚动(否则只画可见的十来行)
const st = document.createElement('style')
st.id = 'shot-override'
st.textContent = `
  .mr-table.el-table { max-height: none !important; }
  .mr-table .el-table__body-wrapper,
  .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; }
  .mr-table .el-table__body { height: auto !important; }
`
document.head.appendChild(st)
// 2) DOM → dataURL,回 Node 侧写文件
const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')   // vite 预打包产物
const dataUrl = await mod.domToPng(document.querySelector('.mr-page'), { scale: 1.7, backgroundColor: '#f5f7fa' })
```

⚠ `modern-screenshot` **不画 input 的 placeholder**（截图里搜索框是空的，实际界面有灰字提示）；
想看到文字就往 `value` 里填真实内容，别为了截图造假数据。
