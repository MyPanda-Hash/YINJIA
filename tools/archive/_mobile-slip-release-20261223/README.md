# 手机其他领料与退料的提交失败回归

在 Vite 5173 运行真实页面，使用 ego-browser 的独立标签页和内存中的 YJ_TEST 模拟数据。浏览器拦截全部业务请求，同时禁用通过网络访问 /api/。不连接账套，不生成单据，不触发打印。

两页分别输入模拟物料 TEST-001、批号 TEST-B1 和数量 3。每页先模拟 HTTP 200、业务码 403，再模拟 HTTP 200、业务码 200 但单号全为空格。两页各两种情形均显示警告、保留 1 行 3 件，成功提示和打印请求均为 0。校验了请求中手机页面码、对应单据面板及按钮名“提交”。本验证只覆盖浏览器的请求内容与失败行为。

仓库根目录下用 PowerShell 复跑。确保本项目的 Vite 已在 localhost:5173 启动。先复制到独立目录，避免覆盖归档截图。

```powershell
$run = Join-Path (Get-Location) ('_scratch/ego-mobile-slip-replay-' + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $run | Out-Null
Copy-Item -Path 'tools/archive/_mobile-slip-release-20261223/*.mjs' -Destination $run
foreach ($n in '01','08','06','07') {
  $url = ([uri](Join-Path $run "round-$n.mjs")).AbsoluteUri
  ego-browser nodejs -e "await import('$url')"
  if ($LASTEXITCODE -ne 0) { throw "第 $n 轮失败，请检查当前任务空间" }
}
```

第 02 轮模拟点击查询后没有出现数量框。第 03 轮检查输入框，第 04 轮改按回车触发扫码，第 05 轮验证领料。第 08 轮将这几步整合为可直接复跑的脚本。第 06 轮验证退料，第 07 轮关闭本次任务空间。
