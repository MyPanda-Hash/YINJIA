# 品质汇总权限回归

将 qc-permission.html 临时复制到 frontend/qc-permission-1217.html，在本机 5173 启动 Vite 后按编号运行 ego 脚本。真实组件使用内存中的模拟响应，不访问业务数据。第一轮返回 HTTP 200 和业务错误码 403。英文与日文均显示权限提示，统计与表格的命中数均为 0。再次查询成功，四个统计值为 5、4、3、1。验证完移走临时 HTML。

后端测试 QcSummaryPermissionTest 在查询前分别验证外来和自制两种授权，两个正例和两个拒绝例通过。
