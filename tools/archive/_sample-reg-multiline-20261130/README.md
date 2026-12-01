# 送样登记表「内部检测目录」显示多行文本（2026-11-30）

> 用户口径：「样品检验的送样登记表表格需要能够显示多行文本。」
> 附截图红框两列：`测试周期`（`2-3个工作日出数据，5...`）、`检测标准备注`（被省略号截断）。

## 结论

`SAMPLE_REG`（送样登记表）明细页签「内部检测目录」的 **测试周期 / 检测标准备注** 两列改为 **多行文本**：
单元格按列宽自动折行、行高随内容长高，整段可见；点格进入编辑是可自撑高的 `textarea`（可输入换行）。
其余列（序号 / 检测元素 / 检出限 / 误差 / 测试方法 / 收费 / 检测标准 / 备注）渲染观感不变。

## 根因（两层，缺一层都不成）

1. **字段类型是「文本」** ⇒ 前端按单行渲染：`PanelxList.vue` 的 `.detail` 表格里 `.cell-lazy` 是
   `white-space:nowrap` + `text-overflow:ellipsis`，一行装不下就省略号，只有点开编辑才看得到全段
   （与 2026-10-15「需要点击后才能显示多行」同一类现象）。
2. **列宽只按列名标签字数推算**（`colW`），`yj_field.width` 对明细/档案表格完全不生效
   ⇒ 就算改成多行文本，19 个字落在 81px 列里会折成 5 行、整行高 97px（实测）。
   报表格另有 `fitColWidth` 才认 width，明细表没有。

## 改动

| 层 | 文件 | 说明 |
|---|---|---|
| 元数据（两账套均已执行） | `tools/migrate-sample-reg-multiline-20261130.sql`（已登记 `tools/db-migrations.txt`） | 两列 `data_type → 多行文本`；登记展开宽度 `测试周期 160 / 检测标准备注 240`。幂等 + 三态自检 |
| 前端纯函数 | `frontend/src/core/panel/detailColWidth.js` | 原 `colW` 逻辑抽成 `labelColWidth`；新增 `detailColWidth`：**只有「多行文本」列认 `yj_field.width`**（封顶 360），其余类型一字不动 |
| 前端渲染层 | `frontend/src/core/views/PanelxList.vue` | `blockCols` 的列宽改走 `detailColWidth`；报表 `reportColW` 改走 `fitColWidth(labelColWidth(...))`（口径不变） |
| 单测 | `frontend/src/core/panel/detailColWidth.test.js`、`frontend/src/core/report/colWidth.test.js` | 钉住普通列不漂移 / 多行文本列认 width / 渲染层真接了 |
| 静态产物 | `backend/src/main/resources/static/**` | `npm run build` 后镜像同步（`index.html` + 全量 chunk），8090 已换上新前端 |

**不动**：`检测标准` / `检测元素`（`place='query,detail'`，改多行文本会连带改「查询」弹窗控件）；
`备注`（截图里为空；实测 25 字备注在窄列会折 7 行、把行撑到 169px，收益不抵代价，保持单行省略号）。

## 验证（ego 浏览器，8090 打包版 + 测试库 YJ_TEST）

改前（`round-02-before-1400.png` / `round-01-before.png`）：

| 列 | 渲染宽 | white-space | text-overflow | 行高 | 截断 |
|---|---|---|---|---|---|
| 测试周期 | 81 | nowrap | ellipsis | 31 | 是（`2-3个工作日出数据，5…`） |
| 检测标准备注 | 106 | nowrap | ellipsis | 31 | 是（`生活饮用水…`） |

改后（`round-15-final.png` / `round-15b-editor.png`）：

| 列 | 渲染宽 | cell-multiline | white-space | 行高 | 截断 |
|---|---|---|---|---|---|
| 测试周期 | 116 | 是 | pre-wrap | 61（3 行） | 否 |
| 检测标准备注 | 174 | 是 | pre-wrap | 61 | 否（长行 22 字折 2 行，如 `吹扫描捕集气象质谱/质谱分析法（GC/MS）`） |
| 检测标准（对照） | 69 | 否 | nowrap | — | 是（改前 81px 同样截断；本视口表格总宽 885px，10 列装不下 1750px 内容） |

- 编辑态：点「测试周期」格 → `.multi-text` 内的 `textarea`（`rows=2`，值=整段文本，可换行）。
- 行高从 31 → 61（多行文本的必然代价）；改前把两列换成多行文本但不给宽度时实测行高 97px（5 行），
  故登记宽度 160/240 是必要项。
- 正式库同口径：`getPanelConfig?panelCode=SAMPLE_REG` 下发 `测试周期=多行文本/160`、`检测标准备注=多行文本/240`。

## 两账套执行记录

```
cd tools
$env:YINJIA_SQL_DB=HSDZ_MES       java -cp lib/mssql-jdbc.jar DbSync.java run migrate-sample-reg-multiline-20261130.sql
$env:YINJIA_SQL_DB=HSDZ_MES_TEST  java -cp lib/mssql-jdbc.jar DbSync.java run migrate-sample-reg-multiline-20261130.sql
```
两个账套均 `[PASS]`（类型 + 宽度全部落对）；重跑命中 0 行（幂等）。

## 复跑

```powershell
# 前端单测
node frontend\src\core\panel\detailColWidth.test.js
node frontend\src\core\report\colWidth.test.js
# 界面取证(ego, 8090;需要 8090 在跑)
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_sample-reg-multiline-20261130/round-15.mjs')"
```
