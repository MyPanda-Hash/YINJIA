# 手机其他领料申请与直接扫码出库

## 使用方式

- 生产人员从「手机扫码」进入独立的「其他领料申请」，扫工单物料表上的商品码 `0@物料编码` 或直接输入物料编码。多种物料填好需求量后统一提交，不录工单、仓库和批号。领料部门默认取登录人所在部门。申请人可追加，撤回只影响选中明细的未发部分。
- 仓管员打开原「其他领料」直接扫码即可出库。处理申请时点「选择申请」，从底部列表选择一张待发申请。所有具备其他领料查询、新增权限的仓管员共享该列表。原直接扫码清单需先提交或清空，申请人和部门从申请单带入。
- 按申请发料时只接受该单待发物料。仓管员扫码核对物料，填写实际数量，选定仓库与批号并加入清单。重扫已添加的物料会打开原分配，点修改可以调整数量。部分发料后保留该申请，发完或点「退出申请」回到直接扫码。离开未提交的清单需要确认。每次提交生成一张待审其他出库单，并复用原历史记录和打印流程。
- 申请不占用库存。待审出库单已计入已发，按已有出库审核流程记账。作废或删除后重新计算待发量。并发操作按单据版本校验，不增加接单、审批或工单扫码步骤。

## 本地验证

两账套均通过单条 `DbSync.java run migrate-other-pick-page-20261223.sql` 初始化。新增页面 `MOBILE_OTHER_PICK_CREATE` 按原生产申请的查看、查询和新增权限逐项初始化，不复制工单打印或审批权。原「其他领料」沿用 `MOBILE_OTHER_PICK` 权限。两边各有 20 个角色，授权差异 0，英日译名各 1 条。正式账套使用代码菜单，测试账套保留原有菜单快照并补充新入口。已登录账号需要重新登录加载新权限。

- `OtherPickPageCheck.java` 仅通过应用工厂路由核对首次迁移后的权限、菜单和译名，不启动 Web 或定时任务。后续如独立调整角色授权，与原生产申请有差异属于预期。`_verify.sql` 为对应的只读明细查询。
- `tools/verify/WoPickDemandTest.java` 在普通和严格库存模式下各通过 65 项检查。`tools/verify/OtherPickRollbackTest.java` 在本机测试账套的强制回滚事务中通过 59 项检查。测试前后申请头、申请行、发料关联均为 0，其他出库单 83 张、明细 117 行。
- 浏览器使用实际 Vue 组件和模拟的登录人、相机、接口、库存及打印回执。禁止发往业务 API 的真实请求。手机宽度 375 和 360 像素下核对控件值及滚动宽度，未连接实物扫码器或打印设备。
- 独立申请两种物料，第一种申请 10、追加 2、发 4、撤回余下 8，第二种仍待发 5。按申请和直接出库各生成一个模拟单号，各触发一次打印。单外物料、超待发、直接清单混入、退出时取消、重新编辑、英文与日语均有覆盖。

[申请](now-01-request.png) · [原领料页](now-02-direct.png) · [选择申请](now-03-choose.png) · [选择后](now-04-selected.png) · [实物扫码](now-05-scanned.png) · [部分发料](now-07-issued.png) · [直接出库](now-08-direct-issued.png) · [撤回](now-11-withdraw.png)

## 复跑界面验证

在项目根目录执行，使用已启动的 5173 本地前端。第 08 轮通过后执行第 09 轮关闭本次浏览器空间。

```powershell
ego-browser skill
$src = 'tools/archive/_other-pick-page-20261223'
$out = Join-Path (Get-Location) ('_scratch/ego-other-pick-page-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path "$src/*.mjs" -Destination $out
$fixture = 'frontend/other-pick-page.html'
if (Test-Path -LiteralPath $fixture) { throw '存在同名验证页' }
Copy-Item -LiteralPath "$src/other-pick-page.html" -Destination $fixture
try {
  foreach ($n in '08','09') {
    $url = ([Uri](Join-Path $out "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$url')"
    if ($LASTEXITCODE) { throw "请检查第 $n 轮的页面和日志" }
  }
} finally {
  if ((Get-FileHash $fixture).Hash -eq (Get-FileHash "$src/other-pick-page.html").Hash) {
    Remove-Item -LiteralPath $fixture
  }
}
```
