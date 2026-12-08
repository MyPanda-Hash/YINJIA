# 工序「默认车间」可维护性取证(2026-12-08)

对应文档:`docs/development/工序默认车间-排产判据-20261208.md`

## 探针

| 文件 | 用途 | 目标库 |
|---|---|---|
| `q1.sql` | 产线档案 / 工序档案 / 工艺路线 / OP·ROUTE 车间字段 一览 | HSDZ_MES、HSDZ_MES_TEST、36.140.66.163(生产) |
| `q2.sql` | 服务器侧:OP.默认车间 dict、投料工序、投料产线、已排投料工单、投料台账 | 36.140.66.163 |
| `q3.sql` | 迁移后复核:OP.默认车间 dict_sql + 各工序默认车间 | HSDZ_MES |
| `q4.sql` | 找测试库用 `GY-2026-11-0002`(含首道投料)的工单行 | HSDZ_MES_TEST |
| `fixture-test.sql` | 测试库夹具:投料1/投料2 产线(车间=投料)+ OP-TL 投料工序(默认车间=投料) | HSDZ_MES_TEST |
| `cleanup-test.sql` | 删夹具(按 `asp_user1='probe-op-shop-20261208'` 窄条件) | HSDZ_MES_TEST |

## 复跑

```powershell
# 在 tools/ 下
$env:JAVA_HOME="$env:USERPROFILE\.jdks\ms-25.0.4"
& "$env:JAVA_HOME\bin\java.exe" -Dstdout.encoding=UTF-8 -cp lib\mssql-jdbc.jar SqlRunner.java `
  "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false" yinjia "Yinjia@2026" `
  ..\_scratch\probe-op-shop-20261208\fixture-test.sql
```

本机 8090(新 jar)+ 登录工厂 `YJ_TEST`,再调:

```powershell
POST /api/px/scheduleBoard/routeSteps   {"加工单号":"GD-2026-12-0017","行id":5232}
# 期望:投料 · 生产车间=投料 · 限定车间=true
GET  /api/px/getPanelConfig?panelCode=OP
# 期望:「默认车间」options 含 投料/成型/切炭/组装 + 历史值
```

## 清理证据

夹具已用 `cleanup-test.sql` 删除,复核:

```
SELECT COUNT(*) FROM bs_prod_line WHERE 生产线 IN (N'投料1',N'投料2');  -- 0
SELECT COUNT(*) FROM bs_op WHERE 工序编码=N'OP-TL';                      -- 0
```

测试库 `GY-2026-11-0002` 的投料路线行未改动(本来就存在,车间为空)。
