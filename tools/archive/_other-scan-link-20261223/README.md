# 其他领料扫码关联申请

仓管可先选申请，也可在原「其他领料」直接扫码。扫码按物料编码查待发申请，同一物料的每张申请都能单独选择。即使只匹配到一张，仍由仓管确认关联。已发完或已撤回的物料不会因同单其他物料尚未发完而再次提示。

点「关联申请」会带入已扫物料和批号，仓管填写实发量。出库单保存成功后才更新该申请的待发量。「直接出库」不扣申请待发量。原直接出库清单只在本页临时保留，申请发完或退出后恢复。关闭提示不会加入清单，查询异常时允许重试或明确选择直接出库。退料不查申请。

## 验证

- 新增只读接口 `GET /api/px/otherPick/pendingByMaterial?code=A100&page=1`，沿用其他领料可见及查询权限，同一明细同时满足编码相等、待发大于零才命中。每页 10 张，返回原有的完整申请及版本。保存继续走已有的发料或直接出库接口。本次无数据库结构、菜单或权限迁移。
- 本机测试账套运行 `tools/verify/OtherPickRollbackTest.java`，74 项检查通过。强制回滚前后比对一致。申请头、申请行、申请出库关联均为 0，其他出库单 83 张、明细 117 行。覆盖部分发放、已发完、撤回、作废后恢复、多人申请同一物料及旧版本拦截。
- 在隔离的前端源码目录运行手机扫码、批次分配、申请、发料和追溯等 347 项测试，均通过。前端构建、后端打包和安卓 1.0.59 签名及资源校验通过。全库规范检查缺少环境变量 `YINJIA_SQL_PASS`，架构检查仍有 23 处原有 core 跨层引用。
- ego 浏览器挂载实际 Vue 组件，模拟仓管账号、相机回调、申请和库存接口、保存及打印回执。测试页使用独立内存存储，并禁止业务 API 网络访问。未连接实物相机或打印机。360 和 375 像素宽度均无横向溢出。
- 张三和李四分别待发 100 和 50，选择李四按扫码批号发 4 后，待发分别为 100 和 46。王五待发 9，选择直接出库 3 后仍为 9。另验证无匹配、带清单关联、关闭后光标、旧响应晚到、第 11 张申请、退料、查询失败重试和手动选单。

[多人选择](01-multiple.png) · [带入扫码批次](02-linked-batch.png) · [部分发料](03-partial.png) · [单人确认](04-single.png) · [清单恢复](05-restored.png) · [英语](06-en.png) · [日语](06-ja.png) · [第二页](07-page-two.png) · [查询失败](08-retry.png) · [暂存清单](09-saved-direct.png)

## 重跑手机界面验证

在仓库根目录使用 PowerShell，先启动 5173 开发服务并读取 `ego-browser skill`。第 05 轮引入第 01 轮的主流程。第 06 轮在验证成功后单独关闭任务空间。

```powershell
$src = 'tools/archive/_other-scan-link-20261223'
$out = Join-Path (Get-Location) ('_scratch/ego-other-link-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path "$src/*.mjs" -Destination $out
$fixture = 'frontend/other-scan-link.html'
if (Test-Path -LiteralPath $fixture) { throw '同名验证页已存在' }
Copy-Item -LiteralPath "$src/other-scan-link.html" -Destination $fixture
try {
  foreach ($n in '04','05','06') {
    $url = ([Uri](Join-Path $out "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$url')"
    if ($LASTEXITCODE) { throw "请检查第 $n 轮结果" }
  }
} finally {
  if ((Get-FileHash $fixture).Hash -eq (Get-FileHash "$src/other-scan-link.html").Hash) {
    Remove-Item -LiteralPath $fixture
  }
}
```
