# 转ERP 赠品行被金蝶「吞行」取证(2026-12-09)

> 现场报障:「转ERP 缺少赠品」——MES 采购入库单 `PI-2026-12-0134` 有 2 行(550 有价 + 赠品 3 零价),
> 转 ERP 后金蝶 `CGRK-20261209-04019` **只有 1 行 550**,MES 却显示已转ERP。

本目录是纯只读取证(生产账套 + 金蝶接口查询),**没有改任何数据**。

## 一、事实链

| # | 证据 | 出处 |
|---|---|---|
| 1 | 生产库 `bl_purchase_in` 2 行:550.0000 / 单价 2.3 / 源单行号 1;3.0000 / 单价 0 / 赠品数量 3 / 源单行号 0 | `q02-lines.sql` |
| 2 | MES 后端日志确认第 2 行**确实走了赠品分支**(`本次转ERP 不带 src_bill_no/src_seq`),推送 2741ms 成功 | 服务器 `C:\yinjia\logs\backend.log` 2026-12-09 10:36:03~10:36:05 |
| 3 | 金蝶 `CGRK-20261209-04019` **分录数 = 1**,qty 550、price 2.3、all_amount 1265、is_free=false | `probe.mjs CGRK-20261209-04019` |
| 4 | MES 推出去的同物料多行**并不会**被合并:同族旧单 `CGRK-20261208-04002`(MES `PI-2026-12-0112`)金蝶 3 行、`YJ-AJ-030` 同物料两行都在;`CGRK-20261205-03970` 甚至 7 行 | `probe.mjs CGRK-20261208-04002 CGRK-20261205-03970` |
| 5 | 金蝶自己也有 0 价 `is_free=true` 行(界面上手工确认过提示的):`CGRK-20260912-03190` seq=3 qty 3 price 0 is_free=true;`CGRK-20261014-03409` seq=2 同理 | `probe.mjs CGRK-20260912-03190 CGRK-20261014-03409` |
| 6 | 金蝶官方字段说明:`ignore_warn` boolean ——「忽略操作确认提示,**当 price 不传或等于 0 时 ignorewarn 需要为 true**」;销售出库那份写得更白:「是否忽略告警信息(如:单价为0)保存,true:忽略,默认false」 | 官方文档快照 `tools/archive/_jdy-doc-catalog.json` 条目 1140 / 1151(同族 1146 pur_ret、1147 sal_in_bound 也有该键) |

⇒ **根因**:0 价分行会先起金蝶的「操作确认提示」。保存接口不带 `ignore_warn=true` 时,金蝶
**不报错、errcode=0、单号照给,但那一条分录不落库**。只有 `is_free=1` 是不够的。

> ⚠ 为什么 2026-12-04 的沙箱实验(V2/V3)没抓到:那次只看了 `ok`,**没有回读金蝶单据的分录**。
> 现在补的「推送后核对分录数」就是为了让这类静默丢行再也躲不过去。

## 二、改法(见 `KingdeePushService`)

1. 构造分录时记 `hasZeroPriceLine`(任意行 price = 0);
2. 推送前:`ignoreWarnCapable`(采购入库 / 暂收退料 / 销售退货 / 销售出库 —— 官方带该键的四族)且
   含 0 价行 ⇒ `body.put("ignore_warn", true)`,并打 info 日志;
3. 推送后 `verifyPushedEntries`:取 `id_number_map` 的**单据 id**,查该族详情接口的 `material_entity`
   行数与本单推送行数比对;少了 ⇒ `log.warn` + 返回信息里明示(`分录缺失` 键 + message 里那句),
   让「吞行」从静默变成明示。核对失败(网络/接口变更)**不影响**转ERP 结论。

## 三、复跑方式

```powershell
# 生产库取证(只读)
cd tools
java "-Dstdout.encoding=UTF-8" -cp "lib/mssql-jdbc.jar" SqlRunner.java `
  "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true" `
  yinjia "Yinjia@2026" ..\tools\archive\_pi-gift-erp-20261209\q02-lines.sql

# 金蝶单据分录(只读;需 deploy/config.json 的真实账套授权)
node tools\archive\_pi-gift-erp-20261209\probe.mjs CGRK-20261209-04019
```

`probe-jar-gift.ps1`:在服务器上确认**现役 jar** 里有没有 `is_free` 支持(2026-12-09 实测为有,
说明问题不在"部署漏了赠品代码")。

`sandbox-merge-test.mjs`:2026-12-04 那版沙箱实验的复刻(沙箱实例 579046204055359488 已失效,
本次未能再跑;留作沙箱恢复后补验 `ignore_warn` 用)。

## 四、现场还有一张"还没转、同样会踩"的单

`PI-2026-12-0118`:`bl_purchase_in` 只有 **1 行**(实收 550、单价 2.3、赠品数量 3、源单行号 1)——
赠品没有拆成独立行(拆分逻辑只在"检验单审核自动生成入库单"那条链上跑),所以它转ERP 只会得到
一行 550、金蝶侧看不出有 3 支赠品。要按赠品口径进 ERP,需先拆成两行再转。
