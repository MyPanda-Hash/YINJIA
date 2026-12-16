package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 模拟同一事务内保存前、后的数据库列值，验证通用保存不能破坏扫码台账。无数据库写入。 */
public class WoPickDraftGuardTest {
    private static final Map<String, Object> LINE = Map.ofEntries(
            Map.entry("单据编号", "LL1"), Map.entry("加工单号", "WO1"), Map.entry("工单行号", 2),
            Map.entry("id", 123), Map.entry("材料编码", "A"), Map.entry("数量", 40), Map.entry("计量单位", "个"),
            Map.entry("表头仓库", "一仓"), Map.entry("仓库", "一仓"), Map.entry("仓库编码", "W1"), Map.entry("批号", "B1"));

    private static class FakeJdbc extends JdbcTemplate {
        boolean linked = true;
        boolean foreign = false;
        int queries;
        String panel;
        List<Map<String, Object>> rows;

        @Override
        public List<Map<String, Object>> queryForList(String sql, Object... args) {
            queries++;
            boolean issue = panel.equals("MATERIAL_OUT");
            if (sql.contains("SELECT TOP 1")) {
                if (!sql.contains(issue ? "wo_pick_round" : "wo_pick_return")
                        || !sql.contains(issue ? "领料单号" : "退料单号") || !sql.contains("asp_cancel")) {
                    throw new AssertionError("台账或有效性条件错误");
                }
                boolean found = sql.contains(" IN (") ? foreign : linked;
                return found ? List.of(Map.of("id", 1)) : List.of();
            }
            if (!sql.contains(issue ? "bl_material_out" : "bl_material_ret")
                    || !sql.contains("UPDLOCK") || sql.contains("备注") || sql.contains("领料类型") != issue) {
                throw new AssertionError("快照范围错误");
            }
            for (String col : LINE.keySet()) if (!sql.contains(col)) throw new AssertionError("漏列 " + col);
            for (var key : List.of("原物料编号", "原物料名称", "替代规则ID"))
                if (sql.contains(key) != issue) throw new AssertionError("替代快照列范围错误 " + key);
            var copy = new ArrayList<Map<String, Object>>();
            for (var row : rows) {
                var selected = new LinkedHashMap<>(row);
                selected.remove("备注");
                copy.add(selected);
            }
            return copy;
        }
    }

    public static void main(String[] args) {
        var db = new FakeJdbc();
        var guard = new WoPickDraftGuard(db);
        db.panel = "PURCHASE_IN";
        guard.beforeSave(db.panel, "P", List.of()).run();
        if (db.queries != 0) throw new AssertionError("不应影响其它面板");
        for (String panel : List.of("MATERIAL_OUT", "MATERIAL_RET")) {
            db.panel = panel;
            db.linked = true;
            db.foreign = false;
            var original = new LinkedHashMap<>(LINE);
            if (panel.equals("MATERIAL_OUT")) {
                original.put("领料类型", "混料");
                original.put("原物料编号", "C");
                original.put("原物料名称", "原料 C");
                original.put("替代规则ID", 123L);
            }
            db.rows = List.of(original);
            var verify = guard.beforeSave(panel, "LL1", db.rows);
            original.put("备注", "正常补充说明");
            verify.run();
            for (String key : original.keySet()) {
                if (key.equals("备注")) continue;
                var changed = new LinkedHashMap<>(original);
                changed.put(key, "变更");
                db.rows = List.of(changed);
                reject(verify, panel + " 可修改 " + key);
            }
            db.rows = List.of(original, original);
            reject(verify, "可增行");
            db.rows = List.of();
            reject(verify, "可删行");
            db.linked = false;
            var free = guard.beforeSave(panel, "OTHER", List.of(original));
            db.rows = List.of(original);
            free.run();
            db.foreign = true;
            reject(() -> guard.beforeSave(panel, "OTHER", List.of(original)), "可跨单挪用明细");
        }
        System.out.println("[PASS] WoPickDraftGuardTest");
    }

    private static void reject(Runnable fn, String message) {
        try {
            fn.run();
            throw new AssertionError(message);
        } catch (IllegalStateException expected) {
            // 事务因业务校验异常回滚。
        }
    }
}
