package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.List;
import java.util.Map;

/**
 * 混料物料清单取数探针(只读;验证 2026-12-08「超额数量」+「单支含量g 新口径」)。
 *
 * <p>直接 new {@link MixBomService} + DriverManagerDataSource,不启 Spring:
 * <pre>
 *   javac -cp "backend\target\classes;&lt;dependency cp&gt;" -d &lt;out&gt; MixBomProbe.java
 *   java  -cp "&lt;out&gt;;backend\target\classes;&lt;dependency cp&gt;" com.yinjia.mes.service.MixBomProbe HSDZ_MES_TEST ZZ-MIX-OVERAGE-TEST
 * </pre>
 * 期望:单支需求g = 单支含量g × (1+超额数量%/100);标准用量 = 单支需求g(单位非 kg/吨时)。
 */
public class MixBomProbe {
    public static void main(String[] args) {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String product = args.length > 1 ? args[1] : "ZZ-MIX-OVERAGE-TEST";
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
        ds.setUrl("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false");
        ds.setUsername("yinjia");
        ds.setPassword(System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
        MixBomService svc = new MixBomService(new JdbcTemplate(ds));
        List<Map<String, Object>> rows = svc.rowsOf(product);
        System.out.println("产品=" + product + " 行数=" + rows.size());
        double sum = 0;
        for (Map<String, Object> r : rows) {
            System.out.printf("  %s %s 含量=%s 超额=%s 单支需求=%s 标准用量=%s%n",
                    r.get("物料编号"), r.get("单位"), r.get("单支含量g"), r.get("超额数量"),
                    r.get("单支需求g"), r.get("标准用量"));
            sum += ((Number) r.get("单支需求g")).doubleValue();
        }
        System.out.printf("单支需求g 合计=%.4f%n", sum);
    }
}
