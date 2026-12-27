package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** 运行 main，模拟加标水保存时使用的可见范围和单号查询，无需数据库。 */
public class SpikeRecordLinksTest {
    private static final String PANEL = "数据记录面板", NO = "数据记录单号";
    private static final String FE = "RD_FILTER_EFF", ALK = "RD_ALKALINE";
    private static final Set<String> COLUMNS = Set.of("记录表物理列", "编号物理列");
    private static final PanelRegistry.PanelDef DEF = new PanelRegistry.PanelDef("RD_SPIKE_WATER", "加标水", null,
            null, "doc", "rd_spike_water_detail", "rd_spike_water_head", "单据编号", "id", null, null, null,
            null, null, null, null, List.of(field("记录表物理列", PANEL), field("编号物理列", NO)));

    private static PanelRegistry.FieldDef field(String col, String label) {
        return new PanelRegistry.FieldDef(col, label, null, "文本", null, null, null, null, null,
                "detail", 1, false, false, false, null, null, true, null, null);
    }

    private static final JdbcTemplate DB = new JdbcTemplate() {
        @Override public List<Map<String, Object>> queryForList(String sql, Object... args) {
            if (!sql.contains("[记录表物理列]") || !sql.contains("[编号物理列]") || !sql.contains("asp_cancel")
                    || !sql.contains("[单据编号]=?") || !args[0].equals("SW-1"))
                throw new AssertionError("按当前单号和字段物理列核对旧数据");
            return List.of(Map.of("lineId", 7, "panelCode", ALK, "docNo", "OLD"));
        }
    };

    private static int checked;
    private static final PanelPermissionService PERM = new PanelPermissionService(null, null) {
        @Override public void requirePanelView(String code) {
            if (code.equals(ALK)) throw new AccessDeniedException("无权限");
            if (!ButtonService.DATA_REC_AUDITOR_PANELS.contains(code)) throw new AssertionError("非记录表");
        }
    };
    private static final QueryService QUERY = new QueryService(null, null, null, null) {
        @Override public Map<String, Object> queryFormDataList(String code, String keyword, Map<String, Object> condition,
                int pageNo, int pageSize, List<Map<String, Object>> advFilters, boolean countOnly) {
            if (!countOnly || condition.size() != 1 || !condition.containsKey("_exactDocNo"))
                throw new AssertionError("只应按精确单号核对可见性");
            checked++;
            boolean exists = code.equals(FE) && "FE-01".equals(condition.get("_exactDocNo"));
            return Map.of("totalSize", exists ? 1 : 0);
        }
    };

    private static void reject(Map<String, Object> row) {
        try {
            SpikeRecordLinks.check(DEF, "SW-1", List.of(row), COLUMNS, DB, PERM, QUERY);
            throw new AssertionError("不应放行 " + row);
        } catch (IllegalArgumentException expected) {
            if (!expected.getMessage().startsWith("关联的数据记录") && !expected.getMessage().startsWith("加标水明细")) throw expected;
        }
    }

    public static void main(String[] args) {
        SpikeRecordLinks.check(DEF, "SW-1", List.of(Map.of("id", 7, "项目名称", "旧版")), Set.of(), null, null, null);
        SpikeRecordLinks.check(DEF, "SW-1", List.of(Map.of("id", 7, PANEL, ALK, NO, "OLD")), COLUMNS, DB, PERM, QUERY);
        SpikeRecordLinks.check(DEF, "SW-1", List.of(Map.of("id", 7, PANEL, "", NO, "")), COLUMNS, DB, PERM, QUERY);
        if (checked != 0) throw new AssertionError("未更换或解除时不应查目标记录");
        var rows = List.<Map<String, Object>>of(Map.of("id", 7, PANEL, FE, NO, "FE-01", "项目名称", "不覆盖"),
                Map.of(PANEL, FE, NO, "FE-01", "项目归属", "另一组"));
        SpikeRecordLinks.check(DEF, "SW-1", rows, COLUMNS, DB, PERM, QUERY);
        if (checked != 1) throw new AssertionError("同一面板同单号只应核对一次");
        reject(Map.of(PANEL, ALK, NO, "OLD"));
        reject(Map.of(PANEL, "RD_SPIKE_WATER", NO, "SW-1"));
        reject(Map.of(PANEL, "RD_MINERAL", NO, "FE-01"));
        reject(Map.of(PANEL, FE, NO, "FE-0"));
        reject(Map.of(PANEL, FE, NO, ""));
        reject(Map.of(NO, "FE-01"));
        reject(Map.of("id", 8, PANEL, FE, NO, "FE-01"));
        try {
            SpikeRecordLinks.check(DEF, "SW-1", rows, Set.of(), DB, PERM, QUERY);
            throw new AssertionError("物理列缓存未就绪不能静默保存");
        } catch (IllegalStateException expected) {
            if (!expected.getMessage().startsWith("加标水关联字段")) throw expected;
        }
    }
}
