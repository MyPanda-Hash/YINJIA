# 打印加固 · 送货单(无金额)打样取证 — 2026-12-09

对应口径文档：`docs/development/打印加固与多打印机适配-20261209.md`

## 现场三张图（用户提供）

| 图 | 内容 | 说明 |
|---|---|---|
| 送货车单照片（第一张，横着拍的） | 供应商实际出纸 | 字糊、表格线断成虚线、`20202 / 2020.2` 小数点已不可辨 |
| 浏览器打印预览截图 | 同一张单在我们这边预览 | **清晰**：说明 HTML/CSS 是正常的矢量输出 |
| 针式机出纸照片（第二张） | 241 连续纸、带跑孔 | 整张内容被**转了 90°**，纸是横向联单、版式是 A4 纵向 |

## 本目录产物

| 文件 | 用途 |
|---|---|
| `gen-delivery.mjs` | 用与 `print-formats.test.js` 相同的 document mock，把「送货单」打印层 HTML 落成静态文件 |
| `delivery.html` | 上面生成的结果（含 `@page`）；直接浏览器打开即可按 A4 预览 |
| ~~`delivery-render.png`~~ | Edge headless 按 A4 渲染的截图（加固后：1.5px 黑线 / 12px 字 / 实线填写位 / 表头灰底）。**不入库**——`.gitignore` 全局忽略 `*.png`（见其第 134 行），需要时按下面的命令现场重出 |

## 复跑

```powershell
cd D:\YINJIA-main
node _scratch\print-diag-*\gen-delivery.mjs     # 或 tools\archive\_print-hardening-20261209\gen-delivery.mjs
# 截图（任意 Chromium 内核浏览器都可）
msedge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1.6 `
  --window-size=794,1130 --screenshot=delivery-render.png file:///<abs-path>/delivery.html
```

## 单测

`node --test frontend/src/business/print-formats.test.js` → 48/48 通过（本次只改 PU 两张纸面的 CSS，其余版式的 `@page`/字号断言未动）。
