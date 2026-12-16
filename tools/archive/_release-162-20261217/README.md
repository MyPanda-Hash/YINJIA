# 第 162 次现场增量及验收

应用提交为 0038507e113ddc454741770f04ee2e6feefa3244。部署脚本沿用项目 WinRM、deploy_src 和 run_migrations，通过同一受权会话完成服务器端操作。每个阶段的本机日志以独占方式新建。fetch、build、migrate、swap 均是本次发布的历史操作，不应再次运行。复核时以部署台账记录的现场指纹和全名备份为准。

可在原始 Git 源码的 frontend 目录按锁文件 npm ci、npm run build，再用 python tools/archive/_release-162-20261217/_external.py <dist目录> 比对公开资源。本次 13 项完全相同，若现场已更新请先按最新台账确认版本。

浏览器第 1、2 轮与模拟数据页面见同级 _qc-permission-20261217 目录。第 3 轮在同一任务空间打开现场地址，已渲染并加载 index-D8x_zdiM.js，检查时未发现状态码 400 及以上的资源。第 4 轮结束任务。现场未填表和保存。
