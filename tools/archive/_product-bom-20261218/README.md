# 产品信息表规格与 BOM 的独立审批

在组织架构的「角色与面板权限」中展开研发管理，在产品信息表一行勾选「可见」和「规格与BOM审批」，保存权限。该角色刷新权限后即可在产品信息表右侧「本单操作」确认第 2、3 节。管理员沿用项目默认权限。

审批需要已保存的尺寸及 BOM 内容。整单审批、撤回和重提的节点保持独立。修改这两节并保存后需要重新确认，单改备注保留原确认。「审批情况」显示确认和失效记录。专项留痕使用 `yj_form_approval.panel_code = RD_PROD_INFO_BOM`，只在查询时与整单历史合并。

## 验证

- `round-17.mjs` 在本地 5173 运行实际产品信息表、组织架构和审批情况组件，单据、角色和接口响应均为内存样例。脚本屏蔽当前页对业务 API 的访问。复跑时通过 ego-browser 加载脚本，结束后统一关闭本次任务空间。
- `no-permission.png` 展示只具备整单审批权限时的待审批提示，`permission.png` 和 `permitted.png` 展示授权后状态。打印媒体下专项区域的 display 为 none，按钮布局框数量为 0。
- `confirm.png`、`approved.png` 和 `history.png` 分别展示核对提示、姓名时间和历史。确认请求仅包含单号、6 个尺寸格及 BOM 的 4 个可见列。
- `changed-en.png` 和 `changed-ja.png` 展示变更后需重审的英文和日文状态。
- `tools/verify/ProductBomApprovalRollbackTest.java` 与 `MoldInspectionRollbackTest.java` 一起编译。默认只验证离线逻辑，传 `--rollback-test-db` 才会在本机测试库事务内验证独立审批、整单撤回、重提、改动失效与重审。测试仅替换角色权限词来源，不变更真实角色配置。退出时回滚并检查临时单残留。
