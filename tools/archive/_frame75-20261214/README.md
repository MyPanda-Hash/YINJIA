# 灌料框标、混料称重标 75 × 100 mm 验证（2026-12-14）

`frame-75x100.pdf` 是示例工单的单张试打样，供核对纸型，不能用于报工。以实际大小打印，竖版、无边距、关闭页眉页脚。先核对热敏机驱动和浏览器纸型，再核对纸卷与间隙校准。不要在模板里加入针对某台设备的偏移。

## 浏览器

在仓库根目录装好 frontend 依赖，将本目录中的三个 mjs 复制到 `_scratch/ego-frame75-20261214/`。依次运行以下三轮，替换成当前仓库绝对路径。

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/_scratch/ego-frame75-20261214/round-01.mjs')"
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/_scratch/ego-frame75-20261214/round-02.mjs')"
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/_scratch/ego-frame75-20261214/round-03.mjs')"
```

首轮创建任务，第二轮改用实际的「物料规格」字段注入长文本并检查溢出，以第二轮输出为准。末轮释放任务。使用实际 printInPage 通道，截住 window.print 后生成 PDF，不发往打印机。

- 框标、混料称重标、长规格、自制料卡各 1 页，连续 3 张框标为 3 页。用 pdfinfo 核查，Chromium 输出 212.88 × 282.96 pt（约 75.1 × 99.8 mm）。试打样以 PyMuPDF 的 show_pdf_page 等比置于 75 × 100 mm 的页面，pdfinfo 实测 212.598 × 283.465 pt。
- 框标与称重标的行无重叠，二维码宽约 87 CSS 像素，末行距二维码约 12 像素。用 pdftoppm -r 150 -png -singlefile 渲染检查。frame.png 为试打样，mixed.png 为称重标，long.png 为长规格。
- 自制料标识卡原已为 75 × 100 mm，纸型选错时的对照见 [此前的实验](../_label-center-20261212/README.md)。

## 打印代理

在仓库根目录运行 `powershell -NoProfile -ExecutionPolicy Bypass -File tools/archive/_frame75-20261214/check.ps1`。脚本提取纸型选择、校验和实际打印绘制回调，使用内存画布，不操作打印机。发行包脚本和 tools/printing 下的脚本均通过。正确优先选择 75 × 100 mm，拒绝返回 4 × 6 英寸或横向的页面，三张连续绘制后停止。agent-1.png 为首张。未连接客户热敏机，现场纸型及实际出纸待确认。
