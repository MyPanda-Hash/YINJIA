# 建工单即出首件/出货检验(功能) — 验证取证（2026-12-03）

任务：`docs/development/过程检验单-建工单即出单-20261203.md`

## 验证环境

- 后端：本机 `http://127.0.0.1:8090`（当日新打的 `backend/target/yinjia-mes-backend-0.1.0.jar`，含本次代码 + 新前端）
- 账套：**测试库 `HSDZ_MES_TEST`**（登录工厂选「YINJIA-MES·测试库」;正式库未造数）
- 账号：`admin/123456`

## 结论（实测）

| 场景 | 结果 |
|---|---|
| 新增生产工单（产品 `A-32-32`，有《烧结工艺清单》`MP-2026-11-0001` + 出货计划 `1PCS` 行） | 回执 `检验单: ["QC_FIRST_INSP SJ-2026-12-0001","QC_PROC_INSP ZC-2026-12-0003"]`；两张草稿的 工单号/工单行号/单据日期/明细(90/2 行) 正确，**检验员为空** |
| 订单结转（`LZW-20261019-02` 行 9776 / `B-46-09-1`：有计划 `1PCS`、**无**烧结清单） | 只出 **功能单** `ZC-2026-12-0004`（首件不出 = 判据生效），检验员为空 |
| 生产看板（首道工序未报工） | 行级「待品质检验」**不出现**；成型步骤 `未开始`；顶部待检验行数不含该行（预建草稿不算待检验） |
| 生产看板（首道工序报工后） | 行级出现「待品质检验: 成型」，成型步骤 `待审核`；组装（未开始/无表观单）**不提示** |
| 删除未投产工单 | 两张预建草稿被软删(`asp_cancel='Y'` + asp_user2/asp_time2 留痕)，订单结转来的一并释放占用链 |
| 追溯弹窗 | 新文案「首件检验单与出货检验（功能）在建工单时生成，组装出出货检验（表观）；切炭/混料/装箱不出检验单」 |

## 复跑方法

```powershell
# 1) 起后端（8090，测试库走登录工厂 YJ_TEST）
powershell -ExecutionPolicy Bypass -File tools/scripts/start-prod.ps1

# 2) 只读核查（java 25 + tools/lib/mssql-jdbc.jar）
java '-Dstdout.encoding=UTF-8' -cp tools/lib/mssql-jdbc.jar tools/archive/_wo-insp-create-20261203/Q5.java GD-2026-12-0001
java '-Dstdout.encoding=UTF-8' -cp tools/lib/mssql-jdbc.jar tools/archive/_wo-insp-create-20261203/Q4.java   # 测试库前提(清单/计划/路线)

# 3) 接口级验证：登录 → /api/px/workOrderList/create → /api/px/workOrderProgress/list
#    看板提示：用 Q7 insert 造一行成型报工（测试库），刷新看板；结束 Q7 clean + 删工单

# 4) 界面验证（ego-browser，脚本在本目录 round-*.mjs，截图 r*.png）
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_wo-insp-create-20261203/round-11.mjs')"
```

## 本目录文件

- `Q*.java`：只读探针（面板/字段、路线、测试库前提、建单后的单据与明细、状态、删单后的作废证据）
- `Q7.java`：**会写测试库**（插/删一行 `scjl` 成型报工，`备用1='__verify20261203'` 作标记；只用于测试库）
- `round-01..11.mjs` / `r*.png`：ego-browser 界面取证（登录 → 新增生产工单 → 看板无提示 → 追溯文案 → 报工后出现提示）

## 造数清理

全部验证单已清理：工单行 5215/5216/5217 均 `asp_cancel='Y'`；检验单 `SJ-2026-12-0001/0002`、`ZC-2026-12-0003/0004/0005` 均 `asp_cancel='Y'`；
`scjl` 里 `备用1='__verify20261203'` 行 = 0（`Q13.java` 复跑可核）。
