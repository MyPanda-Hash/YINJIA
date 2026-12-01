# WinRM 认证被拒（2026-12-02）—— 部署阻塞取证

客户要求「合并推送到云端，并且更新服务器」。云端已推送（`origin/main = 7eaec215f`），
但更新服务器被 WinRM 认证挡住；本目录是当时的一次性探针与结论，台账条目见
`deploy/部署台账.md` **#86（未部署）**。

## 结论

服务器侧认证不放行（**不是**口令错 / 网络断 / 服务停）：5985 通、`POST /wsman` 未认证返回
`401 + WWW-Authenticate: Negotiate, Basic realm="WSMAN"`，但带上 `administrator` 口令后
NTLM 与 Basic 都 `InvalidCredentialsError`，四种账号写法（`administrator` /
`ecs-38508784\administrator` / `36.140.66.163\administrator` / `.\administrator`）全部 401。
同一个口令在 RDP(3389) 侧一直可用；3389 / 8090 / 1433 全通，远端 SQL 用 `yinjia` 账号
能正常连（`SQL-OK HSDZ_MES`）。与 #85 之前那次 401 同款症状（当时也是服务器侧放通后自行恢复）。

## 复跑探针（只读，不改服务器）

```powershell
cd deploy\winrm                     # 需要 config.json(含服务器口令，已 gitignore)
py -3 -X utf8 ..\..\tools\archive\_winrm-auth-probe-20261202\_probe_auth.py
```

脚本只调 `winrm.Session(...).run_ps('hostname')`，成功一次就 `exit 0`；全失败打印 `ALL-REJECTED`。

## WinRM 恢复后怎么部署

```bash
cd deploy/winrm
py -3 deploy_src.py --ref 7eaec215f --app-only     # 纯前端 ⇒ --app-only 不备份库
```

验收：部署输出里的 `assets/index-*.js` 必须变化；服务器上「采购订单 → 生单 ▾ → 合单生单」
表头应为「金蝶未入库」，`YJ-20261014-03` 行6 `YJ-GL-008` = **4000**（橙色）。
注意 1433 对开发机是通的，但 `deploy_src.py` 仍不跑 SQL；本次改动无迁移。

## 如果 WinRM 长期不可用

1. RDP 登服务器 → 把本地 `deploy\app.jar`（`tools\scripts\apply-frontend-only.ps1 -Package` 产出，
   会停本机 8090）粘到 `C:\yinjia\update\` 覆盖 → 双击 `C:\yinjia\update.bat`；
2. 或者服务器本机跑 `tools\scripts\deploy-on-server.ps1`（WinRM 不可用时的备用路径）。
