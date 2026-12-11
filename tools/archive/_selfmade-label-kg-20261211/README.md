# _selfmade-label-kg-20261211 — 自制料标识卡「物料重量 + kg」取证（2026-12-11）

用户口径：「然后帮我修改一下，在这个物料重量这里增加对应的单位kg」。
实现说明见 `docs/development/自制料标识卡-20261210.md` §二 第 3 条。

> 现场实物照片上 `物料重量：175` 后面是手写 `kg`（单号 `ZL-2026-12-0014`，材料名 `HP-12`、
> 主批次 `261111111111`、总数量 `175`）—— 本目录所有复核都用这张单的数。

## 怎么复跑

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_selfmade-label-kg-20261211/round-01.mjs')"
```

> 脚本里写死输出目录 `D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211`，
> 换机器只改头部 `OUT`。截图 `round-*.png` 与 PDF 按仓库规定**不入库**，重跑即可再出图。

## 各轮做了什么

| 轮次 | 内容 |
|---|---|
| round-01 | 5173 `#/rd/selfmadeEntry` 填 `HP-12` / `261111111111` / `175`（**只填不保存，零写库**）→ 右侧标识卡预览三行；再用同模块 `printSelfmadeLabel` 出纸（`window.print` 打桩）量卡盒、抄三行文字；最后 `Page.printToPDF`（media=print）落 75×100 PDF |
| round-02 | `scrollIntoView` + DOM 尺寸复核：加 `kg` 后「物料重量：175 kg」值格 174×18.6px、`wrapped:false`（不折行） |
| round-03 | 找到真正在横向滚动的容器（`.sme-page` / `.portal-content`）滚到最右，截整窗 → 标识卡三行清晰可读（**这张是有效证据**） |
| round-04~06 | 试「元素级裁切截图」：`Page.captureScreenshot` 的 clip 坐标在本机 ego 上对不上（截到空白/错位），最后 `page.screenshot({clip, scale:'css'})` 能出图但内容仍偏移 —— **仅作尝试记录，证据以 round-01/03 为准** |
| round-07 | 5173 `#/rd/selfmadeQuery` 点某行「打印二维码」→ 弹窗「标识卡」三行读到 **`物料重量：0 kg`**（该单 `总数量=0`，服务端回的 0），码文本 `八水合氧氯化锆#261207#0`；只看不打印、不保存 |

## 结论（当时实测）

- 录入页预览与出纸层三行一致：`物料编码：HP-12` / `物料批次：261111111111` / **`物料重量：175 kg`**；
- 二维码内容**没变**：仍是 `HP-12#261111111111#175`（第三段纯数字，扫码端 `Number()` 才解析得动）；
- 纸型没变：`@page{size:75mm 100mm}`，卡盒 75 × 99.6mm，PDF 1 页 75.1 × 99.82mm；
- `node --test src/business/selfmadeLabel.test.js src/business/selfmadeQty.test.js src/core/views/selfmade.test.js` **29/29 通过**；
- 全程**没有保存任何单据**（只在表单里填值看效果），数据库零写入。

> ⚠ 截图不入库（`.gitignore` `*.png`）；入库的是脚本 + 一份出纸 HTML 样例
> （`round-01-label-75x100.html`，由 `make-html.mjs` 生成，可直接在浏览器里看 75×100 的卡面）。
