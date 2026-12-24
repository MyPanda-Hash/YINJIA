package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;

/**
 * 离线对比产成品和采购入库单真实序列化请求，不使用本地凭证、数据库或网络。
 * JDK 25，编译后端后用 backend/target/classes 和解包的 BOOT-INF/lib/* 作 classpath，
 * javac -parameters -encoding UTF-8 -cp ... -d out tools/verify/FinishInErpBatchTest.java
 * java -cp "out;..." com.yinjia.mes.service.FinishInErpBatchTest
 */
public class FinishInErpBatchTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    private static class FakeDb extends JdbcTemplate {
        final boolean finish;
        List<Map<String, Object>> rows;

        FakeDb(boolean finish) { this.finish = finish; }

        @Override public Map<String, Object> queryForMap(String sql, Object... args) {
            check(sql.contains(finish ? "FROM bd_finish_in" : "FROM bd_purchase_in"));
            return Map.of("单据日期", "2026-12-23", "批次号", "HEAD", "批号", "HEADER");
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("FROM yj_doc_status"));
            return type.cast("tester");
        }

        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            check(sql.contains(finish ? "FROM bl_finish_in" : "FROM bl_purchase_in"));
            check(!sql.contains("bs_inv") && sql.contains("asp_cancel"));
            return rows;
        }
    }

    private static class OfflinePush extends KingdeePushService {
        final String path;
        JsonNode request;

        OfflinePush(FakeDb db) throws Exception {
            super(db);
            path = db.finish ? "/jdy/v2/scm/inv_product" : "/jdy/v2/scm/pur_inbound";
            for (String name : List.of("clientId", "clientSecret", "appKey", "appSecret", "domain")) {
                var field = KingdeePushService.class.getDeclaredField(name);
                field.setAccessible(true);
                field.set(this, "offline");
            }
        }

        @Override JsonNode http(String method, String url, Map<String, String> headers, byte[] body) throws Exception {
            if ("GET".equals(method)) return JSON.readTree("""
                    {"errcode":0,"data":{"app-token":"offline","rows":[
                      {"number":"A-32-35","id":"1"},{"number":"B","id":"2"},{"number":"W","id":"3"}]}}
                    """);
            check("POST".equals(method) && url.endsWith(path));
            request = JSON.readTree(body);
            throw new Captured();
        }
    }

    private static class Captured extends RuntimeException {}

    private static Map<String, Object> row(boolean finish, String code, String mesBatch, String lot) {
        Map<String, Object> line = new HashMap<>(Map.of(finish ? "产品编码" : "存货编码", code,
                "实收数量", 99, "仓库编码", "W", "单位id", "4", "仓位编码", "BIN", "仓位id", "5",
                "单价", 2, "仓位", "BIN"));
        if (mesBatch != null) line.put("批次号", mesBatch);
        line.put("批号", lot);
        return line;
    }

    public static void main(String[] args) throws Exception {
        verify(true);
        verify(false);
        System.out.println("[PASS] FINISH_IN fixed PC0000 without bins, PURCHASE_IN batch priority and bins unchanged");
    }

    private static void verify(boolean finish) throws Exception {
        FakeDb db = new FakeDb(finish);
        OfflinePush push = new OfflinePush(db);
        db.rows = List.of(
                row(finish, "A-32-35", null, " 20261223 "),
                row(finish, "B", " 20261223-01 ", "PC0000"),
                row(finish, "A-32-35", " ", "00123"),
                row(finish, "B", null, " PC0000 "),
                row(finish, "B", "PC0000", "OTHER"),
                row(finish, "B", null, null),
                row(finish, "A-32-35", "", "  "));
        var originalRows = JSON.valueToTree(db.rows);
        try {
            push.pushDocument(finish ? "FINISH_IN" : "PURCHASE_IN", finish ? "FI-OFFLINE" : "PI-OFFLINE", "tester");
            throw new AssertionError("Missing outbound request");
        } catch (Captured expected) {
            var entries = push.request.path("material_entity");
            check(originalRows.equals(JSON.valueToTree(db.rows)));
            String[] purchaseBatches = {"20261223", "20261223-01", "00123", "PC0000", "PC0000", null, null};
            check(entries.size() == db.rows.size());
            for (int i = 0; i < entries.size(); i++) {
                var entry = entries.get(i);
                check("W".equals(entry.path("stock_number").asText()));
                if (finish) {
                    check("PC0000".equals(entry.path("batch_no").textValue()));
                    check("99".equals(entry.path("qty").textValue()));
                    check(!entry.has("sp_id") && !entry.has("sp_number") && !entry.has("sp_name"));
                } else {
                    String batch = purchaseBatches[i];
                    check(batch == null ? !entry.has("batch_no") : batch.equals(entry.path("batch_no").textValue()));
                    check("5".equals(entry.path("sp_id").asText()) && "BIN".equals(entry.path("sp_number").asText()));
                }
            }
        }
    }

    private static void check(boolean condition) {
        if (!condition) throw new AssertionError();
    }
}
