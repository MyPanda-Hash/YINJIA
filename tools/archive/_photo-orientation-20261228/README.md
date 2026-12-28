# 安卓拍照方向与制程记录预览

安卓 1.0.65（versionCode 66）在压缩 JPEG 时旋正像素。后摄角度来自所用摄像头，设备方向取快门时的读数。传感器无法判断方向时按锁定的竖屏取景框保存。扫码模式继续使用原来的预览和解码坐标。

旧版以 yj_photo_ 加 13 位毫秒时间戳和 .jpg 命名，压缩后不保留拍摄方向。旧版横向文件在预览时默认顺时针转 90°。原本横拍、反向握持等情况可用左转或右转调整。新版文件在扩展名前多出 _v2，预览不自动补转。预览调整仅影响本次查看，下载保留原件。普通相册文件沿用浏览器预览。无需改库或重传历史附件。

## 本地复核（初始开发版 1.0.63）

在项目根目录用 JDK 25 和 Node 运行以下命令。

~~~powershell
javac -encoding UTF-8 -d .tmp/photo-test android/app/src/com/yinjia/mes/app/PhotoRotation.java tools/archive/_photo-orientation-20261228/PhotoRotationTest.java
java -cp .tmp/photo-test com.yinjia.mes.app.PhotoRotationTest
node --test frontend/src/core/panel/nativePhotoPreview.test.js frontend/src/core/views/attachmentPreview.test.js frontend/src/core/views/selfmade.test.js frontend/src/business/nativeCamera.test.js frontend/src/business/selfmadePhoto*.test.js
java -cp tools/lib/mssql-jdbc.jar tools/archive/_photo-orientation-20261228/PhotoSample.java
~~~

11 组角度、51 项前端测试均通过。构建验证包括 npm run build、Maven package（跳过后端测试）、APK 版本与原签名校验、DEX 方向处理检查和安装包、JAR、静态目录 284 个文件逐一比对。架构检查在基线 e79939f2c7 及本次修改后均报相同的 21 个既有问题。

## 现场复测范围

两个本地账套均未找到匹配的旧照片。EGO 在连接阶段未成功，round-01.mjs 只记录启动步骤，无截图。尚未使用真机复拍。现场可在自制料制程记录查询中查看旧流程卡，检查默认右转、手动旋转、原始大小、适应窗口和原图下载。新版手机应分别竖拍、横拍及平放拍摄含明显顶部标记的纸张，核对取景、下载原件和电脑显示方向，确认扫码仍按原有方式识别。

## 合并发布

远端已有 1.0.63、1.0.64，正式合并改用 1.0.65。以 81b7983de6 的采购数量修复为基础合入照片方向与自制检验修复，解决英日文词条冲突时保留两组翻译。角度测试 11 组、前端专项 51 项通过，安装包内 290 个网页资源与构建输出逐一一致，入口 assets/index-C9HModFC.js。
