# APK 1.0.36 + 线上核对「混料记录那批口径」(2026-12-04 18:4x)

## 1. 线上核对：混料记录那批确实在这个 jar 里生效

服务器现役 `4b77ee56d`（含并行会话的 `39c093e05`：混料记录只收已提交 + 人名列印姓名）。
只读核对（ego，线上 8090 · **登录工厂 = 测试库**）：

| 判据 | 实测 |
|---|---|
| 草稿不进记录 | `wo_mixing_list`：`标记='N'` 1 张（2 行）、`标记='Y'` 1 张（6 行）；界面「单据选择」**只有 1 张** `PL2610210002` |
| 人名列 = 姓名 | 打开那张单的《成型配料记录》纸面：**配料人 = 系统管理员**、**确认人 = 系统管理员**（不是账号 `admin`） |
| 混料完成确认页 | 待确认 0（这张单已确认；确认人由扫码签名写），页面顶部说明「已提交、还没人确认的混料单」 |

取证：`ego/round-01-mix-records.png`（列表只有 1 张）、`ego/round-03-mix-sheet-open.png`（纸面人名列）、
`ego/round-02-mix-confirm.png`（确认页）；数据面 `ego/_q-mix-names.mjs`（按 `标记` 分组 + 账号→姓名对照）。

> `wo_mixing_list` 里**没有**「配料人」列 —— 纸面的配料人/确认人是读取时按 `asp_user1/asp_user2` 转
> `yj_user.real_name` 得来的（这正是 `39c093e05` 改的那一处），所以别拿 SQL 直接找那一列。

## 2. APK 1.0.36

| 项 | 值 |
|---|---|
| 产物 | `android/dist/yinjia-mes-1.0.36.apk`（3,336.4 KB） |
| SHA256 | `840460F9B97D79F367E1F437038024E6BF196757701097C5EC6BCAA3B0D69A7E` |
| 版本 | `versionName=1.0.36` / `versionCode=37`（上一版 1.0.35 = 36） |
| 签名 | `CN=Yinjia MES Debug`（`b455080b…9cbc`，与旧版同一把钥匙 ⇒ 覆盖升级） |
| 包内前端 | `assets/www` 229 文件，入口 **`assets/index-BCTjmE9I.js`** —— 与服务器 18:30 那版部署下发的入口 chunk **完全同一份** |

构建（注意 `build.ps1` 必须是 **UTF-8 带 BOM**，否则 Windows PowerShell 5.1 解析中文注释会报
`Unexpected token ')'`）：

```powershell
cd D:\YINJIA-main
powershell -ExecutionPolicy Bypass -File android\build.ps1
```

日志：`build-1.0.36.log`。
