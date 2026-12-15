# 银嘉 MES 的 H5 入口预备安装

目标为移动云 Windows 主机 `ECS-38508784`。安装包仅启动本机预览，安装后外部浏览器仍不能通过新域名访问 HTTPS。

| 项目 | 预备配置 |
|---|---|
| 主机名 | `h5.yinjia.soooner.cn` |
| 服务 | `YinjiaMesH5`，使用 LocalService，验收通过后才设为自动启动 |
| 监听 | 只绑定 `127.0.0.1:18443`，不启动管理端、HTTP 跳转或 HTTP/3 |
| 上游 | `127.0.0.1:8090`，保留路径、查询参数和认证头 |
| 证书 | Caddy 内部签发。私钥仅在目标机生成，独立存放，测试程序单次指定信任根，不导入系统证书库 |
| 程序目录 | `C:\Program Files\YinjiaMesH5`，服务 SID 对程序和配置只有读取、执行权限，对 state 可写 |

安装过程不改公网端口、安全组、Windows 防火墙、DNS、SSTP、MES 任务、jar 和两账套数据。无需上传数据库备份或配置密码。安装前后均通过 Windows 集成身份只读核对双库计数。

## 在服务器上执行

从受信渠道取得安装包，核对 SHA256，解压到独立目录。使用管理员 Windows PowerShell 5.1 和已经可用的 Node.js、curl.exe、sqlcmd。依次执行下列命令。

1. 在解压目录运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1 CHECK`。会检查目标机、程序及配置、首页入口、两库迁移和面板计数、现有监听。未安装时应返回 `RESULT: CHECK-OK`。若已装好则核验后返回 `RESULT: VERIFIED`。
2. 将输出和包摘要按项目规范记入部署台账，类型填「仅 H5 回环预备服务」。迁移 0 条，不换 jar，无 SQL 榜单，不覆盖原服务。
3. 运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1 GO`。检查启动后的监听地址、TLS 域名与签发链、MES 首页及入口脚本、工厂列表 YJ 和匿名访问受保护路径的 403，再比对原服务与数据库计数。成功应同时看到 `HTTPS-OK` 和 `RESULT: ALL-OK`。
4. 在独立会话运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1 VERIFY`，确认 `RESULT: VERIFIED`。记录实际指纹和结果。命令仅验证服务器本机链路。

## 失败与回退

- 目标主机、二进制摘要、回环配置、服务身份或监听不符时停止。不要停用 SSTP 或 MES，不要覆盖同名服务或目录。
- 用 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1 DISABLE` 停止并禁用本服务，保留配置与密钥供复核。无需回退 jar 或还原数据库。
- 安装中断时，未完成复制的文件仅在唯一的 `YinjiaMesH5.new-*` 目录内，不会被服务使用。正式目录已经就位时，先查明原因，并从相同的原始离线包运行 `Install.ps1 RESUME`。该操作核对文件和服务路径后恢复预备配置。服务仍在运行时使用 VERIFY，不重复安装。

## 以后启用公网

`Caddyfile.public` 仅作为独立模板放在程序目录中。所有安装、恢复命令都只使用 `Caddyfile`。开放公网前须单独确认移动云接入状态、DNS 解析与公网连通性，并协调现有 SSTP 的 443 绑定。切换需单独安排。公网模板使用独立存储，由 Caddy 管理公开证书和 HTTP 跳转。不要把预览根证书分发给终端。

如果在公网入站不可用时需要提前申领公开证书，可以通过受权的 DNS 管理渠道执行 [DNS-01 校验](https://caddyserver.com/docs/automatic-https#dns-challenge)。本包没有 DNS 凭据和 DNS 插件，也不会发起公开签发。

## 构建与测试

使用 [Caddy v2.11.9 官方 Windows amd64 压缩包](https://github.com/caddyserver/caddy/releases/tag/v2.11.9)。在仓库根目录执行下列命令。构建脚本校验原始压缩包及程序摘要，只打包列明的文件，输出到 deploy 目录。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy/h5/Package.ps1 -CaddyZip _scratch/mes-caddy-2.11.9/caddy.zip
python -I deploy/h5/test_preview.py _scratch/h5-gateway/caddy/caddy.exe --dist _scratch/h5-gateway/dist
python -I deploy/h5/test_preview.py _scratch/h5-gateway/caddy/caddy.exe --live
```

测试命令需要已解压的 Caddy 和 Node.js。将路径替换成实际解压目录和 Vite 构建目录。`--dist` 使用本地网页与模拟接口。`--live` 临时使用现有 MES 的公网 HTTP 上游，仅读取首页、入口脚本、工厂列表和受保护路径的匿名状态，不传登录凭据。测试完成后结束本次 Caddy 进程并清理测试证书。安装包内的上游始终为服务器自身的 8090。
