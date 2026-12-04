# 混料记录「只有已提交才成记录」+「确认人/配料人印姓名」取证(2026-12-04)

## 报障

1. 手机端「混料完成确认」已点确认，电脑端混料记录「确认人」仍为空；
2. 混料记录里出现「什么都未保存」的草稿行；
3. 确认人/配料人显示的是登录账号(admin)，要求显示**姓名**。

## 结论

| 问题 | 结论 |
|---|---|
| 确认人为空 | 服务器接口没问题(实测 `POST /px/mix/confirm` 200、`更新行数=2`、纸面读回确认人)。**那次确认落在测试账套** `HSDZ_MES_TEST`(该单 `确认人=admin`、`asp_time2=2026-12-04 17:12:21`)，而截图/查看的是正式账套 `HSDZ_MES`(该单 `确认人` / `asp_time2` 全 NULL，且仍在待确认清单里)。两账套各存各库(ADR-0003)。 |
| 未保存草稿 | 扫码混料是「扫一项立即落一行(`标记='N'`、无单号)」，点提交才升为单据；中途退出就留下草稿，被混料记录按 `D\|工单号#行号` 成组显示成「未保存」。正式库现存 2 组：`GD-2026-11-0002#1`(2026-12-02 扫的 纸盒 3.98 / 55目乳白网 1.12)、`GD-2026-10-0089#3`(2026-10-21 扫的 雅可比CS 0.39)。 |
| 账号 vs 姓名 | `asp_user1` 存的是登录账号，纸面直接透传 ⇒ 印出 admin。 |

## 本次改动(见 `docs/development/混料完成确认与扫码查询-标识卡改版-20261207.md` §7)

- `MixScanService#recordDocs` 的 where 加 `标记='Y'` ⇒ 草稿不进混料记录；
- 新增 `realNameOf` / `realNamesOf` / `nameOf`(账号 → `yj_user.real_name`，查不到退回账号)，
  应用到 纸面`配料人/确认人/创建人`、待确认`配料人`、`操作人`(openDocs / docsOf / recordDocs)；
  `confirmDoc` 落库改存**姓名**(账号留 `asp_user2`)。

## 复跑方式

`Q.java` = 一次性只读探针(直连 SQL Server 跑一条 SQL，UTF-8 输出)：

```powershell
# 服务器正式库(默认读 deploy/winrm/config.json 那套账号)
java -Dstdout.encoding=UTF-8 -cp tools/lib/mssql-jdbc.jar tools/archive/_mix-record-confirmee-20261204/Q.java "SELECT TOP 5 单据编号,标记,确认人,asp_user2 FROM HSDZ_MES.dbo.wo_mixing_list ORDER BY id DESC"
# 本地开发库:先 $env:YJ_HOST='127.0.0.1'
```

线上接口取证(两个账套对比，需 token):

```powershell
POST /api/auth/login {userName:admin,password:***,factory:YJ|YJ_TEST}
GET  /api/px/mix/unconfirmed            # 待确认清单(配料人应为姓名)
GET  /api/px/mix/doc?docNo=PL2610210002 # 纸面 配料人/确认人 应为姓名
POST /api/px/mix/confirm {单据编号}      # 返回 确认人=姓名
```

## 造数清理

本轮在**测试账套**造的 `PL-TEST-CFM-0124`(2 行)已删除(测试库 `wo_mixing_list` 8 行，0 条 `PL-TEST%` 残留)；
本地开发库造的 `PL-LOCAL-01`(2 行) + `GD-TEST-02#1` 草稿行已删除(本地 0 行)。正式库**未写任何测试数据**。

## 上线情况(2026-12-04 18:11)

- 本次改动 = 提交 `39c093e05`,**已 push**;它随后被并行会话的 `f109392d4`(制程记录查询正反面照片)
  叠在下面一并部署上线(`deploy_src.py --ref f109392d4`,app 重启窗口 18:11 前后有一次 502)。
- 线上实测(正式账套,只读):
  ```text
  GET /api/build                        -> entry assets/index-DFD5u63A.js / staticBuiltAt 2026-12-04 18:11:31
  GET /api/px/mix/records               -> totalSize=1(只剩 PL2610210002;两组草稿 GD-2026-11-0002#1 / GD-2026-10-0089#3 不再出现)
                                           操作人=系统管理员
  GET /api/px/mix/doc?docNo=PL2610210002 -> 配料人=系统管理员 确认人=(空,正式库仍没人确认) 创建人=系统管理员
  GET /api/px/mix/unconfirmed            -> 1 张,配料人=系统管理员
  ```
- 线上实测(测试账套,造 1 行 `PL-TEST-CFM-0125` 后点确认,已删):
  ```text
  待确认 配料人=系统管理员
  POST /px/mix/confirm -> {"确认人":"系统管理员","更新行数":1}
  库里          -> 确认人=系统管理员 / asp_user2=admin / asp_time2=2026-12-04 18:15:39
  ```
- 界面(ego,线上 8090 · 测试账套):「单据选择」只剩 1 张(草稿不再显示);纸面 17 列里
  **配料人 = 系统管理员、确认人 = 系统管理员**(原来是 admin),截图 `after-deploy-paper.png`。
- 清理:造数已删(测试库 `wo_mixing_list` 8 行、`PL-TEST%` 0 条;正式库未写任何数据,10 行、已确认 0 行)。

## 本会话两次单独部署尝试(均未改变服务器状态)

| 尝试 | 结果 | 原因 |
|---|---|---|
| `--ref 39c093e05`(18:00) | `SRC-NO-BACKEND` | 服务器拉 GitHub zip 后 `C:\yj-deploy\_src\YINJIA-*` 里 backend 不完整(与并行会话的部署抢同一 `_src` 目录) |
| `--ref 39c093e05`(18:03) | `SRC-DOWNLOAD-FAIL` / `curl (23) client returned ERROR on write` | 同上:并发写同一目录 + 删除残留失败(`Remove-Item ... directory is not empty`,文件仍在被另一进程写) |

⇒ **同一台服务器不要两个会话同时 `deploy_src.py`**;要部署先确认 `C:\yj-deploy\_src` 没人动
(或等对方的 `npm ci`/`mvn` 结束)。另:18:20 起 5985 返回 **502**,WinRM 取不到 jar SHA256,
该指纹请以部署执行方(#95)的台账为准。
