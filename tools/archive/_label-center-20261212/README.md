# 自制料标识卡偏移排查（2026-12-12）

同一张 75 × 100 mm 的自制料标识卡，浏览器若按约 100 × 150 mm 的页面居中，卡框距页顶约 25 mm。
实际纸卷只有 75 mm 宽。若它靠打印页面右侧走纸，左侧约 12.5 mm 的卡面会落到纸外。
这能同时解释现场的页眉页脚、首字缺失、右侧余白。照片无法确认驱动纸型、纸卷靠哪边或走纸起点。

## 如何核对

实物照片为 1279 × 1706 像素。沿卡片右边框，顶部约 (835,401)，底部约 (890,1254)，
右下页码中心约 (932,1432)。按 99.6 mm 卡高作粗略换算，页码低于底框约 20 mm。
下方单张贴纸右侧约 900 像素长，按 100 mm 换算也约 20 mm。纸卷弯曲和拍摄透视会影响测量。
把右边框延长到页码所在高度约 x=902，页码最右约 x=945，相差约 4–5 mm。

测试使用项目的 selfmadeLabelHtml、printInPage 和虚构数据。在空白页拦截 window.print，
交给 ego 的 Page.printToPDF，preferCSSPageSize=false，displayHeaderFooter=true，四边距为零。
下表各组仅改目标纸型。每组只出一页。单位均为 mm。

| 目标纸型 | 边框左上坐标 | 页眉高出顶框 | 页码低于底框 | 页码超出右框 |
|---|---|---:|---:|---:|
| 75 × 100 | 0.13, 0.13 | 无 | 无 | 无 |
| 100 × 75（该测试中浏览器自动转为竖版） | 0.13, 0.13 | 无 | 无 | 无 |
| 100 × 120 | 12.83, 10.19 | 3.04 | 4.09 | 3.66 |
| 100 × 150 | 12.83, 25.27 | 18.12 | 18.91 | 3.66 |
| 101.6 × 152.4（4 × 6 英寸） | 13.36, 26.33 | 19.18 | 19.96 | 4.53 |
| 210 × 297 | 67.87, 98.56 | 91.41 | 92.42 | 58.72 |

实物最接近 4 × 6 英寸或 100 × 150 mm。核对现场选中热敏机后的有效纸型和驱动纸型，
统一为宽 75、长 100 mm。如果单页预览已经满框而实物仍偏，继续检查横向原点、纸卷导向及间隙定位。
这里只验证浏览器排版，不包含物理走纸或现场驱动。

## 复跑

在仓库根目录使用 PowerShell、ego-browser 2.3.1、已安装依赖的 frontend 和带 PyMuPDF 的 Python。
把脚本放入新的两级目录，避免覆盖旧结果。

```powershell
$dir = New-Item -ItemType Directory -Path ('_scratch/ego-label-center-' + (Get-Date -Format yyyyMMddHHmmss))
Copy-Item -Path 'tools/archive/_label-center-20261212/*.mjs','tools/archive/_label-center-20261212/measure.py' -Destination $dir.FullName
$url = ([uri]$dir.FullName).AbsoluteUri
ego-browser nodejs -e "await import('$url/round-01.mjs')"
python "$dir/measure.py"
ego-browser nodejs -e "await import('$url/round-02.mjs')"
```
