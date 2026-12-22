package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** 本机测试账套只读集成检查。保留工单、工序和单位换算，用内存配方隔离缺料号或缺单位的旧数据。 */
public class FormingReadCheck {
    private static void equal(Object value, double expected) {
        if (!(value instanceof Number n) || n.doubleValue() != expected)
            throw new AssertionError(value + " != " + expected);
    }

    public static void main(String[] args) {
        var jdbc = new JdbcTemplate(new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;loginTimeout=5",
                "yinjia", Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS"))));
        var mix = new MixBomService(jdbc) {
            @Override public Doc of(String product) {
                return new Doc("VERIFY", product, "", "烧结工艺清单", "", "V1", List.of(
                        Map.of("物料编号","VERIFY-MIX-FORMING","标准用量",0.2,"允许误差百分比",3,"单位","kg")));
            }
        };
        var check = new MixScanService(jdbc, mix);
        var sheet = new WoBomSheetService(jdbc, new WorkOrderBomService(jdbc), mix);
        var engine = new ProcessTaskService(jdbc, new ScheduleBoardService(jdbc));
        record Example(String no, int pieces, int rods) {}
        for (var e : List.of(new Example("GD-2026-11-0037",10000,5000),
                new Example("GD-2026-12-0005",919,460), new Example("GD-2026-11-0025",500,167))) {
            var line = jdbc.queryForMap("SELECT p.id, p.pl_sl, p.工艺路线, " + FormingPlan.routeQtySql()
                    + " AS roots FROM dbo.plang p JOIN dbo.bs_route r ON p.工艺路线=r.工艺路线编码"
                    + " WHERE p.pl_no=? AND p.pl_xc=1 AND r.工序名称=N'成型' AND ISNULL(r.asp_cancel,'N')<>'Y'", e.no);
            long id = ((Number)line.get("id")).longValue();
            equal(line.get("pl_sl"), e.pieces);
            equal(line.get("roots"), e.rods);
            var detail = engine.stepsSummary(line.get("工艺路线").toString(), e.pieces, Map.of(), Map.of(), Map.of());
            var mold = ((List<?>)detail.get("工序步骤")).stream().map(r -> (Map<?,?>)r)
                    .filter(r -> "成型".equals(r.get("工序"))).findFirst().orElseThrow();
            equal(mold.get("计划量"), e.rods);
            var scan = check.taskOf(e.no, 1, 0);
            equal(scan.get("排产数量"), e.pieces);
            equal(scan.get("整单应投合计"), e.rods / 5d);
            var preview = sheet.preview(e.no,1,id,"混料","");
            equal(preview.get("需求基数"),e.rods);
            var first = (Map<?,?>)((List<?>)preview.get("明细")).getFirst();
            equal(Double.valueOf(first.get("应配量").toString()), e.rods / 5d);
            System.out.printf("[PASS] %s #1 %d 件 -> %d 根 -> %.1f kg%n",e.no,e.pieces,e.rods,e.rods/5d);
        }
        for (double rate : new double[]{0.3333,0.3334,0.4999,0.5,0.5001,0.4,0.25,1,2}) {
            var result = jdbc.queryForObject("SELECT " + FormingPlan.routeQtySql()
                    + " FROM (VALUES (CAST(30000 AS decimal(18,4)))) p(pl_sl)"
                    + " CROSS JOIN (VALUES(N'成型',CAST(? AS decimal(18,4)))) r(工序名称,换算率)", Double.class,rate);
            equal(result,FormingPlan.qty("成型",30000,rate));
        }
        System.out.println("[PASS] 成型计划 SQL 和 Java 逐项一致");
    }
}
