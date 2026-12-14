# APK 1.0.45 出包取证(2026-12-11 第二次出包)

> 2026-12-14 复核。从本机 `android/releases/` 读取原始 APK，逐个核对 235 个文件及整包 SHA-256。也可传入其他位置的原包路径。加 `--source-only` 可独立核对提交 `847928707` 的静态资源。
> 复验命令为 `node tools/archive/_apk-1045-20261211/verify-apk.mjs`。以下命令与安装路径仅记录出包当日操作，勿重跑旧升版或追加文档脚本。

> 用户口径:「顺便帮我打包」—— 把 15:09 的 `847928707`(生产领料列表混料卡片 `fmtQty` 未导入导致整页空白)补进安装包。
> 上一版 1.0.44 是 14:51 用 14:23 的 `frontend/dist` 打的,**不含**这条修复。

## 1. 结论

| 项 | 值 |
|---|---|
| 产物 | `android/dist/yinjia-mes-1.0.45.apk` |
| 体积 / SHA-256 | 3,507,165 字节 / `7700493C603A90AF24AFBF914934B0B241FD304C92D03FF7EDA01DAC3F21976F` |
| 包名 / 版本 | `com.yinjia.mes.app` / `versionCode=46` / `versionName=1.0.45` |
| 签名 | `CN=Yinjia MES Debug`(`b455080b…9cbc` = 与 1.0.44 同一把钥匙 ⇒ 覆盖升级) |
| 前端 | `frontend/dist` 235 文件逐文件 SHA-256 与 APK 内 `assets/www` 全等;入口 `assets/index-Bi6hUtdc.js` |
| 本版业务修复 | `MobilePickList` chunk:旧 `BJQqUOsz`(2 处裸 `fmtQty(`) → 新 `Bdy2_ZpA`(**0 处**) |
| 服务器 | 部署台账 #146 已记录 `847928707` 上线，网页混料卡片验收通过 |
| 真机 | 未验证(`adb devices` 为空) |

## 2. 命令

```powershell
pwsh -NoProfile -File tools\archive\_apk-1045-20261211\_bump-apk-1045.ps1   # 版本 → 1.0.45 / 46
powershell -ExecutionPolicy Bypass -File android\build.ps1                  # 出包(~40s)
node tools\archive\_apk-1045-20261211\verify-apk.mjs                        # 内容自证 → PASS
pwsh -NoProfile -File tools\archive\_apk-1045-20261211\append-readme-1045.ps1
```

## 3. 证据(实测)

- `aapt2 dump badging`:`versionCode='46' versionName='1.0.45'`、minSdk 24、targetSdk 34、label「银嘉MES」。
- `apksigner verify -v`:v2 + v3 = true,证书 `b455080b69046052887e6c5d5afe8dd2472b2d5f873f91479d75cd5d97159cbc`。
- `zipalign -c 4`:exit 0。
- `verify-apk.mjs`:`RESULT: PASS`;`distFiles=235 / identical=235 / backslashEntries=0`;
  `bareFmtQtyCalls=0`(1.0.44 的包内是 2)。
- dex:494,612 字节、`class_defs_size=332`(原生壳未改),`scanMulti / takePhoto / hasCamera` 与
  `http://36.140.66.163:8090` 全在。
- 1.0.44 的功能串抽查仍在:`MobilePickDoc`(提交本批/结单)、`PanelxList`(联单/选择送货单)、
  `MobileSemiPrintDoc`(物料水分)、`index`(使用记录汇总表/设备使用汇总表/241×140)、
  `selfmadeLabelPrint`(自制料标识卡)。

## 4. 安装

- 手机直接装 `android/dist/yinjia-mes-1.0.45.apk`(覆盖安装,数据保留);
- 或插 USB:`powershell -ExecutionPolicy Bypass -File android\install.ps1`(取 dist 里最新包);
- 默认连 `http://36.140.66.163:8090`。

## 5. 注意

- `android/dist/` 只留 1.0.45(1.0.44 一对已删,该目录 `.gitignore` 内)。
- 本版只改了版本号与 README;**原生壳、Manifest、resources 一行未动**。
- 两个脚本(`_bump-apk-1045.ps1` / `append-readme-1045.ps1`)均 UTF-8 带 BOM。
