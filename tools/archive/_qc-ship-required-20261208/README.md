# 出货检验（功能/表观）红框四项必填 — 取证

日期：2026-12-08（用户口径 2026-12-07）
文档：`docs/development/出货检验-红框四项必填-20261208.md`
迁移：`tools/migrate-qc-ship-required-20261208.sql`

## 怎么复跑

1. 起点：`http://localhost:5173`（vite，源码即时生效），登录工厂选 **YINJIA-MES·测试库**（HSDZ_MES_TEST）。
2. ego 浏览器脚本（每轮一个新文件，勿改旧文件重放）：

```powershell
ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/qc-ship-required-20261208/round-04.mjs')"
```

| 轮次 | 做了什么 |
|---|---|
| round-01 | 打开 出货检验（功能），选中草稿 `ZC-2026-12-0009` |
| round-02 | 核对 DOM：四颗红星 / 五个表头 |
| round-03 | 定位侧栏「保存」按钮 |
| round-04 | 空四项点保存 → 弹窗「还有 4 项必填未填写」+ 截图 `save-blocked.png` |
| round-05 | 核对明细/表尾格子结构 |
| round-06 | 补齐 检验结论/处理意见/两行本批结果判断 → `filled.png` |
| round-07 | 再点保存 → `「保存」成功`，`saved.png` |
| round-08 | 出货检验（表观）`ZJ-2026-11-0011`（已保存单，无保存按钮；只验证红星） |
| round-09 | 出货检验（表观）草稿 `ZJ-2026-11-0007`（有保存按钮、四个红星） |
| round-10 | 空两项点保存 → 弹窗「还有 2 项必填未填写」→ `asm-0007-blocked.png` |

## 数据取证（测试账套）

- `q-qc-ship-required*.sql`：改动前后 `yj_field` 四项的 required / place / hidden / alias。
- `q-qc-proc-doc*.sql`：`ZC-2026-12-0009` 保存前后的表头/明细值（保存后 总结论=合格、处理方式=合格、两行结果判断=合格）。
- `q-qc-proc-restore-test.sql`：测试后把该单恢复成测试前状态（四项清空、`yj_doc_status.saved='N'`）。
- `q-qc-asm-drafts.sql`：表观单的 `yj_doc_status` 状态（用于挑可编辑草稿）。

## 结论

- 两个面板、四个红框位置：空值点「保存」均被拦下并逐条列出；补齐后保存成功。
- 红星由 `yj_field.required` 驱动，字段管理里关掉必填会同时去掉红星与拦截。
