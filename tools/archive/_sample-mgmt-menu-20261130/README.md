# 菜单:样品检验 › 新增「样品管理」分组（2026-11-30）

> 用户口径：「样品管理中增加新的列为样品管理，并将送样登记表和样品检验汇总表转移到样品管理列下面。」
> 附截图红框：左侧导航 样品检验 下的 送样登记表 / 样品检验汇总表 要归到「样品管理」下。

## 终态

```
样品检验 (qcSample，一级模块)
├── 检验委托单 (qcInspCommission / INSP_COMMISSION)   ← 排第一(用户口径「把委托检验单放在左侧」)
└── 样品管理 (qcSampleMgmt，二级分组)   ← 本次新增
    ├── 送样登记表   (qcSampleReg  / SAMPLE_REG)
    └── 样品检验汇总表 (qcInspSummary / INSP_SUMMARY /qc/inspSummary)
```

- 只换导航层级：节点 `code / path / panelCode / icon`、路由、权限行（`yj_role_panel`）、面板与表结构**一个字节没动**。
- 三级节点在本系统里的既有交互 = 侧栏「二级分组」行 + 右侧浮层列出三级项（与 研发管理 › 测试记录 › 数据记录表 同款），本次沿用。

## 改动

| 层 | 文件 | 说明 |
|---|---|---|
| 菜单基线 | `frontend/src/business/menus.js` | 样品检验下新增分组 `qcSampleMgmt`（样品管理，icon Box），送样登记表 / 汇总表移入；检验委托单仍直属样品检验 |
| 多语言 | `frontend/src/i18n/locales/en.js` | `"样品管理": "Sample Management"`（其余语言沿用既有「菜单只有 en 有词条」的现状，缺词条回落中文） |
| 单测 | `frontend/src/business/menus.test.js` | ① 新结构断言（样品管理 = [送样登记表, 汇总表]、检验委托单直属）；② 层级同构用例新增 `MIXED_LEVEL_GROUPS`（允许"分组 + 面板叶子"混排，仍逐项校验空壳/裸叶子）；③「样品管理」标题被新分组复用，下架口径改为按 `code` 钉（老分组 `sample` 与 5 张老面板仍不得出现） |
| 菜单覆盖层 | `tools/migrate-menu-sample-mgmt-20261130.sql`（已登记 `tools/db-migrations.txt`） | 只对齐 `yj_menu_node`：**正式库一行覆盖都没有 ⇒ SKIP**（走代码基线）；测试库有 2026-11-19/20 的整树快照（222 行），补 `qcSampleMgmt` 行 + 把两行的 `parent_code` 从 `qcSample` 改成 `qcSampleMgmt`（标题不动，测试账套的「内部检测目录」自定义名保留）。幂等 + 三态自检 |

## 验证（ego 浏览器，8090 打包版；测试账套）

- 侧栏：`样品检验 → [样品管理, 检验委托单]`；点「样品管理」弹出浮层，含 `内部检测目录`（该账套把送样登记表在菜单设计里改过名）与 `样品检验汇总表`（`round-21-nav-expanded.png`）。
- 路由不变：点「样品检验汇总表」→ `#/qc/inspSummary`；`SAMPLE_REG` 面板仍从 `#/panelx/list/SAMPLE_REG` 打开。
- 英文：切 `en` 后侧栏为 `Sample Inspection → Sample Management → Internal Test Catalog / Sample Inspection Summary`，`Inspection Commission Order` 并列（`round-24-en-flyout.png`），验完已还原 `zh-CN`。
- 单测：`menus.test.js` 29/29、`menuOverrides.test.js` 16/16、`routeDefaults.test.js` 27/27、`panelAccess.test.js` 19/19。

## 两账套执行记录

```
cd tools
$env:YINJIA_SQL_DB=HSDZ_MES       java -cp lib/mssql-jdbc.jar DbSync.java run migrate-menu-sample-mgmt-20261130.sql
#   → [SKIP] 菜单覆盖层没有样品检验子树(按代码基线显示),本脚本不执行
$env:YINJIA_SQL_DB=HSDZ_MES_TEST  java -cp lib/mssql-jdbc.jar DbSync.java run migrate-menu-sample-mgmt-20261130.sql
#   → [改] 补 qcSampleMgmt(parent=qcSample, seq=166,排在检验委托单之后) / 两行 parent -> qcSampleMgmt,命中 2 行 / [PASS]
```

> 正式库以后若有人在「系统管理平台 › 菜单设计」里保存过菜单，再跑一遍同样幂等生效。

## 复跑

```powershell
node frontend\src\business\menus.test.js
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_sample-mgmt-menu-20261130/round-21.mjs')"
```

## 追加修复（同日第三轮）：悬停浮层里「样品管理」没有分离

> 用户口径：「为什么我在这个一级菜单中查看没有分离？帮我处理一下」（附截图：悬停 样品检验 的浮层里
> 检验委托单 / 样品管理 / 内部检测目录 / 样品检验汇总表 四个菜单平铺，看不出分组）。

【根因】`layout/LeftNav.vue` 的 `cardColumns` 只按**第一个子节点**判断形态：
样品检验首项是叶子（检验委托单）⇒ 走「子节点全是叶子」分支 ⇒ `flattenCardItems` 把
`样品管理` 这个纯分组"穿"掉、把它的两个面板并进同一列 ⇒ 分组名消失、四项平铺。

【修法】把浮层列构造抽成纯函数 `business/menuCard.js`（`cardColumnsFor / leafGroupColumns / flattenCardItems`），
并新增「混排」分支：一级模块的子节点**既有叶子又有分组**时，直属叶子自成一列、每个直接含面板的分组各成一列
（与研发管理同款）⇒ 浮层现在并列两列：`样品检验 → 检验委托单` ｜ `样品管理 → 送样登记表 / 样品检验汇总表`。
全树只有 `qcSample` 命中混排分支，其它模块浮层一字不变（`mobileNav` 与侧栏列表也不受影响）。

【证据】`round-33-card-separated.png`：`.fly-card` 实测两列 —— 列头 `样品检验`（项：检验委托单）、
列头 `样品管理`（项：内部检测目录、样品检验汇总表），宽 520px。
【单测】`frontend/src/business/menuCard.test.js` 6/6（混排分列 / 纯分组 / 纯叶子 / 研发管理特例 /
深度与空模块 / 渲染层真接了）。
