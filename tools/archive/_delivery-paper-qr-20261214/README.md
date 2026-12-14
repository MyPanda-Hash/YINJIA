# 送货单纸型、方向与二维码验证

普通打印和合单每次开窗都从当前站点的 `yj.print.paper.default` 读取纸型和方向。同一浏览器沿用原设置。选 241×140 联单时默认横向，纵向使用 140×241 毫米。未设置时跟随打印机。打印机驱动仍需支持实际装入的纸张。

送货单右上角恢复一个 26 mm 二维码，按打印快照的每一行写入 `来源订单号@物料编码@本次送货数量`，以分号连接。普通单取表头订单号。赠品分行计入，不含补空行。超出二维码容量时返回打印失败，避免漏行。该约定取代此前无金额送货单去码的要求。有金额版不印码。

## 复跑

使用本地 5173 开发服。脚本只在新测试标签中挂载真实组件，模拟接口、浏览器存储和物理打印，不写账套。复跑时可先复制到临时目录，再用新路径运行，避免覆盖取证截图。

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_delivery-paper-qr-20261214/round-17.mjs')"
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_delivery-paper-qr-20261214/round-18.mjs')"
Set-Location tools/archive/_delivery-paper-qr-20261214
$cp="$HOME/.m2/repository/com/google/zxing/core/3.4.0/core-3.4.0.jar;$HOME/.m2/repository/com/google/zxing/javase/3.3.0/javase-3.3.0.jar"
$java=Join-Path $env:JAVA_HOME 'bin/java.exe'
& $java -cp $cp Decode.java ordinary-landscape.png ordinary-portrait.png merged-landscape.png merged-portrait.png
```

## 实测

普通打印选择联单后合单自动选中横向，合单改纵向后普通打印自动选中纵向。四张浏览器打印样例各 1 页，横向 241×140、纵向 140×241 mm。合单两单三行，ZXing 从打印截图解得两笔来源订单、数量 2600、600、500，合计 3700。另验 A4 横向 297×210 mm 和英日文方向选项。未在供应商针式打印机上实打。
