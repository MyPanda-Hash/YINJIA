# 混料净用量、双向投料误差和手机取时

- [业务说明](../../../docs/development/混料净需求与投料误差-20261218.md)
- [累计实投达下限](view-lower.png) · [超出上限禁止提交](view-blocked.png) · [时间调整](view-time.png) · [320 像素宽度](view-compact.png)

## 复查

1. 使用 JDK 25 构建后端。将后端 classes、构建包 BOOT-INF/lib、SQL Server JDBC 加入类路径。使用 javac -parameters -encoding UTF-8 编译 tools/verify/FourDocAudit.java、tools/archive/_semi-reweigh-20261218/MixReweighCheck.java 和本目录的 MixToleranceCheck.java。运行 MixToleranceCheck。它借用旧夹具和本机测试库连接，限定 HSDZ_MES_TEST，使用前先检查工单样本为空。三组用例全部回滚，每组分别复查七张表。
2. 在 frontend 执行 npm test。启动本地 Vite 后，通过项目指定的 ego-browser 依次执行 round-01 到 round-07。脚本挂载实际 Vue 组件，仅在当页使用内存测试数据并禁止请求业务接口。中英文和日文验证在第六轮同时切换 Vite 的两份语言模块实例。截图中的 DEMO-03 为构造的 10 kg 边界例，不代表实际工单读数。
3. 本机 320 和 390 像素宽度检查通过。起止时间可点按取时和分开调整，9.69 与 10.31 kg 不允许提交，9.70、10、10.30 kg 允许提交。未使用现场设备或物理打印机。

本目录下的 Python 脚本复用已有项目部署环境，工单及配方检查为只读，结果留在本机临时目录。发布脚本只允许按已推送的提交检查、构建、备份、切换及验收。无数据库迁移。
