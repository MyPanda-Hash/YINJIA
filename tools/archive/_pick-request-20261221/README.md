# 工单请领与发料界面核验

本轮在 ego-browser 加载本机 Vite 的真实 Vue 组件。模拟工单 `DEMO-002` 有两行产品，第一行无需请领，第二行有未结的组装申请。浏览器内的 Axios 适配器提供测试数据，页面使用内存中的模拟登录信息，拦截 `/api/` 网络请求。截图记录的是前端交互。后端审批、库存数量、数据库事务和账号权限需另行验证。

| 复跑轮次 | 观察结果 | 截图 |
|---|---|---|
| 27、28 | 单行结束默认不勾选整单，提交只影响第 1 行，恢复后两行均可再请领。勾选整单后，两行都停止新增。第一行领料完成，第二行待仓库处理，整单完成 1/2 行。 | [本行确认](02-stop-line.png) · [整单确认](05-stop-all.png) · [待处理](06-warehouse-pending.png) |
| 29 | 退回列表为空时没有弹窗。随后同一申请的两轮退回合并提示。查看请领单后，明细页不再重复弹窗。第三轮退回时保留输入框中的 `PACK-1`，确认后旧版本的提交按钮不可用。手工结单时提示需单独恢复。 | [合并提示](08-returns.png) · [保护输入](11-protected.png) · [手工结单](12-manual.png) |
| 33 | 生产工单的两行分别显示领料完成、待仓库处理，整单领料都为 1/2。第二行状态提示包含待处理单号。 | [工单列表](13-work-order-zh-CN.png) |
| 38 | 请领 100 个包装袋，两轮提交共 50 个。仓库发料明细与申请只读抽屉均显示发齐项数 0/1，已审核 30、待审核 20。仓库待发 50。 | [发料明细](14-issue-zh-CN.png) · [申请抽屉](14-request-zh-CN.png) |
| 39 | 关闭本次测试页面。 | |

结束请领确认框、退回提示、仓库明细、只读抽屉和工单列表均切换了英语及日语。对应图片的文件名以 `-en`、`-ja` 结尾。

## 复跑

确保本机 Vite 已在 `http://localhost:5173` 运行，且当前没有其他人使用同名任务空间。将脚本复制到新的临时目录，在 PowerShell 中逐轮执行。若中途遇到 Vite 热重载，先排查报错，再从初始化轮次重新加载隔离数据。

```powershell
ego-browser skill
$out = Join-Path (Get-Location) ("_scratch/ego-pick-request-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path 'tools/archive/_pick-request-20261221/*.mjs' -Destination $out
foreach ($n in 27,28,29,33,38,39) {
    $script = ([Uri](Join-Path $out "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$script')"
    if ($LASTEXITCODE -ne 0) { break }
}
```
