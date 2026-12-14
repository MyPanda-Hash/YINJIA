# 仓库发料允许超出本单请领量

仓库可在未完成申请上一次或分次超发，保留原始申请数量。发齐后仍自动完成。其他已开申请不因前一批超发而被锁住。新申请和手工结单后重开仍校验工单额度，退料仍受实际出库来源和可退量限制。

## 验证记录

- 本机测试账套运行 `tools/verify/WoPickRollbackTest.java`，44 项检查通过。请领 45，分次发 30 和 20，按 50 审核。退料 5 后净已领 45。另测首轮超发 5 后删除草稿，待发量恢复，超额清零。事务回滚后 15 项行数与执行前一致。
- 界面使用真实 Vue 组件和内存模拟接口。仓库在待发 15 时填写 20，可写入和提交，明细显示请领 45、已发 50、超发 5。核对中英日三种提示。截图见 input.png 和 issued.png。

## 复跑界面

从项目根目录运行 `node tools/archive/_pick-overissue-20261214/prepare.mjs`。确保 Vite 在 5173 运行，创建截图目录 `_scratch/ego-overissue-20261214-01`。按编号用 ego-browser nodejs 导入每个 round 脚本。最后移除本轮生成的 `frontend/overissue-check-1214.html`。
