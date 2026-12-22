# 生产工单领料追溯验收

在生产工单列表点击工单号，或选中行后点「追溯」。工单排产沿用同一弹窗。「领料进度」按工单行、领料类型、申请物料和单位汇总，点物料可看分批申请、分轮发料和逐笔退料。下方保留原「领料数据」。

- 申请取有效台账需求快照，排除免领半成品。仓库扫码暂存不计实发，提交后计入并标出其中待审核的数量。退料审核后计入已退，待审退料另列。
- 每批用申请减已提交发料，负差按零处理。未完成批次的差额计入待发，已结束批次的差额显示为已结未发。退料不自动重开申请。
- 替代料按来源出库行归回原申请，过程显示实际编码、批号和仓库。无申请的手工收发不推算申请和待发。无工单行号的旧出库单只在原表按整单展示。

## 测试账套验证

| 工单 | 验证结果 | 截图 |
|---|---|---|
| GD-2026-11-0036 行 1 | 两个入口一致。组装无纺布申请 800、实发 800、已退 0、另有 3 待审、待发 0。混料的两项申请分别待发 96 和 32。 | [汇总](order-summary.png) · [明细](order-detail.png) |
| GD-2026-10-0238 行 2 | PE 袋申请 28、已发 5、已结未发 23，另有 5 待审退料。行 3、4 各待发 25.2，行 1 为空。 | [结单差额](closed.png) |

## 复跑

1. 以 JDK 25 运行 Maven package。将本目录的 TracePreview.java 用 javac -parameters -encoding UTF-8 编译到独立目录，类路径使用 backend/target/classes 及 Maven 运行依赖。用同一类路径加独立目录运行 TracePreview。它仅监听本机 8098，跳过重复执行的启动对账、种子程序和定时任务。仅在本地选择测试账套。
2. 先启动 5173 的 Vite，从项目根目录把本目录的脚本复制到新的 `_scratch/ego-wo-pick-trace-日期时间/`。用 `ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/_scratch/相应目录/round-11.mjs')"` 逐轮执行。11 和 30 在隔离页面使用样例验证中英日、明细和切行。31 至 36 在本机 8098 验证测试账套的两个入口与多行工单。32 登录时只读项目指定的本机凭据，已登录相同测试账套时跳过。37 结束任务空间。
3. 用相同 JDK 和 Maven 类路径编译 tools/verify 下的 WoPickRollbackTest、WoPickSubstituteRollbackTest，分别运行。只允许本机 HSDZ_MES_TEST，事务强制回滚。通过 114 和 51 项断言，17 项计数前后一致。
4. 在 frontend 下运行 `node --test src/views/modules/plan/workOrder*.test.js src/views/mobile/mobilePickRecall.test.js src/views/mobile/pickRequestState.test.js src/business/mobilePick.test.js src/business/materialSubstitution.test.js src/business/productionTrace.test.js`，87 项通过。前后端打包成功。架构审计已有 22 项报告，与变更前逐字一致。
