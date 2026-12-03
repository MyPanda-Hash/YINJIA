# 生产工单「获取混料配方」按钮下架（2026-12-03）

## 用户口径

> 「删除生产工单中的这个按钮。」

（截图红框 = 生产工单按钮条上的「获取混料配方」。）
按 2026-11-05「转领料单」下架的同一口径处理：**入口与权限矩阵列撤掉，后端实现与历史数据保留。**

## 代码改动

| 层 | 改动 |
|---|---|
| 前端 | `frontend/src/views/modules/plan/WorkOrderList.vue`：删按钮、专属弹窗、`openMixingRecipe` / `previewMixing` / `saveMixingRecipe` 与 `mixing*` 状态；顶部注释记录口径 |
| 后端 | `PagePanelRegistry.WORK_ORDER_LIST_ACTIONS` 去掉 `{"recipe","获取混料配方"}` ⇒ 组织架构矩阵不再下发该列 |
| 后端（保留） | `PanelPermissionService` 的 `recipe` 词映射与 `BUTTON_PERMS_OVERRIDE` 保留；`/px/workOrderList/recipe` + `/mixing`、`WorkOrderRecipeService`、`wo_mixing_head/detail`、`plang` 配方指针不动，端点仍按 `recipe` 鉴权 |
| 数据库 | `tools/migrate-drop-wol-recipe-perm-20261203.sql`：清 `yj_role_panel` 里 `WORK_ORDER_LIST` 的 `recipe` 授权词（两账套各 5 行），刷新列注明并自检全库残留 = 0 |
| 测试 | `frontend/src/views/modules/plan/workOrderRecipe.test.js` 改为断言「按钮/弹窗已删、后端端点与权限词保留」 |
| 文档 | `docs/design/生产工单成型配方与混料关联.md` 顶部加 2026-12-03 入口变更说明 |

## 数据取证（两账套，只读探针）

`QRecipePerms.java`（清洗前）：

```
HSDZ_MES:  rows containing recipe = 5  (全部 panel_code=WORK_ORDER_LIST)
HSDZ_MES_TEST: rows containing recipe = 5
```

清洗后同探针：

```
HSDZ_MES:  rows containing recipe (all panels) = 0；empty perms = 0
HSDZ_MES_TEST: rows containing recipe (all panels) = 0；empty perms = 0
id=6282/7398/9143/9512/11024 的 perms 仅少 recipe 一词，其余词与顺序不变
```

`QPlang.java` 用于解释「正式库该窗口 0 条、测试库 2 条」：用户截图是测试库
（`pl_date` 11-20 / 11-24 两行落窗）；正式库 `pl_date` 最新 11-18，窗口内本来 0 条，
与本次改动无关。

## 界面 / 接口验证（ego 浏览器，5173 与 8090 都验）

| 证据 | 内容 |
|---|---|
| `round-01.png` | 5173 正式库：按钮条已无「获取混料配方」，其余按钮齐全 |
| `round-03-testdb.png` | 5173 测试库：与用户截图同环境（2 条数据、日期 11-19~12-03），按钮消失 |
| `round-07-8090.png` | 8090 打包版（测试库）：同上，证明新 jar 生效 |
| `round-06.mjs` | 8090 接口取证：`GET /api/sys/role/{id}/panels` ⇒ `WORK_ORDER_LIST.actions` 无 `recipe` /「混料」 |

接口返回的 `WORK_ORDER_LIST` 动作集（8090 新 jar）：
`view / query / create / del / print / close / split / export / assign / dayplan`。

## 复跑

```powershell
# 数据侧（幂等；先正式后测试）
cd tools
$env:YINJIA_SQL_DB='HSDZ_MES';      & "$env:JAVA_HOME\bin\java.exe" -cp lib/mssql-jdbc.jar DbSync.java run migrate-drop-wol-recipe-perm-20261203.sql
$env:YINJIA_SQL_DB='HSDZ_MES_TEST'; & "$env:JAVA_HOME\bin\java.exe" -cp lib/mssql-jdbc.jar DbSync.java run migrate-drop-wol-recipe-perm-20261203.sql

# 守卫测试
cd ..\frontend; node --test src/views/modules/plan/workOrderRecipe.test.js

# 界面（ego）
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_wo-recipe-remove-20261203/round-07.mjs')"
```

## 备注

- 构建产物已同步 `backend/src/main/resources/static` 并单独 `chore:` 提交（部署包前端来源）。
- 本地 8090 已用 `tools/scripts/rebuild-prod.ps1 -SkipFrontend` 重打包重启（新 jar SHA256 `3EB401…`）。
- 历史混料配方快照（`wo_mixing_head/detail`）与工单行的配方指针原样保留，未做数据删除。
