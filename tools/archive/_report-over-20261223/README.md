# 快速排产与工序报工超产验证

快速排产右上角的「生产参数设置」由有排产权限的用户维护。「允许超产比例」使用当前账套已有的 `yj_app_setting`，键为 `production.report_over_percent`，3 代表 3%。未设置时默认 3%，可填 0 到 100，最多两位小数，0 关闭超产。没有结构迁移。

手机和电脑在提交、审核时按当前比例校验。额度按工单行和工序计算，已审量占用额度，已结案仍然禁止报工。后道只能消耗上道已审折算量。以 500 支、一根切两支为例，首道最多 515 支，成型最多 258 根，末道最多 515 支。手机仅自动填入计划内余量。完工判定、请领归档、补料流程沿用原有逻辑。

## 验证记录

- 前端在 `frontend` 下运行 `npm run build` 和 `npm test`，后者为本机 SQL Server 设置环境变量 `YINJIA_SQLCMD_CONTAINER=mssql2019`。3351 项测试通过。后端使用 JDK 25 运行 `mvn -o -DskipTests package` 成功。
- 使用后端 classes、依赖及 Mockito 的测试类路径，以 `javac -parameters -encoding UTF-8` 编译 `tools/verify` 中的以下测试及 `FirstInspReportRollbackTest.java`。运行 `com.yinjia.mes.service.FormingPlanTest` 通过 50 项，`com.yinjia.mes.service.ProductionSettingsTest` 通过，`WorkshopReportRegression` 通过 43 项及 Mockito 校验。
- 运行 `ProductionReportLimitRollbackTest`，仅允许连接本机 HSDZ_MES_TEST。工单 GD-T51216779-8 的两行分别从手机报 100 + 3、电脑报 200 + 6。超限拒绝，调至 0 后已满的第二行不能继续报。事务回滚后原参数值、操作人、时间均未变，工单、排产、工序、日计划、报工、首件和手机回执残留 0。
- 前端架构检查有 23 项存量跨层引用，与 b98014b54e 逐项一致。DbNormAudit 本机正式账套 3 项、测试账套 5 项未过，涉及表或列命名与注释、面板字段英文译名及迁移链清单，本次没有变更相关对象。

## ego 浏览器复跑

`_ReportPreview.java` 使用打包后的应用类和依赖，在 127.0.0.1 的 8096 端口启动本地实例，关闭重复的启动对账、账户初始化、定时作业及金蝶预热。截图输出目录为 `_scratch/ego-report-over-20261223-1327`。请使用已登录测试工厂 YJ_TEST、有排产权限的中文会话，确认比例为 3%。仅在测试工厂验证。

在本机目录按编号运行归档的脚本。第一轮命令为 `ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_report-over-20261223/round-01.mjs')"`。后续替换文件名，登录和定位排查轮次已省略。

- 05 至 12 核对右上角按钮、输入值、100.01 的错误提示、0 与 3.25 的示例及三语显示，取消修改。中文截图使用第 12 轮校正缩放后的 toolbar.png 和 settings-cn.png。
- 13、16 至 19 查询测试工单 GD-2026-12-0004，首道已审 500 支，可再报 15 支。390 像素宽时输入 16，确认前端提示超 1，点「改为 15」后读取控件值，不再次提交。若样例数据变化，先匹配相同边界的测试工单。
- 第 20 轮结束任务空间。
