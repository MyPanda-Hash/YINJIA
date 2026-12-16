# 合并回归记录

2026-12-16 在合并提交 a72ade2b65 上恢复本地修改后复验。未连接现场打印设备，未向现场写入数据。

- 在仓库根目录运行 `node tools/archive/_review-20261216/_fixture.mjs`。仅监听本机 54238，接口由模拟数据接管。可用 `--legacy` 模拟旧附件接口，或用 `--reject-first` 模拟首次上传失败。用 Ctrl+C 退出。
- 浏览器脚本按 ego-browser 的操作记录归档。复跑时创建新的临时目录和任务空间，按当前页面快照更新引用及截图路径。首次启动 Vite 优化依赖后需刷新，见第二轮。第 5 轮选择工单第 2 行，切换混料，捕获唯一的 station 请求，再用模拟扫码回调定位第 2 行。第 6 轮手输 M-12 显示 PC0000 和 LOT2，扫码高亮 LOT2。第 7 轮选用前两张测试截图上传，显示两张原尺寸图片，下载请求数为 0。
- SQL 并发验证仅在一次性 SQL Server 2019 容器的 tempdb 运行。要求无网络、无挂载、标签 `yinjia.test=workshop`，容器名为 `yinjia-workshop-verify-` 加随机十六进制串，使用环境变量 `WORKSHOP_TEST_CONTAINER` 指定。执行 `python tools/archive/_review-20261216/_allocation.py`。12 个并发编号、4 张草稿同时首存、日期和客户隔离、序号用尽、历史编号保留以及 8 次报工重试均通过。验证后销毁测试容器。
- 本机开发库使用 Docker 的 mssql2019 容器。进入 frontend，设置 `$env:YINJIA_SQLCMD_CONTAINER='mssql2019'`，执行 `node --test --test-concurrency=6`，3165 项全部通过。未设容器时沿用原生 SQLCMD。特殊数据记录表为独立上传页，两库实测 7 个可见字段一致。
