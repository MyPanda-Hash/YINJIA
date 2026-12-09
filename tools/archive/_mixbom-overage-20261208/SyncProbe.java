package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.Map;

/**
 * 归档同步探针(写库;只在 HSDZ_MES_TEST 临时数据上用):
 * 直调 {@link ProcBomArchiveSyncService#syncSinterProc(String, String, String)},
 * 验证「理论最高灌料重量g × 添加比例」真正落进 bs_mix_bom,且覆盖时保留超额数量。
 */
public class SyncProbe {
    public static void main(String[] args) {
        String db = args.length > 0 ? args[0] : "HSDZ_MES_TEST";
        String panel = args.length > 1 ? args[1] : "RD_MOLD_PROC";
        String docNo = args.length > 2 ? args[2] : "ZZ-MP-OVERAGE-TEST";
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
        ds.setUrl("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false");
        ds.setUsername("yinjia");
        ds.setPassword(System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"));
        JdbcTemplate jdbc = new JdbcTemplate(ds);
        PanelRegistry registry = new PanelRegistry(jdbc);
        registry.reload();
        FormNoService formNo = new FormNoService(jdbc, registry);
        ProcBomArchiveSyncService svc = new ProcBomArchiveSyncService(jdbc, registry, formNo);
        Map<String, Object> out = svc.syncSinterProc(panel, docNo, "test");
        System.out.println(out);
    }
}
