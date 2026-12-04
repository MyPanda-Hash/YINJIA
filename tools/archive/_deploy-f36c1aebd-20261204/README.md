# 取证:部署 `f36c1aebd`（2026-12-04 17:26）+ APK 1.0.35

## 卡在哪、怎么绕过的(WinRM 认证)

`deploy_src.py` 默认 `transport=ntlm`，这台服务器 **NTLM 协商被拒**：

```text
[连接失败] http://36.140.66.163:5985/wsman
  InvalidCredentialsError: the specified credentials were rejected by the server
```

看上去像"密码错 / 账号被爆破锁定"，实际是**认证方式**问题。`_probe_winrm.py` 同一套凭据对两种 transport 各连一次：

```text
=== transport=basic ===  rc=0  out=ecs-38508784
=== transport=ntlm  ===  InvalidCredentialsError: the specified credentials were rejected by the server
```

⇒ 正确跑法（`winrm_client.Server` 读这个环境变量）：

```powershell
$env:YJ_WINRM_TRANSPORT='basic'
py -3 deploy/winrm/deploy_src.py --check --ref f36c1aebd     # 先只看
py -3 deploy/winrm/deploy_src.py --ref f36c1aebd             # 再真部
```

复跑探针：`py -3 tools/archive/_deploy-f36c1aebd-20261204/_probe_winrm.py`（在仓库根跑，读 `deploy/winrm/config.json`）。

## 本次产物

| 文件 | 说明 |
|---|---|
| `deploy-f36c1aebd.log` | `deploy_src.py --ref f36c1aebd` 全程输出(8 步 + 三条指纹) |
| `build-1.0.35.log` | `powershell -ExecutionPolicy Bypass -File android/build.ps1` 输出 |
| `ego/round-09.mjs` / `round-09-prod-mix.png` | 线上 8090 · 正式库:「扫码混料」卡片只剩「查询单据」，已完成行内两颗按钮 |
| `ego/round-10.mjs` / `round-10-prod-qcflow.png` | 线上 8090 · 正式库:「来料品质流程监控」23 行，数量徽标 + `title` 正常；顺带确认服务器下发入口 chunk = `assets/index-C5EHd_F3.js`(200) |

## 顺带修掉的一个坑(build.ps1 编码)

改版本号时 `android/build.ps1` 被写成 **UTF-8 无 BOM**，Windows PowerShell 5.1 按 ANSI 读中文 ⇒ 解析报
`Unexpected token ')'`（`[version]$_.Name` 那一行）。同目录其它 `.ps1` 都是 **UTF-8 带 BOM**，改回 BOM 后
`build.ps1` 一次过（`WARNING: restricted method` 是 JDK 25 + apksigner 的噪声，不影响签名）。
