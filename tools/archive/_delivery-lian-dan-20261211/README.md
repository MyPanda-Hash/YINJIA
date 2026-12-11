# 送货单「右侧打不全」+ 241×140 联单版式 — 取证与复跑(2026-12-11)

口径文档:[docs/development/送货单联单版式与窄纸兜底-20261211.md](../../docs/development/送货单联单版式与窄纸兜底-20261211.md)

## 一、本目录产物

| 文件 | 用途 |
|---|---|
| `gen.mjs` | 用 document 桩调**真模块** `print-formats.printPuOrderNoAmount / printPuOrder / printPuDeliveryNoteMerged`,落 5 份纸面 HTML:A4 档 + 联单档(送货单/采购订单/合单) |
| `gen-many.mjs` | 极端样本:12 行明细 + 超长供应商名 → 联单档续页、一行不许被劈开 |
| `dn-a4.html` / `dn-roll.html` / `po-roll.html` / `merged-roll.html` | 上面生成的结果(浏览器直接打开即可按对应纸型预览) |
| `round-03.mjs` | ego 脚本:print 媒体下量内容高/横向溢出,再 `Page.printToPDF(preferCSSPageSize)` 量页数与 MediaBox |
| `round-04.mjs` | ego 脚本:12 行极端样本的分页与抬头长值换行 |

## 二、复跑

```powershell
cd D:\workspace\yinjia\_scratch\print-narrow-probe
node gen.mjs && node gen-many.mjs
# ego(本机):脚本拷到 C:\Users\<你>\ego\print-narrow-probe\ 再跑
& "C:\Users\<你>\.local\share\ego\active_version_dir\ego-browser.exe" nodejs `
  -e "await import('file:///C:/Users/<你>/ego/print-narrow-probe/round-03.mjs')"
```

## 三、关键数字(修复后)

| 纸面 | 页数 | MediaBox | 内容高 / 可印高 |
|---|---|---|---|
| 送货单 A4 档 | 1 | 210×297mm | 129.9 / 277mm |
| 送货单 联单档 | 1 | **241×140mm** | 89.2 / 132mm |
| 合单送货单 联单档 | 1 | **241×140mm** | 93.4 / 132mm |
| 采购订单 联单档(9 列 + 供/需签章框) | 1 | **241×140mm** | 112.2 / 132mm |
| 送货单 联单档 + 12 行 + 超长供应商名 | 2 | 241×140mm | 184.1mm(自然续页) |

窄纸兜底(A4 档,横向溢出 px):

| 纸宽 | 修复前 | 修复后 |
|---|---|---|
| 190mm | 0 | 0(兜底不生效,A4 口径原样) |
| 170mm | 0 | 0(兜底生效) |
| 150mm | +15 | **0** |
| 140mm | +53 | **0** |
| 130mm | +91 | **0** |
| 120mm | +128 | **0** |

## 四、回归闸

```powershell
cd frontend
node --test src/business/print-formats.test.js     # 52/52
node --test src/business/print-formats.test.js src/core/panel/printChannel.test.js `
  src/business/shipNote.test.js src/core/views/purchaseOrderPrintRemark.test.js `
  src/core/views/deliveryNoteDueDate.test.js      # 87/87
```

> 全量 `node --test` 里有 11 条与本任务无关的既有失败(活库不可连通、en.js 词条、RAIL_STATUS_TABS、
> grid 信息条等),本任务改到的文件不在其中。
