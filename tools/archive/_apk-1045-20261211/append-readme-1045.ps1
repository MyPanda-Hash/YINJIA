# append-readme-1045.ps1 — 给 android/README.md 追加 §28(1.0.45 出包记录)
$ErrorActionPreference = 'Stop'
$p = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path 'android\README.md'
$txt = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
if ($txt.Contains('## 28. 2026-12-11')) { throw '该版本记录已存在' }
$nl = if ($txt.Contains("`r`n")) { "`r`n" } else { "`n" }

$section = @'

---

## 28. 2026-12-11 第二次出包:**1.0.45**(修手机端「生产领料」混料卡片白屏 —— fmtQty 未导入)

> 用户口径:「顺便帮我打包」—— 把 15:09 的 `847928707` 补进安装包(上一版 1.0.44 是 14:51 用 14:23 的
> `frontend/dist` 打的,不含这条修复)。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.45`、`versionCode=46`(上一版 44/45 ⇒ 可覆盖升级)。
  本包前端 = HEAD `847928707` 的构建,入口 `assets/index-Bi6hUtdc.js`。
- **本版与 1.0.44 的唯一差异**(`847928707`):手机端「生产领料」列表 `MobilePickList.vue` 的 `progText()`
  调 `fmtQty()` 却没 import ⇒ 渲染到**混料卡片**就 `ReferenceError: fmtQty is not defined`、Vue 中断整片白
  (组装卡片走提前 return,初看不触发)。修法 = 补 `import { fmtQty, locateQueryOf }` + 新增护栏
  `business/mobileViewImports.test.js`(手机扫码 5 页静态扫描:模板/脚本里调用的纯函数必须有 import 或本地定义;
  另锁一条「混料进度必须 import fmtQty」)。
- **实证差异**:1.0.44 包里 `MobilePickList-BJQqUOsz.js` 有 **2 处裸 `fmtQty(` 调用**;
  本包 `MobilePickList-Bdy2_ZpA.js` 为 **0 处**(见 `verify-apk.mjs` 的 `bareFmtQtyCalls` 断言)。
- 部署台账 #146 已记录 `847928707` 上线，网页混料卡片验收通过。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=46`、`versionName=1.0.45`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.44 同一把钥匙);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.45.apk` **3,507,165 字节**,SHA-256 `7700493C603A90AF24AFBF914934B0B241FD304C92D03FF7EDA01DAC3F21976F` |
| 前端资源 | APK 内 `assets/www` **235 个文件** = `frontend/dist`(0 失配 / 0 缺失 / 0 多余)、逐文件 SHA-256 全等、0 反斜杠;入口 `assets/index-Bi6hUtdc.js` |
| 修复在包内 | `MobilePickList-Bdy2_ZpA.js`:裸 `fmtQty(` = **0 处**(1.0.44 是 2 处),「已领」进度文案仍在 |
| 旧功能仍在包内 | `MobilePickDoc`「提交本批/结单」、`PanelxList`「联单/选择送货单」、`MobileSemiPrintDoc`「物料水分」、`index`「使用记录汇总表/设备使用汇总表/241×140」、`selfmadeLabelPrint`「自制料标识卡」 |
| dex | 494,612 字节、`class_defs_size=332`(与 1.0.44 一致 ⇒ 原生壳未改);`scanMulti / takePhoto / hasCamera / http://36.140.66.163:8090` 全在 |
| 自证脚本 | `node tools/archive/_apk-1045-20261211/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.44 一对,现在只有 1.0.45;`android/build/` 中间产物也清掉。
'@

$section = $section.Replace("`r`n", "`n").Replace("`n", $nl)
if (-not $txt.EndsWith($nl)) { $txt += $nl }
$enc = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($p, $txt + $section + $nl, $enc)
Write-Host 'appended section 28'
