# 安卓 1.0.46 出包和现场兼容性检查

2026-12-14，已生成本地安装包。**暂缓现场分发**。本次只读核对服务器，未推送代码、部署、执行迁移或修改业务数据。

## 构建与复验

| 项目 | 结果 |
|---|---|
| 来源 | 本地 `1a96dbb9878cd5b3e9f14b5560d3f79a948a222c`，打包时 frontend 及 android/app 没有未提交改动 |
| 产物 | `android/dist/yinjia-mes-1.0.46.apk`，3,536,559 字节，SHA-256 为 `4877CBE4B8FA840CD9E1A80C6758D54E8163EAC7209773EC7D4E5B9A12159220` |
| 版本 | `com.yinjia.mes.app`，versionName 1.0.46，versionCode 47，minSdk 24，targetSdk 34 |
| 证书 | v2 和 v3 通过，证书 SHA-256 为 `b455080b69046052887e6c5d5afe8dd2472b2d5f873f91479d75cd5d97159cbc`，zipalign 4 通过 |
| 包内前端 | `assets/index-CeVRxELk.js`。重新构建的 243 份资源与 APK 逐文件一致。保留[构建时清单](../../../android/releases/1.0.46.json)，不依赖此后的 frontend/dist |
| 原生部分 | 使用 JDK 25，DEX 有 332 个类，共 494,692 字节。相机、拍照、多码扫描回调和默认服务地址均在。未接真机验证 |
| 构建检查 | npm 构建通过。JDK 25 下在独立目录用 Maven 离线执行 `-DskipTests package` 通过，未替换开发服务的 jar |
| 自动检查 | 181 项相关前端测试和 6 项打包保护测试通过。全仓 `architecture-audit.mjs` 仍报 23 处既有 core 跨层引用，本次未改 frontend 或审计规则 |

构建前本机 frontend/dist 有 241 个文件，对应 `60d4fc78e`。默认打包已改成先执行 npm 构建，再直接嵌入新文件。本次构建与 HEAD 保存的后端静态文件入口名不同，后者为 `index-B4z7SWkH.js`，本次没有替换它。APK 以新生成的清单为准。

```powershell
# 仓库根，Node.js 22。每条 verify-apk 命令也可在末尾传原始安装包路径
node tools/archive/_apk-1046-20261214/verify-apk.mjs
node tools/archive/_apk-1045-20261211/verify-apk.mjs
node tools/archive/_apk-1044-20261211/verify-apk.mjs
node --test tools/archive/_apk-1046-20261214/guard.test.mjs
```

- 1.0.45 的 APK 和 .idsig 已留存在本机 `android/releases/`。原包与 235 份历史资源全部匹配。1.0.44 无原包，复验只显示 `SOURCE ONLY`。这两版的资源清单由 12 月 11 日对应提交的静态资源补建，按原工作区还原 favicon.svg 的 CRLF。历史复核需本地 Git 能读取该提交。整包 SHA-256 来自当时的出包记录。
- 已实际重跑 1.0.46 打包命令，返回 1，安装包、.idsig、发布清单和前端入口的哈希及修改时间均未变。保护测试另覆盖已登记但本机缺包、只改版本名、降版、孤立同名包、合法升号及同长度文件被改写的情况。

## 现场核验

09:38（UTC+8）通过工作区密码库授权的加密 WinRM 会话核对。GitHub 主分支 `6640f08ed` 的部署台账 #149 记录换包至 `a66453776`，#150 只改面板名并重启。现场 jar 的 SHA-256 为 `424847F8BE7E3509215EE3BA2EBFD8CFAC7E4FFC4B0B27D13F369A34375B0297`。公开首页返回 200，实际入口为 `assets/index-CPN4f1Jc.js`。jar 中有多个 index 文件，按首页引用确认现役入口。

| 依赖 | 现场应用 | 正式库和测试库（各 970 条记录） |
|---|---|---|
| 领料回退 | 缺 WoPickDemandService，MobilePickController 无 /reopen | `migrate-wo-pick-stale-qty-20261211.sql` 均未登记，未据此推断残留业务行数 |
| 工单物料表 | 缺 WoBomSheetController | `migrate-wo-bom-sheet-20261211.sql` 均未登记，打印授权和英文面板名均为 0 |
| 混料称量 | 缺 MixWeigh | `migrate-mix-job-weigh-20261214.sql` 均未登记，3 张表均缺，比例和单位列检查未通过 |
| 灌料框标 | 缺 FrameLabelController | `migrate-wo-frame-label-20261214.sql` 均未登记，批次和框标关键列检查未通过 |
| 成品打码 | 缺 FinishLabelController | `migrate-wo-finish-label-20261214.sql` 均未登记，箱码和请求号列检查未通过 |

[只读检查脚本](check_server.py) 沿用 [12 月 12 日的连接方式](../_mes-ingress-20261212/README.md)。经密码库向 Python 隔离进程提供 `YJ_SERVER_PASS`，参数为 `-I -B tools/archive/_apk-1046-20261214/check_server.py`。需有 pypsrp，原环境在 `_scratch/mes-psrp-client`。结果保存在本机 `_scratch/apk-1046-20261214/server.json`，仅记录应用指纹、结构、授权计数和指定迁移的登记情况。退出 0 表示取证完成，是否兼容看结果。

打包时本地与远端各有独立提交，远端另有 25 个提交，包括已上线的研发功能。后续部署需先合并双方代码，保留线上改动，复核差异后定向迁移和更新应用，验证两账套及车间打印代理。若合并改变前端，应升号出新包并重新验证。
