# 混料记录「导出 → 打印(A4 横向)」取证 2026-12-07

对应改动:`docs/development/混料记录-打印替代导出-A4横向-20261207.md`
用户口径:「混料记录不是要导出,而是要打印,打印的大小就是 A4 纸横过来」

## 怎么复跑

```powershell
# ① 前端源码版(5173)与后端(8090)都在跑
# ② ego 浏览器(脚本里的 taskSpace 名 = mix-record-print-20261207)
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/mix-record-print-20261207/round-16.mjs')"
```

> ⚠ 登录工厂要选 **YINJIA-MES·测试库**(顶栏厂名下拉 → 输入该账套密码 → 切换并重新登录)。
> 测试库重建后单据会变(`PL2612040001` 的行在 `wo_mixing_list`、但 `/px/mix/doc` 查不到 ⇒
> 页面红条「加载失败:没有找到混料单」),脚本 round-16 会逐张试到能取纸面为止。

## 各轮看什么

| 脚本 | 取证点 | 结论 |
|---|---|---|
| `round-01.mjs` | 打开混料记录页 | 工具栏只有「打印」,页面内搜不到「导出 Excel」 |
| `round-06.mjs` | 切测试库 + 选单 | 左列表 7 张、选中后「当前单据 PL2611180001 · 打印次数 N」 |
| `round-13.mjs` / `round-13-panel.png` | 面板 + 点击「打印」 | `window.print()` 调 1 次;注入纸面 `@page{size:297mm 210mm}`、17 个 `<th>`、11 个合并格;提示「已调用本机打印」;打印次数 +1 |
| `round-16.mjs` / `round-16-print-media.png` | print 媒体下的这张纸 | 标题「成型配料记录」+ 文件编码 YJ-QR-147;纸宽 281mm(= 297 − 8×2);时间按空格折两行、批次号一行印完 |
| `round-17.mjs` / `round-17-final.png` | 收尾复看(刷新后) | 「打印」按钮在、`title` = 「A4 横向打印当前这张纸」、页面上搜不到「导出 Excel」 |
| `round-18.mjs` / `round-18.pdf` | 用户报障「为什么打印出来有空行」取证 | 5 个物料 ⇒ 纸面仍画 8 行(3 行空);`@page{size:297mm 210mm}` 在 `preferCSSPageSize` 下 PDF 是 297×210,但真实打印对话框退回「纵向」 |
| `round-19.mjs` / `round-19.pdf` | 修完复验(量数 + 真 PDF) | `rows=5`、`emptyRows=0`、`rowspan="5"`;`@page{size:A4 landscape;margin:8mm}`;PDF 页尺寸 **297×210mm** |
| `round-20.mjs` / `round-20-print-media.png` | 修完的纸面截图 | 纸宽 281mm、**5 行数据、0 空行**(与面板上的物料行数一致) |

> 📌 `.gitignore` 里 `*.png` 是全局忽略的,**截图只落在本地**(本目录),进仓库的是脚本 + 本 README;
> 截图按上面的轮次名重新跑一遍即可复现。

`round-13-print-media.png` 是**修字号前**的截图(批次号被劈成 `PL261118000` / `1`),
`round-16-print-media.png` 是修完的 —— 两张放一起就是为了说明「为什么要改 `word-break` 与 `td.mg` 字号」。

## 打桩说明

自动化里 `window.print()` 被替换成计数器(`window.__printCalls += 1`),
否则会弹 Edge 原生打印对话框,CDP 截不到也点不了。产物检查靠 `#yj-print-host` 里的 HTML,
视觉靠 `Emulation.setEmulatedMedia({media:'print'})` + 截图。
