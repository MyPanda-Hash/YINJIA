# _qc-sign-20261201 — 质量单据「分章节签名 / 编制人独立 / 部门意见可勾选」

2026-12-01 用户给 5 张纸面截图(红框批注),本目录是改动与实测证据的复跑材料。

## 用户口径 → 落地

| # | 截图 | 用户原话 | 落地 |
|---|---|---|---|
| ① | 不合格品处理单(制程) YJ-QR-59 | 「这个不合格处理单中的不合格报告去除掉」 | 纸面去掉「不合格报告单号」格;`yj_field` 字段行删除(QC_BHC/QC_BHCP),物理列与历史值保留 |
| ② | 不合格品处理单(自制物料) YJ-QR-64 | 「这些责任人都要可以单独填写」 | `qc_bhz` 加 5 个分章节责任人列,五处落款各绑各的 |
| ③ | 紧急放行通知单 YJ-QR-92 | 「这些内容都要可以勾选。编制要为当前帐号的姓名。责任人要能修改」 | 部门意见同意/不同意改真控件(`checksKey`→独立结论列);编制格改绑独立只读列「编制人」(建单预填当前账号姓名、提交刷成提交人);责任人 `editable=1` 且 save 不剥离 |
| ④ | 生产异常分析报告 YJ-QR-120 | 「签名需要修改」 | `qc_scy` 加 5 个签名列,五处「签名」各绑各的、可手填(底部「编制」仍自动落值) |
| ⑤ | 试产材料使用申请单 YJ-QR-118 | 「责任人要可以编写每个独立,编制为当前账号姓名」 | `qc_scp` 加 2 个分章节责任人列 + 独立「编制人」列(口径同③) |

## 改动文件

- `frontend/src/core/views/docSheetConfigs.js` — 五张纸面的行/落款/勾选键
- `frontend/src/core/views/DocSheet.vue` — 部门会签勾选改为可点(`sub.checksKey`)
- `backend/.../ButtonService.java` — `QC_DOC_PREPARER[QC_JJF/QC_SCP]="编制人"`、
  `RESP_OWNER_PREFILL`(责任人建单预填、可改)、`prefillRespOwner`
- `tools/migrate-qc-sign-per-section-20261201.sql` — 25 列 + 25 字段 + 译名 + 存量回填 + 下线一格
- 回归钉子:`frontend/src/core/views/qcSignPerSection20261201.test.js`(另同步改了 3 个老钉子)

## 复跑方式(ego-browser,5173 源码版)

```powershell
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_qc-sign-20261201/round-03.mjs')"
```

| 轮次 | 内容 |
|---|---|
| round-01 | QC_BHC 纸面:**无**「不合格报告单号」格(问题来源/责任人一行两格) |
| round-02/03 | QC_JJF:新增 → 编制=系统管理员、责任人可填、性能/品质部勾选 → 保存 |
| round-04 | QC_SCP:表头责任人 + 两处落款各填不同名字、三处部门勾选 → 保存 |
| round-05 | QC_SCY:五处签名各填不同名字 → 保存 |
| round-06 | QC_BHZ:五处责任人各填不同名字 → 保存 |
| round-07 | 四张单重开回显(编制/责任人/勾选全在);四张单均无「不合格报告单号」 |

DB 取证:`check-jjf.sql` / `check-scp.sql` / `check-bhz-scy.sql`(新建测试单的落库值)、
`verify1.sql` / `verify2.sql`(字段登记与回填)、`audit-probe.sql`(新标签都有 en 译名)。
测试单 `JJF/SCP/SCY/BHZ-2026-12-0001` 已由 `cleanup.sql` 删除(head/detail/status 全 0,见脚本输出)。
