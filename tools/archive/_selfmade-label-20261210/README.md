# _selfmade-label-20261210 — 自制料「标识卡」取证（2026-12-10）

用户口径：「当前自制物料的二维码得一个标识卡，实现物料编码：，物料批次：，物料重量：，
还有二维码在旁边」。实现说明见 `docs/development/自制料标识卡-20261210.md`。

## 怎么复跑

脚本是 ego-browser 的 `.mjs`（每个文件一轮、互不覆盖）：

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_selfmade-label-20261210/round-06.mjs')"
```

> 脚本里写死的是开发机 ego 目录 `C:/Users/vigna/ego/selfmade-label-20261210`，
> 换机器只改脚本头部的 `DIR`。

## 各轮做了什么

| 轮次 | 内容 |
|---|---|
| round-01 | 打开 5173 `#/rd/selfmadeEntry`，确认页面已登录、按钮为「打印标识卡」 |
| round-02 | 填 `BK1-D/10` / `261025` / `12.5`；截页面；再把 `selfmadeLabelHtml` 出的**同一份卡面 HTML** 在独立页真渲染（100×50mm = 377.95×188.98px）→ `round-02-label-render.png`、`round-02-label.html` |
| round-03 | 查询页点「打印二维码」→ 弹窗「标识卡」（三行 + 右二维码 + 原码文本 + 「关闭 / 打印标识卡」）→ `round-03-query-dialog.png` |
| round-04/05 | 找横向滚动容器（`.portal-content`，不是 `window`）后截录入页二维码格 → `round-05-entry-card.png` |
| round-06 | 修完「材料名折行把标签顶下去」（`align-items:flex-end` → `flex-start`、列宽 220→260）复看：DOM 三行 `kTop === vTop` → `round-06-entry-longname.png` |
| round-07 | 8090 打包版（`apply-frontend-only.ps1` 换包后 `assets/index-364TvInN.js`）同名卡面正常 → `round-07-8090-card.png` |
| round-08 | 类名冲突修完复看（查询页弹窗原用 `.smq-label`，与工具栏「批次起止」撞车 ⇒ 改 `.smq-lblcard`）：5173 与 8090 各验一次，工具栏仍是 13px 普通文字、弹窗卡 `display:flex` + 三行 `kTop === vTop`；8090 chunk = `index-DXwIhOBe.js` |
| round-09 | 纸型改 **75×100mm 竖版**（用户第二轮口径「这个标识卡也要为 75*100」）后：出纸 HTML 真渲染（卡 283.46×377.01px = 75×99.6mm、三行在上、30mm 二维码贴右下）+ 录入页预览 + 查询页弹窗 → `round-09-label.html`、`round-09-label-75x100.png` |
| round-10 | 8090 打包版复验 75×100：入口 chunk `assets/index-DHMJySql.js`，录入页卡 `flex-direction:column` + 二维码 `align-self:flex-end` + 三行齐；查询页弹窗「标识卡」三行 + 按钮「关闭 / 打印标识卡」 |

## 结论（当时实测）

- 卡面三行 = `物料编码：BK1-D/10` / `物料批次：261025` / `物料重量：12.5`，二维码在右侧；
- 二维码文本仍是 `BK1-D/10#261025#12.5`（2026-12-09 口径不变）；
- 查询页弹窗标题「标识卡」、按钮「打印标识卡」；
- 全程**没有保存任何单据**（只在表单里填值看效果），数据库零写入。

> ⚠ 截图（`round-*.png`）按仓库规定**不入库**（`.gitignore` `*.png`，2026-10-15 用户口径
> 「截图不要入库」），只留在本机 ego 目录；入库的是脚本 + 出纸 HTML，按上表重跑即可再出图。

## 已知未做

- 没有点「打印标识卡」按钮本身（会拉起浏览器打印对话框，脚本里会卡住）——
  出纸版式改由 round-02 / round-09「同一份 HTML 真渲染」取证；现场真打时走 `printInPage`。
- 纸型按现场那卷「三防热敏纸 75*100*250」= **宽 75 × 长(走纸方向) 100 mm**（竖版）；换纸改
  `business/selfmadeLabel.js` 的 `LABEL_SIZE` 一行。
- 真机标签机没在本机测（本机只有 Print to PDF/XPS），亚像素空页的修法沿用
  `print-formats.printProductCards` 的「卡高比纸高少 0.4mm」。
