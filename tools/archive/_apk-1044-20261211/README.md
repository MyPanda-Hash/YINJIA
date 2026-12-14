# APK 1.0.44 出包取证(2026-12-11)

> 2026-12-14 复核。原包已不在本机。无参数时只复核提交 `bc0cbb742` 的 235 个静态文件，显示 `RESULT: SOURCE ONLY`。要核验实际 APK，请在命令后传入 1.0.44 原始包路径。
> 复验命令为 `node tools/archive/_apk-1044-20261211/verify-apk.mjs`。以下命令与安装路径仅记录出包当日操作，勿重跑旧升版或追加文档脚本。

> 用户口径:「打包一个新的手机版给我」。整站前端重打进 APK,原生壳一行未改。

## 1. 结论

| 项 | 值 |
|---|---|
| 产物 | `android/dist/yinjia-mes-1.0.44.apk` |
| 体积 / SHA-256 | 3,507,165 字节 / `B5DB2FF2131A388CFF580049AB0344D40DA20D0589AF4FE369BD18BE7F974A7E` |
| 包名 / 版本 | `com.yinjia.mes.app` / `versionCode=45` / `versionName=1.0.44` |
| 签名 | `CN=Yinjia MES Debug`(debug.keystore,`b455080b…9cbc` = 与 1.0.43 同一把钥匙 ⇒ 可覆盖升级) |
| 前端 | `frontend/dist` 235 个文件逐文件 SHA-256 与 APK 内 `assets/www` 全等;入口 `assets/index-DOOBthah.js` |
| 服务器依赖 | 已就绪:部署台账 #145 = `bc0cbb742` jar + `migrate-pick-batch-rounds-20261211.sql`(两账套) |
| 真机 | 未验证(`adb devices` 为空);插上手机后跑 `android\install.ps1` |

## 2. 本轮跑过的命令

```powershell
# 1) 版本号(唯一真源:build.ps1)
powershell -ExecutionPolicy Bypass -File tools\archive\_apk-1044-20261211\_bump-apk-1044.ps1

# 2) 出包(约 40s;SDK 走 android/sdk.ps1 探测,E:\SDK)
powershell -ExecutionPolicy Bypass -File android\build.ps1

# 3) 内容自证(逐文件 SHA-256 + 新功能串在包内)
node tools\archive\_apk-1044-20261211\verify-apk.mjs

# 4) 包信息 / 签名 / 对齐 / dex / manifest 标志
& E:\SDK\build-tools\34.0.0\aapt2.exe dump badging android\dist\yinjia-mes-1.0.44.apk
& E:\SDK\build-tools\34.0.0\apksigner.bat verify -v --print-certs android\dist\yinjia-mes-1.0.44.apk
& E:\SDK\build-tools\34.0.0\zipalign.exe -c 4 android\dist\yinjia-mes-1.0.44.apk
```

## 3. 证据(实测输出摘要)

- `aapt2 dump badging`:`versionCode='45' versionName='1.0.44'`、`sdkVersion:'24'`、`targetSdkVersion:'34'`、
  label「银嘉MES」、4 个权限(INTERNET / ACCESS_NETWORK_STATE / CAMERA / VIBRATE)。
- `apksigner verify -v`:**v2 + v3 = true**、证书 `CN=Yinjia MES Debug` / `b455080b69046052887e6c5d5afe8dd2472b2d5f873f91479d75cd5d97159cbc`。
- `zipalign -c 4`:**exit 0**。
- `verify-apk.mjs`:**`RESULT: PASS`** ——
  `distFiles=235 / apkAssetsWww=235 / identical=235 / mismatch=[] / missing=[] / extra=[] / backslashEntries=0`。
- dex:494,612 字节、`class_defs_size=332`(与 1.0.43 相同 ⇒ 原生壳未改);
  `scanMulti / takePhoto / hasCamera / __yjScanResultMulti / http://36.140.66.163:8090` 全部命中。
- manifest:`usesCleartextTraffic=true`、`networkSecurityConfig=@0x7f060000` 仍在(WebView 能开 http 后端)。
- 新功能串在包内:
  - `MobilePickDoc-BvbtOaiz.js` →「提交本批」「结单」;
  - `PanelxList-ClyK0HhL.js` →「联单」「选择送货单」;
  - `MobileSemiPrintDoc-DCPa6FqB.js` →「物料水分」;
  - `index-DOOBthah.js` →「使用记录汇总表」「设备使用汇总表」「241×140」;
  - `selfmadeLabelPrint-CijrV3Up.js` →「自制料标识卡」。

## 4. 本版带上的前端改动(1.0.43 → HEAD `bc0cbb742`,23 个前端提交)

1. 扫码领料「用料表」可编辑 + 分批生单(提交本批 / 结单,一工单多轮领料)+ 混料多轮领料(`4f2452eff`);
2. 送货单打印:窄纸(≤700px)右边不再裁掉、241×140 联单版式、联单行表按内容列宽(`b56bb2676` / `9e1b510e5`);
3. 扫码混料「物料水分」挪到半成品称重提交并必填(`323fe2070`);「已投 / 剩余应投」按前几锅实投算(`3790adf40`);
4. 合单生单「选择送货单」带入批次号 / 本次送货 / 赠品数量(`e7d45fc42`);送货单(无金额)去交期(`01ae2177a`);
   打材料码弹窗批次号 / 生产日期整单统一填(`78cb50599`);
5. 生单页「领料单」打印默认不勾选 + 文案(`37c481ee6`);
6. 标识卡:商品标识卡竖排 / 二维码内缩 / 内容下移 27mm(`8b073c852` / `d92c10689` / `32d03569b`);自制料标识卡 75×100(`ac8b907b8`);
7. 菜单:新增分组(`6c21fe4bb`)、「试验记录汇总表」改名「使用记录汇总表」(`a59f0b5d1`)、设备使用汇总表独立页(`0653ef70e`);
8. 产品信息表双列版式 + 产品名称带入规格书(`97d8a4899` / `a0263ebef`);标准库维护不再冲掉填写(`1dbf805f3`);
9. 待检验目录死行提示(`935d58653`)、规格书勾选落点修复(`c157f92fb`)与修订记录 18 行(`5f93b279e`)、
   合并 origin/main(`47076e5b8`)。

## 5. 安装

- 手机直接装 `android/dist/yinjia-mes-1.0.44.apk`(覆盖安装,数据保留);
- 或插 USB:`powershell -ExecutionPolicy Bypass -File android\install.ps1`(按 LastWriteTime 取最新包);
- 装好后默认连 `http://36.140.66.163:8090`;要连别的服务器点顶部「设置 / 服务器地址」。

## 6. 注意

- `android/dist/` 已按惯例只留 1.0.44(1.0.43 一对已删,该目录在 `.gitignore` 里,删了就没了)。
- 本次未改 `AndroidManifest.xml` / Java;版本号仍只由 `android/build.ps1` 的 `$version` / `$versionCode` 注入。
- `build.ps1` 必须保持 UTF-8 **带 BOM**;`_bump-apk-1044.ps1` / `append-readme-1044.ps1` 也都是带 BOM 写的,
  用 `powershell`(5.1)执行才不出乱码。
