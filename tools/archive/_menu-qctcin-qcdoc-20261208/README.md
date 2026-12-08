# 菜单:不合格品处理单(来料)搬进「质量单据」(2026-12-08)

> 用户口径:「帮我将当前的不合格处理单移动到质量单据中」+ 现场截图:来料品质列里
> 「不合格品处理单(来料)」画红框,红色箭头指向「质量单据」列的最后一行。
> ⇒ 从 品质管理 › 来料品质 **搬到** 品质管理 › 质量单据,排在组末。

## 1. 改了什么(一个字节的数据键都没动)

| 层 | 位置 | 改动 |
|---|---|---|
| 代码基线 | `frontend/src/business/menus.js` | `qcTcIn` 从 `qc.incoming` 末尾移到 `qc.qcDoc` 末尾 |
| 单元测试 | `frontend/src/business/menus.test.js` | 钉住「来料品质组里没有它、质量单据组里恰好一个且排在组末」;质量单据组 8 → 9 张 |
| 菜单覆盖层 | `tools/migrate-menu-qctcin-to-qcdoc-20261208.sql` | 有 `qcTcIn` 行的账套改成 `parent=qcDoc`、现名、组末;补漏掉的 `qcNcdpFin` 行 |
| 生产库 | `/api/sys/menu/nodes` 整表回写(菜单设计同一接口) | 220 → 222 行:新增 `qcTcIn`(seq=167)、补 `qcNcdpFin`(seq=161) |

**没动的**:面板码 `QC_TC_IN` / 路由 `/panelx/list/QC_TC_IN` / 表 `qc_tc_in` / 单号前缀 `TCI` /
`yj_panel` 元数据 / `yj_role_panel` 权限行 / 业务链路(检验数据记录判「不合格」审批通过自动生单 →
审批通过回填来料检验单明细「特采」→ 检验单审核按特采分流)。**纯导航位置**。

## 2. 为什么还要改库(两层菜单)

导航 = 代码基线(`menus.js`)**+** 覆盖表 `yj_menu_node`(系统管理平台 › 菜单设计),
有覆盖行就以覆盖行为准(见 `frontend/src/business/menuOverrides.js` 与 AGENTS.md §5 ⑪)。

- 开发机正式库 `HSDZ_MES`:`yj_menu_node` **0 行** ⇒ 改代码即生效,迁移脚本 SKIP。
- 开发机测试库 `HSDZ_MES_TEST`:2026-11-19 的整树快照(223 行)把 `qcTcIn` 钉在
  `purchaseDoc`(采购管理 › 单据)下、名字还叫「特采单」⇒ 不修的话代码改了界面也不变
  (2026-12-01 同一类事故)。迁移脚本把它改成 `qcDoc` + 现名。
- 生产服务器 `36.140.66.163:8090`:2026-11-29 的整树快照(**220 行,里面没有 `qcTcIn` 行**)
  ⇒ 该节点按基线显示在「来料品质」里(就是用户截图的位置)。用**菜单设计的整表保存接口**回写:
  原样保留 220 行 + 新增 `qcTcIn`(parent=qcDoc, seq=167)+ 补 `qcNcdpFin`(parent=qcDoc, seq=161)。

### 顺带修掉的一个老坑:`qcNcdpFin`(不合格品处理单(成品))缺行

生产/测试两份老快照都没有 `qcNcdpFin` 行 ⇒ 它只能按基线顺序排在质量单据组**最后**
(seq = 1e9 + 基线序)。本次把来料单搬到组末后,若不补这一行,组末会变成
「… 生产异常分析报告 → 不合格品处理单(来料) → 不合格品处理单(成品)」,来料单不是真正的最后一行,
也和用户截图(成品排在制程与自制物料之间)不一致。
补法:seq 取「不合格品处理单(制程)」的 seq —— 同 seq 时按基线顺序决胜负,成品回到原位。

## 3. 执行与验收

### 3.1 两账套(开发机)

```text
HSDZ_MES       migrate-menu-qctcin-to-qcdoc-20261208.sql → [SKIP] 覆盖层既无 qcTcIn 行、也无质量单据组覆盖行
HSDZ_MES_TEST  migrate-menu-qctcin-to-qcdoc-20261208.sql → [改] qcTcIn -> qcDoc(1 行)
                                                          [补] qcNcdpFin(seq=157 = 制程)
                                                          [PASS]
               复跑一次 → [本已对齐] + [PASS](幂等)
```

### 3.2 生产服务器(只读 API 复核)

```text
GET /api/sys/menu/nodes  → count 220 → 222
   qcDoc 子行(seq 升序):
   qcNcrp 160 / qcNcdp 161 / qcNcdpFin 161 / qcNcdz 162 / qcJjf 163 / qcScp 164 /
   qcLyb 165 / qcScy 166 / qcTcIn 167
```

### 3.3 界面实测(ego-browser,截图在本目录)

| 轮次 | 地址 / 账套 | 结果 |
|---|---|---|
| `round-03-prod.png` / `round-03.mjs` | `localhost:5173` + YINJIA-MES(正式库) | 质量单据组末 = 不合格品处理单(来料);来料品质组已无该单 |
| `round-07-test.png` / `round-07.mjs` | `localhost:5173` + YINJIA-MES·测试库 | 同上(验证迁移脚本对覆盖层生效) |
| `round-06-server-final.png` / `round-06.mjs` | `36.140.66.163:8090`(生产) | 质量单据 = 不合格报告 / 处理单(制程) / 处理单(成品) / 处理单(自制物料) / 紧急放行 / 试产材料 / 来料异常 / 生产异常 / **不合格品处理单(来料)** |

⚠ `round-05` 是同一页面没整页重载时的读数(菜单 store 还拿着上一次的 221 行,`qcNcdpFin` 显示在末尾)
—— 保留它作对照:**改完菜单必须 `location.reload()` 再读**,否则读到的是旧覆盖行。

### 3.4 单测

```text
frontend: node --test  → 2892 tests / 2882 pass / 10 fail
         这 10 条与本次改动无关(基线 stash 掉本次两个文件后同样 10 条:PanelxList 3 条、
         活库 archive 5 条、附件列 2 条),属既存/环境项(活库连接不在本机测试环境内)
frontend/src/business/menus.test.js → 29/29 pass
```

## 4. 回滚

- 代码:还原 `menus.js` / `menus.test.js` 两个文件。
- 生产库:**删掉本次新增的两行**即回到改动前(其余 220 行是原样回写,标题/父级/seq/隐藏都没改):
  ```sql
  DELETE FROM yj_menu_node WHERE menu_code IN (N'qcTcIn', N'qcNcdpFin');
  ```
  或直接在「系统管理平台 › 菜单设计」里把这两项拖回原处。
- 改动前后的整表快照:`server-menu-nodes-before-20261208.json`(220 行)/
  `server-menu-nodes-after-20261208.json`(222 行)。
- 重放脚本:`server-menu-post.mjs`(默认 dry-run,`--apply` 才写库)。

## 5. 复跑

```powershell
# 两账套
cd tools
java -cp lib/mssql-jdbc.jar DbSync.java run migrate-menu-qctcin-to-qcdoc-20261208.sql
$env:YINJIA_SQL_DB="HSDZ_MES_TEST"; java -cp lib/mssql-jdbc.jar DbSync.java run migrate-menu-qctcin-to-qcdoc-20261208.sql

# 生产(覆盖层整表回写,有备份、幂等)
node tools/archive/_menu-qctcin-qcdoc-20261208/server-menu-post.mjs          # 只看
node tools/archive/_menu-qctcin-qcdoc-20261208/server-menu-post.mjs --apply  # 真写

# 界面
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_menu-qctcin-qcdoc-20261208/round-06.mjs')"
```
