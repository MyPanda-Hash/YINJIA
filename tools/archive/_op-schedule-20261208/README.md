# 工序「参与排产」标识（投料不排产）验证取证 — 2026-12-08

对应文档：`docs/development/工序不排产-初始排产线-20261208.md`

## 内容

| 文件 | 用途 |
|---|---|
| `verify.sql` | 迁移后复核：OP 面板字段/译名 + 各工序参与排产值 |
| `fixture.sql` | 测试库夹具：投料1/投料2 产线、OP-TL 投料工序（参与排产=0）、GY-TL-TEST 路线（投料→成型→切炭→组装） |
| `fixture-2208.sql` / `cleanup-2203.sql` / `cleanup-2208.sql` | 临时改/恢复工单路线与排产状态（GD-2026-11-0022 / GD-2026-11-0026） |
| `route-probe.sql` / `plang-probe.sql` / `base-probe.sql` / `cols.sql` / `scjl-probe.sql` / `plang-cols.sql` | 只读探针 |
| `seed-report.sql` | 插一张投料已审报工（50），验证按量流转 |
| `after-preplan.sql` / `after-advance.sql` | preplan / 看板推进后的 DB 复核 |
| `round-01~05.mjs` + `round-04.png` | ego 截图脚本与「工序路线排线」弹窗截图（投料不在表格 + 顶部初始排产线） |

## 复跑（测试账套 YJ_TEST）

```powershell
# 1) 迁移（两账套都跑）
cd tools; java -cp lib\mssql-jdbc.jar SqlRunner.java `
  "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia "Yinjia@2026" `
  migrate-op-schedule-flag-20261208.sql
# 2) 夹具
java -cp lib\mssql-jdbc.jar SqlRunner.java ...tools\archive\_op-schedule-20261208\fixture.sql
# 3) 8090(新 jar) 登录工厂 YJ_TEST → 快速排产 → GD-2026-11-0026 → 排产
#    期望：表格只有成型/切炭/组装；顶部「初始排产线」投料 + 投料1/投料2
```

## 结论

- 排产弹窗不出现投料；初始排产线只用于投料报工；
- 首道线/排产产线 = 成型线（`plang.scx`）；
- 投料台账仍保留（计划线=投料1、状态=已落实、无计划日期）；
- 看板当前工序=成型、投料线无工单；投料报工后成型可加工量按量流入；
- 临时工单已恢复原路线并清空排产（测试库保留投料夹具作演示）。
