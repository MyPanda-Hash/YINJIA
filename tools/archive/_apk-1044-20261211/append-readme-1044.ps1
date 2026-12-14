# append-readme-1044.ps1 — 给 android/README.md 追加 §27(1.0.44 出包记录)
$ErrorActionPreference = 'Stop'
$p = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path 'android\README.md'
$txt = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
if ($txt.Contains('## 27. 2026-12-11')) { throw '该版本记录已存在' }
$nl = if ($txt.Contains("`r`n")) { "`r`n" } else { "`n" }

$section = @'

---

## 27. 2026-12-11:出 **1.0.44**(对齐服务器 bc0cbb742:扫码领料用料表/分批生单/混料多轮 / 送货单联单窄纸 / 水分改称重 / 标识卡版式 / 使用记录汇总表)

> 用户口径:「打包一个新的手机版给我」—— 把 1.0.43 之后的整批前端改动打进包。

- **做法**:`frontend/dist` 整份收进 `assets/www` → `aapt2 / javac / d8 / zip / zipalign / apksigner`;
  **原生壳一行未改**。`versionName=1.0.44`、`versionCode=45`(上一版 44 ⇒ 可覆盖升级)。
  `frontend/dist` 与仓库 `backend/src/main/resources/static` **逐文件 SHA-256 全等**(`1f7481326`),
  即本包前端 = HEAD `bc0cbb742` 的构建产物。
- **本版带上的前端改动**(`8456b0f89` → HEAD `bc0cbb742`,23 个提交):
  1. **扫码领料「用料表」可编辑 + 分批生单**(`4f2452eff`):用料表行内可改、按批「提交本批」/「结单」,
     一工单多轮领料;混料多轮领料同口径;
  2. **送货单打印**(`b56bb2676` / `9e1b510e5`):窄纸(≤700px)右边不再整块裁掉;新增 241×140 联单版式;
     联单行表按内容列宽;
  3. **扫码混料物料水分**(`323fe2070`):从「提交本锅」挪到**半成品称重提交**,且必填(空 / >30 点不亮「称重提交」),
     单据上已有值则沿用(兼容 1.0.42 老 App);「已投 / 剩余应投」按前面各锅实投计算(`3790adf40`);
  4. **合单生单加「选择送货单」**(`e7d45fc42`):按送货单带入批次号 / 本次送货 / 赠品数量;
     送货单(无金额)去交期列(`01ae2177a`);打材料码弹窗批次号 / 生产日期改整单统一填(`78cb50599`);
  5. **生单页「领料单」打印默认不勾选 + 文案**(`37c481ee6`,打的是整张领料单,不是工单二维码);
  6. **标识卡版式**:商品标识卡改竖排、二维码内缩 6→12mm、内容整体下移 27mm
     (`8b073c852` / `d92c10689` / `32d03569b`);新增**自制料标识卡**(75×100,`ac8b907b8`);
  7. **菜单**:「试验记录汇总表」改名「使用记录汇总表」(`a59f0b5d1`)、新增分组(`6c21fe4bb`)、
     新增「设备使用汇总表」独立页(导出 + 权限,`0653ef70e`);
  8. **产品信息表**:基本信息区双列版式、产品名称输入并带入规格书(`97d8a4899` / `a0263ebef`);
     标准库维护改完只刷配置、不再重载列表冲掉填写(`1dbf805f3`);
  9. **其它**:待检验目录「挂靠单据已作废」给原因并可关掉死行(`935d58653`);规格书标准库勾选落点修复
     (`c157f92fb`)、修订记录只读补到 18 行(`5f93b279e`);合并 origin/main(合单生单选送货单 + 送货单去交期)
     `47076e5b8`。
- **依赖已就绪**:部署台账 #145 已把服务器换到 `bc0cbb742`(built 2026-12-11 14:48:18)+ 两账套跑
  `migrate-pick-batch-rounds-20261211.sql` ⇒ 本包调用的接口/列全在,**只装 APK 即可**,不需要再换 jar / 跑迁移。
- **验证(不需要手机的部分全绿)**:

| 项 | 结果 |
|---|---|
| 包信息 | `com.yinjia.mes.app`、`versionCode=45`、`versionName=1.0.44`、`minSdk 24`、`targetSdk 34`、label「银嘉MES」 |
| 签名/对齐 | `apksigner verify` 通过(v2+v3;`CN=Yinjia MES Debug`,`b455080b…9cbc` = 与 1.0.43 **同一把钥匙**);`zipalign -c 4` exit 0 |
| 体积/指纹 | `dist/yinjia-mes-1.0.44.apk` **3,507,165 字节**(3.35 MB),SHA-256 `B5DB2FF2131A388CFF580049AB0344D40DA20D0589AF4FE369BD18BE7F974A7E` |
| 前端资源 | APK 内 `assets/www` **235 个文件** = `frontend/dist`(235 文件 / 0 失配 / 0 缺失 / 0 多余)、逐文件 SHA-256 全等、0 反斜杠;入口 `assets/index-DOOBthah.js` |
| dex | 494,612 字节、`class_defs_size=332`(与 1.0.43 一致 ⇒ 原生壳未改);`scanMulti / takePhoto / hasCamera / __yjScanResultMulti / http://36.140.66.163:8090` 全在 |
| 改动在包内 | `MobilePickDoc` 含「提交本批 / 结单」;`PanelxList` 含「联单 / 选择送货单」;`MobileSemiPrintDoc` 含「物料水分」;`index` 含「使用记录汇总表 / 设备使用汇总表 / 241×140」;`selfmadeLabelPrint` 含「自制料标识卡」 |
| 自证脚本 | `node tools/archive/_apk-1044-20261211/verify-apk.mjs` ⇒ `RESULT: PASS` |
| 真机 | `adb devices` 为空 ⇒ **仍未真机验证**;插上后跑 `powershell -ExecutionPolicy Bypass -File android\install.ps1` |

- **`android/dist/` 只留最新**:删掉 1.0.43 一对,现在只有 1.0.44;`android/build/` 中间产物也清掉。
'@

$section = $section.Replace("`r`n", "`n").Replace("`n", $nl)
if (-not $txt.EndsWith($nl)) { $txt += $nl }
$enc = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($p, $txt + $section + $nl, $enc)
Write-Host 'appended section 27'
