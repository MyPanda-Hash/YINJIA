# 采购小数数量回归

在本机 Vite 中挂载真实的分批送料和合单弹窗，使用内存中的虚构订单。浏览器阻止所有 `/api/` 请求，运行时记录两种弹窗的提交参数。四次模拟提交的业务请求数和组件错误数均为零。

订单 A 和已打印标签均为 3.125 kg，保留三位小数。20% 超送比例下，未打印量为零，剩余可送上限为 0.625 kg。订单 B 有 0.5 kg 未打印。两个弹窗均将超限输入 0.626 调整为 0.625。

| 轮次 | 场景 | 页面合计（kg） | 模拟提交的数量（kg） |
|---|---|---:|---|
| 02 | 分批送料，未打印 | 0.625 | 0.625 |
| 03 | [分批送料，标签](batch.png) | 3.125 | 3.125 |
| 04 | 合单，未打印加订单 B | 1.125 | 0.625、0.5 |
| 05 | [合单，标签加订单 B](merge.png) | 3.625 | 3.125、0.5 |

## 复跑

先启动本机 Vite（localhost:5173）。使用 PowerShell 从仓库根目录依次运行。核对每轮输出，若出现异常先停止检查。

```powershell
ego-browser skill
$out = Join-Path (Get-Location) ("_scratch/ego-pu-fractional-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path 'tools/archive/_pu-fractional-review-20261221/*.mjs' -Destination $out
foreach ($n in '01','02','03','04','05','06') {
    $file = ([Uri](Join-Path $out "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$file')"
    if ($LASTEXITCODE) { break }
}
```
