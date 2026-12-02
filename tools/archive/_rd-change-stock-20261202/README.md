# _rd-change-stock-20261202 —— task-3 取证脚本

产品变更申请单(RD_CHANGE)2026-12-02 两条需求(用户第 5、6 条)的探针与验证 SQL。
只读/自检用,不写业务数据;执行器 = `tools/SqlRunner.java`(本机 sqlcmd 缺 ODBC 客户端,
`recordSheetConfigs.livedb.test.js` 因此在本机永远 FAIL —— 与本次改动无关)。

执行方式(在 tools/ 目录):
```
& 'C:\Users\vigna\.jdks\ms-25.0.4\bin\java.exe' -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar `
  SqlRunner.java "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" `
  yinjia <pass> archive\_rd-change-stock-20261202\verify-1.sql
```

| 文件 | 用途 |
|---|---|
| probe-1.sql | rd_change_head 相关列 + RD_CHANGE 全部 yj_field(改动前基线) |
| probe-2.sql | bit 列的 data_type 约定(`是否`)+ yj_change_dept 映射 + 启用账号 |
| probe-3.sql | 同上二次确认(data_type=是否 的字段样本) |
| probe-4.sql | yj_change_dept / yj_user 列结构(接口 SQL 依据) |
| probe-5.sql | `/px/rdChange/userDepts` 的两条 SQL 逐条试跑(纸面部门顺序 + 账号→部门) |
| verify-1.sql | 迁移后逐项核对(3 列/字段/相关变更下线/译名/注释/老字段在册) |
| verify-2.sql | 幂等复跑后无重复行(field 各 1 行、译名各 1 条) |

迁移脚本:`tools/migrate-rd-change-stock-disposal-20261202.sql`(自带 ⑦ 自检,结果集输出 PASS)。
