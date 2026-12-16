package com.yinjia.mes.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** 本机双账套只读验证。用 VALUES 派生表检验插行、软删和旧单回退，不在业务表造数。 */
public class RdSheetCheck {
    public static void main(String[] args) {
        for (String db : List.of("HSDZ_MES", "HSDZ_MES_TEST")) {
            var source = new DriverManagerDataSource(
                    "jdbc:sqlserver://localhost:1433;databaseName=" + db + ";encrypt=false;loginTimeout=5",
                    "yinjia", System.getenv("YINJIA_SQL_PASS"));
            var jdbc = new JdbcTemplate(source);
            check(jdbc.queryForObject("""
                    SELECT COUNT(*) FROM dbo.yj_field
                     WHERE panel_code='RD_PROD_INFO' AND label=N'主要性能描述' AND col_name=N'特殊性能描述'
                       AND place='header' AND data_type=N'多行文本' AND dict_sql IS NULL
                       AND COL_LENGTH('rd_spec_doc_head',N'产品主要性能')>=2000
                       AND COL_LENGTH('rd_spec_doc_detail',N'表区行序')=4
                    """, Integer.class) == 1, "元数据或长度不符");
            String code = jdbc.queryForObject("""
                    SELECT TOP 1 b.产品编码 FROM dbo.bs_asm_bom b
                    WHERE b.工序=N'组装' AND b.状态=N'启用' AND ISNULL(b.asp_cancel,'N')<>'Y'
                      AND ISNULL(b.子件编码,N'')<>N'' AND ISNULL(b.产品编码,N'')<>N''
                      AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM'
                                      AND s.doc_no=b.单据编号 AND s.canceled='Y')
                    ORDER BY CASE WHEN b.默认BOM=N'是' THEN 0 ELSE 1 END, b.id
                    """, String.class);
            var sourceBom = new RdAssemblyService(jdbc);
            var items = (List<?>) sourceBom.byProduct(code).get("明细");
            check(!items.isEmpty() && ((Map<?,?>) items.getFirst()).containsKey("标准用量"), "组装物料不完整");
            check(((List<?>)sourceBom.byProduct("___RD_NO_MATCH___").get("明细")).isEmpty(), "编号匹配不准确");

            SpecDetailOrder order = new SpecDetailOrder();
            int a = pos(order, "检验要求");
            check(pos(order, "修订记录") == 1, "修订记录未单独计数");
            int b = pos(order, "检验要求");
            int c = pos(order, "检验要求");
            check(pos(order, "物料清单") == 1, "物料清单未单独计数");
            int d = pos(order, "检验要求");
            check(List.of(a,b,c,d).equals(List.of(1,2,3,4)), "表区行序错误");
            String rows = """
                    SELECT id FROM (VALUES
                       (7,N'检验要求',?,'N'), (8,N'检验要求',?,'N'), (9,N'检验要求',1,'Y'),
                       (10,N'检验要求',?,'N'), (11,N'检验要求',?,'N'), (12,N'物料清单',1,'N')
                    ) t(id,表区,表区行序,asp_cancel) WHERE 表区=N'检验要求'
                    """;
            var sequence = List.of(7,10,11,8);
            check(jdbc.queryForList(rows + SpecDetailOrder.ACTIVE_AREA_ORDER, Integer.class, a,d,b,c)
                    .equals(sequence), "下游顺序或软删不符");
            check(jdbc.queryForList(rows + " AND t.asp_cancel<>'Y' ORDER BY "
                    + SpecDetailOrder.orderBy("RD_SPEC_DOC", "t."), Integer.class, a,d,b,c)
                    .equals(sequence), "重开顺序错误");
            check(jdbc.queryForList(rows + SpecDetailOrder.ACTIVE_AREA_ORDER, Integer.class, null,null,null,null)
                    .equals(List.of(7,8,10,11)), "旧单没有按 id 回退");
            check(SpecDetailOrder.orderBy("RD_PROD_INFO", "t.").equals("t.id"), "非规格书顺序改变");
            System.out.println(db + " PASS metadata, BOM rows=" + items.size()
                    + ", order=7/10/11/8, legacy=7/8/10/11, soft-deleted excluded");
        }
    }

    static int pos(SpecDetailOrder order, String area) {
        Map<String,Object> row = new LinkedHashMap<>();
        row.put("表区",area);
        row.put("序号","用户手填");
        order.assign(row);
        check("用户手填".equals(row.get("序号")), "序号被改写");
        return (int) row.get("表区行序");
    }
    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }
}
