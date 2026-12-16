# 自制料制程查询按行删除

查询页主批次下显示单号。右侧「删除」只针对本行，也可逐行勾选子批次后点「删除选中行」。确认框列出单号、材料名和子批次。只有选中一张单的全部有效行时才提示整单作废，确认后走原有草稿删除和下游检查。查询清空勾选。不会删除检验记录或附件文件。

## 接口及数据

- GET /api/px/selfmadeQuery 新增「单据行数」表示整单有效明细数，独立于筛选条件。桌面查询和手机拍照均排除状态表已作废的制程记录。
- POST /api/px/selfmadeQuery/deleteRows 接收数组，每行包含单据编号、明细id、材料名、主批次、子批次、单据行数、作废整单。需 RD_SELFMADE 查看和既有「删除」动作权限。整批同一事务，先按单号锁定核对行归属、所选子批次和有效行数。草稿可删，部分删除标记明细 asp_cancel，整单走原有作废。成功返回删除行数、作废单数。前后端配套更新，无表结构变更。
- 已存序号保留，后续新增按最大有效序号续编。历史检验记录和备注不改写。

## 验收

JDK 25 离线 Maven package、npm run build 通过。前端自制料与面板权限用例 74 项、SelfmadePhotoFilesTest 34 项通过。全仓架构审计前后相同，已有 23 条跨层引用。

用解包后的类和 BOOT-INF/lib/* 作类路径，javac -parameters -encoding UTF-8 编译 tools/verify 下的 WoPickRollbackTest.java、SelfmadeRowRollbackTest.java 和 SelfmadePhotoFilesTest.java。运行 SelfmadeRowRollbackTest 仅连接本机 HSDZ_MES_TEST，验证同名同批次双单、筛选后删行、合计与保留编号、整单作废、手机查询、跨单错配、重复删除和禁止隐式删空。测试单 SM-d0f918f0-1ca2-49f5-896a-7608602feadc-A / -B 全部回滚，头、明细、状态、审批留痕残留合计 0。

本地沿用 tools/archive/_production-trace-20261214/_Preview.java 启动 127.0.0.1:18147，关闭定时、播种和启动重算。ego-browser 先查 5173，再验证新旧接口独立的打包版本。01 至 07 为进入测试账套，08 至 17 为初验，18 至 21 为最终核对。复验需先在预览地址登录测试账套，再在同一任务空间内运行 18 至 21，示例首单有 4 行。确认框均点取消，实际写入用上述回滚测试验证。
