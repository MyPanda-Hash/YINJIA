import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.service.StockOnHandService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 只读探针:验证 StockOnHandService 对 kucun 的「物料+仓库 / 全仓」汇总口径(2026-12-15)。 */
public class StockOnHandProbe {
    static Map<String, Object> row(String code, String whName, String whCode) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("存货编码", code);
        if (whName != null) m.put("仓库", whName);
        if (whCode != null) m.put("仓库编码", whCode);
        return m;
    }
    public static void main(String[] args) throws Exception {
        JsonNode cfg = new ObjectMapper().readTree(new File(args.length > 0 ? args[0] : "deploy/config.json"));
        JsonNode db = cfg.path("database");
        String url = "jdbc:sqlserver://" + db.path("server").asText() + ":" + db.path("port").asInt(1433)
                + ";databaseName=" + db.path("database").asText() + ";encrypt=false;trustServerCertificate=true";
        DriverManagerDataSource ds = new DriverManagerDataSource(url, db.path("user").asText(), db.path("password").asText());
        JdbcTemplate jdbc = new JdbcTemplate(ds);
        StockOnHandService svc = new StockOnHandService(jdbc);

        String code = "YJ-SX-001-1";
        String wh = "恒亿仓";
        // 期望值:按同样口径直接查
        Double expectedWh = jdbc.queryForObject(
                "SELECT ISNULL(SUM(k.yl),0) FROM kucun k JOIN bs_wh w ON RTRIM(k.ckdm)=RTRIM(w.仓库编码) "
                        + "WHERE RTRIM(k.wzdm)=? AND RTRIM(w.仓库名称)=? AND ISNULL(k.asp_cancel,'N')<>'Y'",
                Double.class, code, wh);
        Double expectedAll = jdbc.queryForObject(
                "SELECT ISNULL(SUM(yl),0) FROM kucun WHERE RTRIM(wzdm)=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Double.class, code);

        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(row(code, wh, null));             // 名称→编码
        rows.add(row(code, wh, "YCL-01"));          // 隐藏仓库编码直取
        rows.add(row(code, null, null));            // 无仓库 → 全仓合计
        rows.add(row("不存在的物料", wh, null));    // 查不到 → 0
        Map<String, Object> untouched = row(code, wh, null);
        untouched.put("现存量", 12345);
        rows.add(untouched);
        svc.fillGeneratedOnHand("PURCHASE_IN", rows);

        System.out.println("物料=" + code + " 期望该仓(恒亿仓)=" + expectedWh + " 期望全仓=" + expectedAll);
        for (Map<String, Object> r : rows) {
            System.out.println("  " + r + " -> 现存量=" + r.get("现存量"));
        }
        // 非采购入库单不应被修改
        Map<String, Object> other = row(code, wh, null);
        other.put("现存量", 777);
        List<Map<String, Object>> others = List.of(other);
        svc.fillGeneratedOnHand("FINISH_IN", others);
        System.out.println("非采购入库单保持原值: " + other.get("现存量"));
    }
}
