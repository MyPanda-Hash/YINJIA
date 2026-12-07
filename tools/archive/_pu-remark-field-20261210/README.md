# 采购订单明细「备注」(行备注)字段缺位 — 取证与修复(2026-12-10)

## 一、用户口径

> 「采购订单打印无金额的备注是不是根据下拉的金蝶采购订单备注来的」
> 「但是我的 mes 系统的明细行没有看到这个行备注字段」
> 「采购订单明细加一行行备注」

## 二、根因(取证见本目录 q1~q4)

| 事实 | 证据 |
|---|---|
| 物理列 `bl_pu_order.[备注]` nvarchar(1000) 早已存在 | q1 第 ② 段 |
| 且有真实数据:存活 9166 行里 **3795 行**有值(金蝶分录 `comment`) | q1 第 ③ 段 |
| `yj_field` 里 PU_ORDER 的「备注」**只有 place='header' 一行**(id=9166,hidden=1/visible=0) | q1 第 ① 段 |
| **没有任何 place 含 detail 的「备注」字段** | q2 A/B 段(明细 46 个字段里没有它) |
| 表头备注 5289 行**全空** | q1 第 ④ 段 |

⇒ `QueryService.loadOneDoc` 只按**已注册字段**组装明细行(`selectCols`),
未注册的列不会下发 ⇒ 明细行数据里没有「备注」键,界面上既看不到也填不了;
而纸面「备注」列是 `PuPrintService.print()` 直接 `SELECT bl_pu_order.[备注]`(物理列,
绕过面板元数据)⇒ **纸上有、界面没有**的错位。

## 三、修复

`tools/migrate-pu-order-line-remark-20261210.sql`(只补元数据,**0 行代码改动**):

- `PU_ORDER` + `SUPPLIER_PU_ORDER` 各加 1 行 `yj_field`:
  `col_name=备注 / label=备注 / data_type=文本 / place=detail / seq=150 / width=200 /
   editable=1 / required=0 / hidden=0 / visible=1 / label_en=Remark`;
- 表头那行(id 9166 / 13902)**原样不动**;
- 补 `bl_pu_order.备注` 的 `MS_Description` 中文明注;`备注` 的 en 译名已存在(9 种语言),脚本只做 NOT EXISTS 兜底;
- 幂等 + 三态自检(面板不存在=SKIP / 登记不是 1 行=THROW / 成功=PASS)。

执行(**两个账套都跑过**):

```
cd tools
java -cp lib/mssql-jdbc.jar DbSync.java run migrate-pu-order-line-remark-20261210.sql     # HSDZ_MES   [OK] 8 batches
$env:YINJIA_SQL_DB='HSDZ_MES_TEST'
java -cp lib/mssql-jdbc.jar DbSync.java run migrate-pu-order-line-remark-20261210.sql     # 测试库     [OK] 8 batches
```

## 四、验证

### 1. 库(v1.sql)

```
16110 | PU_ORDER          | 备注 | 文本 | detail | seq=150 | width=200 | editable=1 | hidden=0 | visible=1 | Remark
 9166 | PU_ORDER          | 备注 | 文本 | header | seq=140 | width=240 | hidden=1  | visible=0   (原样未动)
16111 | SUPPLIER_PU_ORDER | 备注 | 文本 | detail | seq=150 | width=200 | editable=1 | hidden=0 | visible=1 | Remark
13902 | SUPPLIER_PU_ORDER | 备注 | 文本 | header | seq=140 | hidden=1 | visible=0            (原样未动)
```

`yj_schema_log` 已记账;`bl_pu_order.备注` 中文说明 = 「行备注(金蝶采购订单分录 comment;纸面「备注」列与明细「备注」格同源)」。

### 2. 接口(`_q-line-remark.mjs` / `_q-scan.mjs`,8090)

`GET /api/px/getFormDescriptor?panelCode=PU_ORDER&code=…` 的 `data.detailData.items[*]` 已带 `备注` 键:

| 单号 | 明细行 | 带备注键 | 有值 | 样例 |
|---|---|---|---|---|
| YJ-20261119-01 | 6 | 6 | 6 | 行1 YJ-JPL-16 →「11.23，送303」 |
| YJ-20261121-08 | 2 | 2 | 2 | 行1 YJ-SL-003 →「11/27,送303」 |
| YJ-20261121-03 | 2 | 2 | 2 | 行2 YJ-HDN-001 →「11/27，送华北」 |
| YJ-20261116-01 | 2 | 2 | 2 | 行1 YJ-XH-001 →「2026.11.23」 |
| YJ-20261121-10 | 1 | 1 | 0 | (该行本来没有行备注) |

### 3. 界面(ego,5173 源码版 + 正式库 YJ)

- `ego-round-07.mjs`:明细表格表头含「备注」(20 列,第 20 列);
- `ego-round-08.mjs`:按去箭头后的列名取值 → 行1 `YJ-SL-003` 备注 = `11/27,送303`、行2 `YJ-SL-004` = `11/27,送303`;
- `ego-round-09.mjs` + `round-09.png`:明细表横向滚到最右,「备注」表头在屏内(left=1291,可见),
  格子里就是 `11/27,送303`。

⚠ 验证时踩到的两点(复跑时别重复):
① 浏览器当时登录的是 `YJ_TEST`(测试库 0 张采购订单,页面「共有数据: 0 条」),必须先切登录工厂 `YJ`;
② 明细表头 innerText 带排序箭头(`备注\n⇅`),按 `=== '备注'` 找下标会得 -1,要先去 `⇅▲▼` 再比。

## 五、影响面

- **只加元数据,不改代码、不改同步链路**:金蝶同步(`deploy/sync-core.mjs` `mapLines` 的 `备注: m.comment`)
  本来就写这列,现在只是让它出现在明细里;
- 明细表格 / 列表页明细列 / 导出报表 都按元数据走,自动多一列;`seq=150` 排在「折扣金额(147)」之后、
  960 段金蝶扩展列(隐藏)之前;
- 表头「备注」保持隐藏原状(若要一起放开,单独改 `hidden/visible` 即可,未在本任务内动);
- 纸面(有金额/无金额)取数口径不变,仍是这一列,所以**界面与纸面从此同源**。
