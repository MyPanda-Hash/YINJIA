# 部门档案对齐金蝶真实账套(2026-11-30)

用户口径:**「将服务器上的部门对着银嘉的真实账套,没有的删除。」**

对应迁移:`tools/migrate-dept-align-kingdee-20261130.sql`
(已登记进 `tools/db-migrations.txt`,两账套都执行;服务器两库 `yj_schema_log` 911 → 912)。

## 1. 结论

| 账套 | 处理前 | 删除 | 处理后 | 与金蝶比对 |
|---|---|---|---|---|
| 服务器 `HSDZ_MES`(正式) | 46 | 20 | 26 | `[PASS]` 无缺、无多、无改名 |
| 服务器 `HSDZ_MES_TEST`(测试) | 46 | 20 | 26 | `[PASS]` |
| 本机 `HSDZ_MES` | 36 | 10 | 26 | `[PASS]` |
| 本机 `HSDZ_MES_TEST` | 36 | 10 | 26 | `[PASS]` |

线上现役接口复核(`node _api-check-dept-list.mjs YJ / YJ_TEST`,打 8090):两边
`POST /px/queryFormDataList {panelCode:'DEPT'}` 均 `totalSize=26`,明细 26 行,全部是金蝶部门。

## 2. 金蝶侧基数(真实账套)

`_fetch-kingdee-depts.mjs` → `kingdee-depts.json`:

```
GET /jdy/v2/bd/department = 26 个
100000 惠州市银嘉环保科技有限公司
BM00001 销售部          BM00002 采购部          BM00003 生产管理中心
BM00004 惠州市银嘉环保科技有限公司本部
BM00005 组装车间        BM00006 烧结车间        BM00007 原料车间
BM00008 仓库            BM00009 工程部          BM00010 办公室
BM00011 研发工程部      BM00012 检测实验室1     BM00013 炭棒成型实验室
BM00014 材料研发实验室1 BM00015 X烧结车间       BM00016 1号车间
BM00017 材料自制车间    BM00018 恒亿仓          BM00019 博辰仓
BM00020 工艺部          BM00021 工程技术中心    BM00022 品质部
BM00023 华北工控办公室  BM00024 宿舍            BM00099 样品
```

这 26 个在 MES 里**本来就全有**(`bs_dept.外部数据ID` 非空),所以本次**只删不插**。

## 3. 被删的 20 行(服务器正式库)

全部 `外部数据ID IS NULL`,是「铝型材/机加工」模板那套组织,不是银嘉:

```
id=1   D01 总经办        id=167 D01 总经办
id=2   D02 销售一部      id=168 D02 销售一部
id=3   D03 销售二部      id=169 D03 销售二部
id=4   D04 国际部        id=170 D04 国际部
id=5   D05 1#车间        id=171 D05 熔铸车间
id=6   D06 2#车间        id=172 D06 轧制车间
id=7   D07 3#车间        id=8   D07 3#车间        id=173 D07 精整车间
id=174 D08 测试车间
id=175 D09 质检部
id=9   D10 仓储部        id=10  D10 仓储部        id=176 D10 仓储部
```

整行 JSON 备份(可原样回插)留在本目录:`legacy-depts-<host>-<db>.json`
(列名 + 全部列 + 原 id;id 是 IDENTITY,回插需 `SET IDENTITY_INSERT bs_dept ON`)。

## 4. 删除前核查过的引用

`_scan-refs.sql` 按全库 `*部门*` / `*dept*` 列扫值,`_scan-workshop2.sql` 按 `*车间*` 列扫值:

- **零硬引用**:没有任何表把 `D01~D10` 或这些部门名当键引用 —— 职员 `bs_emp`(134 人,
  `部门编码` 全是 `BM000xx` 或 NULL)、所有单据 `bd_*`/`wo_*`/`qc_*`/`sl_*` 的部门列都 0 命中。
- **仅剩文本值**(非外键;删档案后原文照显,只是参照下拉不再出现这些候选),
  且**全部是模板演示行**:

| 表.列 | 行数 | 值 |
|---|---|---|
| `bs_route.生产车间` | 20 | 熔铸/轧制/精整/测试车间(铝棒、减速箱体、制门演示工艺路线) |
| `bs_equip.所属部门` | 12 | 熔铸/轧制/精整/测试车间(锯床/车床/检测台演示设备) |
| `bs_team.所属部门` | 10 | 同上(下料班/车工班/铣工班/热处理班/质检班) |
| `bs_partner.分管部门` | 10 | 采购部/国际部/销售一部/销售二部 |
| `bs_op.默认车间` | 10 | 熔铸/轧制/精整/测试车间(PX001~PX007 演示工序) |
| `bs_wc.所属部门` | 8 | 熔铸中心/轧制中心/机加中心/检测中心 |
| `rd_mold_proc_head.生产车间` | 8 | `D01`/`D05`/`D07`(研发批次造数) |

这些是**另一套演示基础档案**的残留,不在本次「删部门」范围;要不要一并清掉,等用户口径。

## 4.1 两套「部门」别混

- `yj_dept` = **组织架构**(系统功能 → 组织架构,`yj_user.dept_id` 指的是它)——账号归属、领料部门默认值;
- `bs_dept` = **金蝶部门档案**(BM000xx,基础数据 → 部门;单据/工艺的 部门、部门编码、生产车间)——本次动的是它。

同日 17:41 的提交 `9b4e1f7a1` 已把手机端领料部门由 `bs_dept` 改读 `yj_dept`,所以删 `D05` 等
**不影响**账号部门解析;`bs_dept` 只被用来按**同名**补一个金蝶编码。
遗留:PC 端 `ButtonService.fillDeptByAccount` 仍 `JOIN bs_dept.id`,建议后续同口径改 `yj_dept`。

## 5. 复跑方式

```powershell
# 拉一遍金蝶真实账套部门(只读)
node tools\archive\_dept-align-20261130\_fetch-kingdee-depts.mjs
# 与任意库比对
node tools\archive\_dept-align-20261130\_compare-depts.mjs 36.140.66.163 HSDZ_MES
# 线上接口复核(两账套)
node tools\archive\_dept-align-20261130\_api-check-dept-list.mjs YJ
node tools\archive\_dept-align-20261130\_api-check-dept-list.mjs YJ_TEST
# 迁移(幂等)
tools\YINJIA_SQL_DB=HSDZ_MES  java -cp tools\lib\mssql-jdbc.jar tools\DbSync.java run migrate-dept-align-kingdee-20261130.sql
```

⚠ 脚本头部有 `SET QUOTED_IDENTIFIER ON; GO` —— `bs_dept` 上有筛选索引
`ux_bs_dept_ext_id (WHERE 外部数据ID IS NOT NULL)`,手工 `sqlcmd` 不带 `-I` 时 DELETE 会报
「因为下列 SET 选项的设置不正确: QUOTED_IDENTIFIER」。
