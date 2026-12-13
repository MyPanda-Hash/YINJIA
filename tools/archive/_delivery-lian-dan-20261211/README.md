# 送货单「右侧打不全」+ 241×140 联单版式 — 取证与复跑(2026-12-11)

口径文档:[docs/development/送货单联单版式与窄纸兜底-20261211.md](../../docs/development/送货单联单版式与窄纸兜底-20261211.md)

## 一、本目录产物

| 文件 | 用途 |
|---|---|
| `gen.mjs` | document 桩 + **真模块**（`print-formats.printPuOrderNoAmount / printPuOrder / printPuDeliveryNoteMerged`）落 5 份纸面 HTML：A4 档 + 联单档（送货单 / 采购订单 / 合单） |
| `gen-many.mjs` | 极端样本：12 行明细 + 超长供应商名 → 联单档续页、一行不许被劈开 |
| `measure.mjs` | 收口测量：`Page.printToPDF(preferCSSPageSize)` 读页数与 MediaBox、量内容高/表面宽/列宽/每格行数，再把 A4 档逐档压窄验窄纸兜底 |
| `round-04.mjs` | 12 行极端样本的分页与抬头长值换行 |
| `dn-a4.html` / `dn-roll.html` / `po-roll.html` / `merged-roll.html` | 上面生成的结果（浏览器直接打开即可按对应纸型预览） |

## 二、复跑（脚本自足：只改文件头的 `REPO` 就能换机器）

```powershell
$A = 'D:\workspace\yinjia\tools\archive\_delivery-lian-dan-20261211'
node "$A\gen.mjs"        # 5 份纸面 HTML 写回本目录(已入库,不跑也能直接看)
node "$A\gen-many.mjs"   # 12 行 + 超长供应商名样本

& "C:\Users\<你>\.local\share\ego\active_version_dir\ego-browser.exe" nodejs `
  -e "await import('file:///D:/workspace/yinjia/tools/archive/_delivery-lian-dan-20261211/measure.mjs')"

# 12 行样本的续页/抬头换行:
& "C:\Users\<你>\.local\share\ego\active_version_dir\ego-browser.exe" nodejs `
  -e "await import('file:///D:/workspace/yinjia/tools/archive/_delivery-lian-dan-20261211/round-04.mjs')"
```

> `gen*.mjs` 直接 import 仓库真模块（`frontend/src/business/print-formats.js`），产物写在本目录；
> `measure.mjs` / `round-04.mjs` 也从本目录读 HTML —— 三条命令顺序跑即可，不依赖 `_scratch/`。

## 三、关键数字（修复后，2026-12-11 实测）

| 纸面 | 页数 | MediaBox | 内容高 / 可印高 | 横向溢出 |
|---|---|---|---|---|
| 送货单 A4 档 | 1 | 210×297mm | 129.9 / 277mm | 0 |
| 送货单 联单档 | 1 | **241×140mm** | **84.9 / 132mm** | 0（列宽 35.7/31/83.6/17.7/20.9/40mm，每格一行） |
| 合单送货单 联单档 | 1 | **241×140mm** | 89.2 / 132mm | 0（7 列每格一行） |
| 采购订单 联单档（9 列 + 供/需签章框） | 1 | **241×140mm** | **108 / 132mm** | 0（9 列每格一行） |
| 送货单 联单档 + 12 行 + 超长供应商名 | 2 | 241×140mm | 184.1mm（自然续页，一行没被劈开） | 0 |

窄纸兜底（A4 档，横向溢出 px）：

| 纸宽 | 修复前 | 修复后 | 兜底 |
|---|---|---|---|
| 190mm | 0 | 0 | off（A4 口径原样） |
| 170mm | 0 | 0 | ON |
| 150mm | +15 | **0** | ON |
| 140mm | +53 | **0** | ON |
| 130mm | +91 | **0** | ON |
| 120mm | +128 | **0** | ON |

## 四、回归闸

```powershell
cd frontend
node --test src/business/print-formats.test.js     # 52/52
node --test src/business/print-formats.test.js src/core/panel/printChannel.test.js `
  src/business/shipNote.test.js src/core/views/purchaseOrderPrintRemark.test.js `
  src/core/views/deliveryNoteDueDate.test.js      # 87/87
```

> 全量 `node --test` 里有 11 条与本任务无关的既有失败（活库不可连通、en.js 词条、RAIL_STATUS_TABS、
> grid 信息条等），本任务改到的文件不在其中。
