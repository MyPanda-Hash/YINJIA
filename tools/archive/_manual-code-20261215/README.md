# 其他领料手输物料编码验证

2026-12-15，使用当日本地工作区的 `MobileOtherScan.vue`。真实 Vue 页面由本机 Vite 加载，未连接扫码桥。模拟服务只监听 `127.0.0.1:54239`，拦截该页面的 `/api/` 请求。查询 `STOCK_PICK` 时按 `condition._itemCode` 精确匹配两个模拟批次，未调用真实账套、授权或领料保存接口。复跑需要包含手输查询改动的工作区和已安装的前端依赖。

| 检查 | 结果 |
|---|---|
| 在顶部输入框键入 `M-12`，点击查询 | 输入框可编辑，读到完整值。出现 `PC0000`、`LOT2` 两行。[点击查询截图](manual.png) |
| 改成 `M-1` 后回车 | 0 行，显示没有可用库存。该结果反映模拟接口的精确匹配规则 |
| 再输入 `M-12` 后回车 | 恢复两行。[回车查询截图](enter.png) |

截图下方的“部门档案没加载出来”来自模拟服务没有提供部门档案。本次仅验证查料，未验证选择部门和提交领料。

## 复跑

从仓库根目录运行 `node tools/archive/_manual-code-20261215/fixture.mjs`。该验证服务在 15 分钟后关闭，也可以在本终端按 Ctrl+C 结束。用另一个 PowerShell 窗口在仓库根目录运行以下命令，截图写到本次新建的临时目录。

```powershell
$run = Join-Path (Get-Location) ('_scratch/ego-manual-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $run | Out-Null
Copy-Item -Path 'tools/archive/_manual-code-20261215/round-*.mjs' -Destination $run
function Invoke-ManualCodeRound([string]$number) {
  $scriptUri = ([uri](Join-Path $run "round-$number.mjs")).AbsoluteUri
  ego-browser nodejs -e "await import('$scriptUri')"
}
try {
  Invoke-ManualCodeRound '01'
  if ($LASTEXITCODE -ne 0) {
    Invoke-ManualCodeRound '02'
    Invoke-ManualCodeRound '03'
    Invoke-ManualCodeRound '04'
  }
  Invoke-ManualCodeRound '05'
  Invoke-ManualCodeRound '06'
} finally {
  Invoke-ManualCodeRound '07'
}
```

第 01 轮创建任务空间并打开页面。本次首次加载遇到依赖预构建后的模块加载问题，第 02～04 轮用于检查并刷新。第 05、06 轮分别验证按钮和回车，第 07 轮释放任务空间。检查服务终端依次出现 `M-12 2`、`M-1 0`、`M-12 2`。现场库存是否可查仍需以相同账号和编码在对应版本中核实。
