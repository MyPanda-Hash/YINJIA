# 批次号「日期-01 按物料取号」取证(2026-12-15)

用户口径:「采购订单生单和打印的批次号改为:**日期-01**。根据**不同物料编码**来识别,不同物料可以是
相同的批次号。如果一个料早上来一次第一次就是 -01,第二次就是 -02 以此类推」

本目录是当时的 E2E 探针与库检查脚本(可复跑)。

## 怎么跑

1. 起一份**新代码**的后端(不要动 8090 那份正在用的):
   ```powershell
   cd backend
   & ..\tools\apache-maven-3.9.9\bin\mvn.cmd -o spring-boot:run "-Dspring-boot.run.arguments=--server.port=8091"
   ```
2. 跑探针(全部打 `http://127.0.0.1:8091/api`,登录工厂 `YJ_TEST` = 测试账套):
   ```powershell
   node tools/archive/_batch-no-item-seq-20261215/batch-no-e2e.mjs      # 材料码打印:按物料 -01/-02
   node tools/archive/_batch-no-item-seq-20261215/batch-gen-e2e.mjs     # 生单:逐行取号、单头不带
   node tools/archive/_batch-no-item-seq-20261215/batch-chain2-e2e.mjs # 全链:暂收→入库逐行继承(号不同)
   ```
3. 查库:`java -cp tools/lib/mssql-jdbc.jar tools/archive/_batch-no-item-seq-20261215/QPI.java PI-2026-12-0004`
4. **清理**(造数必须删干净):`QClean.java` / `QClean2.java`(自带「只允许 HSDZ_MES_TEST」闸门)。

## 当时的实测结果(测试账套,HDSDZ_MES_TEST)

| 场景 | 结果 |
|---|---|
| 打印弹窗(6 行不同物料) | 每行都预告 `20261208-01`(各物料当天都是第一车) |
| 打印 A 物料第 1 次 | `20261208-01` |
| 打印 **B 物料**(不同物料)第 1 次 | 也是 `20261208-01` —— 用户口径「不同物料可以是相同的批次号」 |
| 打印 A 物料第 2 次 | `20261208-02` |
| 生单(一单 2~6 个物料) | 明细行各自的号(如 `-04` / `-03`),**单头批次号为空** |
| 暂收→采购入库 | 入库行逐行继承(`20261208-04` / `20261208-03`),`form_flow_link.batch_no` 也逐行落号 |
| 号池 | `yj_batch_no_seq(物料编码, 日期, 当前流水)`,按「物料 + 日期」原子自增 |

清理证据:探针造的 `SL-2026-12-0007/0008/0009`、`PI-2026-12-0003/0004`、`MQ-2026-12-0006`
以及号池当日行**已全部删除**(`QClean.java` / `QClean2.java` 输出逐表行数)。

## 脚本清单

| 文件 | 作用 |
|---|---|
| `batch-no-e2e.mjs` | 材料码打印:同一物料第 1/2 次、另一种物料第 1 次,断言 `-01` / `-01` / `-02`;结束自动作废 |
| `batch-gen-e2e.mjs` | 生单预告与结果:逐行号、单头为空 |
| `batch-chain-e2e.mjs` | 暂收→审核→生单(检验/入库) |
| `batch-chain2-e2e.mjs` | **决定性**:先给 A 打一张码让两料号错开,再整链验证「单头空 + 两行不同号 + 下游逐行继承」 |
| `Q*.java` / `QPI.java` | 库检查(四单字段、物料码/批次号抽样、号池、明细/占用链) |
| `QClean*.java` | 清理探针数据(测试账套闸门) |
