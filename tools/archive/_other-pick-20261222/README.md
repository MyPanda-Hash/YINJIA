# 其他领料申请、发料和工单物料表二维码验证

本轮由 ego-browser 在本机 5173 加载真实的 `MobilePickCreate`、`MobilePickList` 与 `sheetHtml`。浏览器页内的登录信息和单据由内存模拟，Axios 适配器模拟接口回执，CDP 阻断 `/api/`，各次截图前均断言实际业务请求数和页面错误数为零。模拟相机将商品规则生成的 `0@YJ-KG-C12` 通过手机壳双回调交给页面。该验证覆盖界面交互，不涉及真实领料、真实手机镜头或现场出纸。

| 步骤 | 结果 | 截图 |
| --- | --- | --- |
| 申请 | 非管理员 A01 使用默认部门，扫码添加物料并输入 10。手动输入同编码保留原数量，移除后再次扫描提交 | [申请](applicant.png) |
| 追加 | 单笔追加 2，待发从 10 变成 12 | [确认数量](increase.png) |
| 仓库发料 | W02 打开申请，扫物料，选仓发 4，原申请显示出库单号 OO-TEST-001 | [选仓](warehouse.png) · [结果](issued.png) · [英语](issued-en.png) · [日语](issued-ja.png) |
| 重新编辑 | WH02 的 PC0001 批次从 3 改为 4，换扫 PC0000 后仍保留原分配，点「改用扫码批号」才改成 WH01 的 PC0000 | [保留原分配](keep-batch.png) · [确认换批](switch-batch.png) |
| 撤回 | A01 查看本人记录并撤回未发 8。已发 4 保留，待发归零，撤回按钮隐藏 | [确认](withdraw.png) · [英语](withdraw-en.png) · [日语](withdraw-ja.png) · [结果](done.png) |
| 工单物料表 | 组装、混料各两行，二维码显示为 64 × 64 像素，单元格内容均在边界内 | [预览](preview.png) |

手机宽度为 375 和 360 像素，断言文档宽度等于视口宽度。用 ZXing 的 QRCodeMultiReader 解码原始预览截图，读到 `0@YJ-KG-C12` 和 `0@YJ-SS-002` 各两个。

## Windows 复测

从项目根目录运行。先启动本地 Vite，确保 5173 可访问，且同名浏览器任务空间没有其他使用者。

```powershell
ego-browser skill
$src = 'tools/archive/_other-pick-20261222'
$out = Join-Path (Get-Location) ('_scratch/ego-other-pick-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path "$src/*.mjs" -Destination $out
$fixture = 'frontend/other-pick-review.html'
if (Test-Path -LiteralPath $fixture) { throw '同名页面已存在' }
Copy-Item -LiteralPath "$src/other-pick-review.html" -Destination $fixture
try {
  foreach ($n in 11,12,13,14,15) {
    $url = ([Uri](Join-Path $out "round-$n.mjs")).AbsoluteUri
    ego-browser nodejs -e "await import('$url')"
    if ($LASTEXITCODE) { throw "请检查第 $n 轮的页面和日志" }
  }
} finally {
  Remove-Item -LiteralPath $fixture
}
# 使用已配置的 JDK 25 与本地 Maven 仓库中 ZXing Core 依赖
& "$env:JAVA_HOME/bin/java.exe" -cp '.m2-repo/com/google/zxing/core/3.4.0/core-3.4.0.jar' "$src/ReadPreview.java" "$out/preview.png"
```

## 数据与打印验证

「生产领料申请」和「仓库发料」各增加「其他领料申请」页签，分别沿用原申请、发料权限。保留原「其他领料」入口。新申请无工单关联，部门默认取登录人所属部门，可手选。申请人只能修改自己的明细，追加填写增量，撤回一次撤掉选中明细的全部待发量。

仓库每次提交生成一张待审的其他出库单。有效出库单含待审草稿，已发数量按关联出库明细合计，待发数量等于累计申请减去已撤回和已发。作废或删除关联单会释放对应待发量。审核、扣库和转 ERP 仍走现有其他出库流程。

- 迁移仅执行 `migrate-other-pick-20261222.sql`。本地正式、测试账套分别重跑该脚本验证幂等，三张新表的表注释及 35 列注释齐全。两个账套的 `DbNormAudit` 在改动前后分别仍有 3 项和 5 项失败。前端架构检查原有 22 处跨层引用，均在本次未修改的 `frontend/src/core`。
- `tools/verify/OtherPickRollbackTest.java` 与 `WoPickRollbackTest.java` 一起编译，在本机测试账套的回滚事务中通过 58 项检查。覆盖申请、追加、分批出库、防重复提交、过期版本、越权、作废后恢复待发量和撤回。回滚后三张申请相关表均为 0 行，其他出库单头 83 行、明细 117 行，与测试前相同。
- `tools/verify/WoBomAgentQrTest.ps1` 在内存中模拟打印。工单物料表每行的二维码只包含 `0@物料编码`。现场使用打印站时应同步更新打印代理至本次的 1.2.8 包，手机普通安卓壳对应 1.0.57。
