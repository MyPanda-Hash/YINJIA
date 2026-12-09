# 转ERP 赠品行被金蝶「吞行」取证(2026-12-09)

> 现场报障:「转ERP 缺少赠品」——MES 采购入库单 `PI-2026-12-0134` 有 2 行(550 有价 + 赠品 3 零价),
> 转 ERP 后金蝶 `CGRK-20261209-04019` **只有 1 行 550**,MES 却显示已转ERP。

## 一、结论(两段,第一段不是真凶)

1. **0 价行要 `ignore_warn=true`**(官方字段说明)—— 必须补,但**补了不够**;
2. **真凶**:一张金蝶单里**同时有挂完整源单的行和不挂源单的行**时,金蝶按源单下推**重建分录**,
   把不挂源单的那条整条丢掉(与 0 价 / is_free / 行序无关)。赠品行按 2026-12-04 口径不挂源单 ⇒ 正好踩坑;
3. **解法**:先建草稿(只带挂源单的行),再按 `id` **update 追加**不挂源单的行 —— update 不走下推校验,
   补进去的赠品行 `src_seq=0`,不占订单已入库。

## 二、事实链(只读)

| # | 证据 | 出处 |
|---|---|---|
| 1 | 生产库 `bl_purchase_in` 2 行:550 / 单价 2.3 / 源单行号 1;3 / 单价 0 / 赠品数量 3 / 源单行号 0 | `q02-lines.sql` |
| 2 | 后端日志确认第 2 行**确实走了赠品分支**,且 11:16 那轮已带 `ignore_warn=true` | 服务器 `logs/backend.log` 10:36 / 11:16 |
| 3 | 11:16 的**推送后核对**当场抓到:金蝶实际分录 1 行 < 本单 2 行(ERP `CGRK-20261209-04020`) | 同上 |
| 4 | 金蝶该单 `material_entity` 只有 1 条(qty 550 / is_free=false) | `probe.mjs CGRK-20261209-04019` |
| 5 | 同物料多行**不会**被合并:`CGRK-20261208-04002` 3 行、`CGRK-20261205-03970` 7 行 | `probe.mjs` |
| 6 | 金蝶自己也有 0 价 `is_free=true` 行(`CGRK-20260912-03190` seq3)——那是**界面**下推后再手工加行,API 走不到 | `probe.mjs` |
| 7 | 官方:`ignore_warn` boolean「当 price 不传或等于 0 时 ignorewarn 需要为 true」 | `_jdy-doc-catalog.json` 1140 / 1151 |

## 三、受控实推(定真凶用的,全部建草稿→回读→立刻删)

| 变体 | 载荷 | 金蝶落地 |
|---|---|---|
| A `probe-real-variants.mjs` | 550@2.3 + 3@0(is_free=1),不挂源单 | 2 条 |
| V2 / V4 同上脚本 | 不传 price / 赠品换物料 | 2 条 |
| B `probe-real-variants2.mjs` | A + 第 1 行挂完整 src 组 | **1 条** ← 复现现场 |
| C 同上 | A + 两行带 batch_no | 2 条 |
| E2 `probe-real-variants4.mjs` | 赠品放第一行,付款行挂 src | 1 条 |
| F2 同上 | 两行都挂同一分录 | 2 条(但虚增订单已入库) |
| M2 / N2 同上 | 赠品行带部分 src / src_seq=0 | 1 条 |
| H `probe-real-variants3.mjs` | 只带 src_bill_no + src_seq | 2 条(引用被静默忽略) |
| **U1→U2 `probe-real-update-append.mjs`** | 先建挂 src 的草稿,再 update 追加赠品行 | **2 条,赠品 src_seq=0** ✅ |

## 四、复跑方式

```powershell
# 生产库取证(只读)
cd tools
java "-Dstdout.encoding=UTF-8" -cp "lib/mssql-jdbc.jar" SqlRunner.java `
  "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true" `
  yinjia "Yinjia@2026" ..\tools\archive\_pi-gift-erp-20261209\q02-lines.sql

# 金蝶单据分录(只读)
node tools\archive\_pi-gift-erp-20261209\probe.mjs CGRK-20261209-04019

# 受控实推(会建未审核草稿,脚本自带删除;⚠ 跑之前先读 README 末尾关于删除接口的说明)
node tools\archive\_pi-gift-erp-20261209\probe-real-update-append.mjs
```

## 五、踩坑提醒(下次做实体推送实验必读)

1. **金蝶没有开放的删除接口**:`pur_inbound/bill_delete`、`/delete` 都是 `5001 API not found`;
   删除只能走通用操作
   `POST /jdy/v2/cust/operate` body `{entity_number:'pur_bill_inbound', id:[单据id], operate_type:'delete'}`
   (`entity_number` 用 `pur_inbound` 会报「number为pur_inbound的元数据不存在」)。
   本次诊断造的 12 张草稿(`CGRK-20261209-04021`~`04032`)都是用它删掉的。
2. 金蝶**列表接口只回已审核**(`bill_status` 默认 C;未审核是 `Z`,不是 `A`)⇒ 刚推的草稿在列表里查不到,
   要按单据 id 走 `*_detail`。
3. 沙箱实例 `579046204055359488` 已于 2026-12-09 失效(「第三方实例id不存在」),沙箱实验暂时跑不了。
