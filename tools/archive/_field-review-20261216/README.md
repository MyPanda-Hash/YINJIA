# 现场问题验证记录

本机 2026-12-16。汇总见[逐项清单](../../../docs/development/12-15现场问题处理与验证-20261216.md)。数据验证仅在本机 YJ_TEST 执行，正式账套仅作定向迁移和核对。

## 浏览器

脚本保留执行时的目录、页签和端口。复跑时把脚本复制到新的临时目录，替换任务空间名和截图目录，使用 ego-browser 逐轮执行。原始动态引用需要从当轮快照重新取值。使用测试账套，禁止在正式账套试单。

- 01–07 核对服务和测试账套登录。5173 代理本机原 8090，本轮使用 5174 代理独立后端 18090。第 07 轮仅读取开发机本地配置的测试登录信息。
- 08–11、13–16 在采购订单打开「打印订单无金额」。日期为当天，选中同安路后回读地址。使用当前组件的送货单渲染函数和示例数据做 A4 预览，八列表头、五条注意事项、二维码 0、横向溢出 0。见 [地址选项](address.png) 和 [送货单](delivery.png)。未发送打印命令。
- 17–18 分别打开[外部来料](incomingSummary.png)和[自制汇总](selfSummary.png)。测试库两组统计值依次为 46 / 13 / 10 / 3 和 0 / 0 / 0 / 0。英语、日语显示后已还原语言。截图隐藏明细。
- 20 模拟原生桥和残留的电脑版偏好值 0，冷启动进入 `#/m`，页面检测到「自制料制程拍照」。[首屏](mobile.png)使用开发机窗口，拍照入口位于下方。仅在当前标签页模拟，退出时移除注入。
- 21 仅改变测试标签内的权限状态。依次验证「采购订单 → [暂无可用菜单](no-menu.png) → 采购订单 → 我的桌面」，每次均只有一个页签，活动路径与路由相同。之后重新加载，未写账号或角色。
- 22 在最终版检查六个桌面接口和两个汇总接口，均成功。18090 的入口为 `index-WOlzoaoc.js`。23 关闭本次任务空间。

## 服务和数据

在仓库根目录用 JDK 25，类路径包括后端编译输出及 Maven 运行时依赖。用 `javac -parameters -encoding UTF-8` 同时编译 `tools/verify/MoldInspectionRollbackTest.java`、下列四个同目录 Java 文件和 `DesktopPermissionTest.java`。把编译输出加至类路径。四个回滚测试使用包名 `com.yinjia.mes.service` 和参数 `--rollback-test-db`，需要本机测试库及 Node。下表链接为最后一次运行提取的 PASS 行。

| 程序 | 检查项 | 结果 |
| --- | --- | --- |
| [RdSpecOrderRollbackTest](RdSpecOrderRollbackTest.txt) | 22 | 规格书中间插行、保存、重开、下游引用、回滚 |
| [SpikeWaterRollbackTest](SpikeWaterRollbackTest.txt) | 11 | 模板新增、改名、桌面和手机解析、回滚 |
| [QcFieldReviewRollbackTest](QcFieldReviewRollbackTest.txt) | 21 | 分段签名及日期、工单行选择、检索、汇总、回滚 |
| [DeliveryHeaderRollbackTest](DeliveryHeaderRollbackTest.txt) | 14 | 单张、合单、互打、重打、日期和地址校验、回滚 |

`DesktopPermissionTest` 不连库，模拟无桌面查看权限，6 个入口均在读取前中止。`_check.sql` 是两库只读复核。原始清理记录 `_remove-preview.sql` 只适用于已清理的测试占位单 RO-2026-12-0001，不属于迁移链，不可作为通用清理脚本。

## 安卓包

安卓测试包沿用项目自签名，1.0.50，版本码 51。构建时将项目的 app、libs、工具和既有版本清单复制到本轮独立构建目录，仅在临时构建脚本调整版本并指向原证书。未改并行任务的 1.0.49 源文件和构建结果。签名证书、版本、zipalign 及 260 个资源校验通过。APK 的 SHA-256 为 `badaac639249253142c1695e14c878e475c3e5aacab378cbd30e37007722773a`。可用原始 APK 和 [资源清单](../../../android/releases/1.0.50.json)复验。

```powershell
node --input-type=module -e "import {verifyRelease} from './android/apk-release.mjs'; verifyRelease('1.0.50',()=>{})"
```
