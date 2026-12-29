package com.yinjia.mes.service;

import org.springframework.jdbc.BadSqlGrammarException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;
import java.util.regex.Pattern;

/** 单据数及已审数按面板分批查询，保留原有两个 DISTINCT 的不同判定条件。 */
final class DashboardDocCounts {
    private static final Pattern IDENTIFIER = Pattern.compile("[\\p{L}\\p{N}_]+");
    // 状态表按 (panel_code, doc_no) 唯一。工单空编号只从单数中排除，审核数仍按原始单号匹配。
    // 参数显式转 varchar，避免 JDBC 的 nvarchar 参数使整个 panel_code 索引发生隐式转换。
    private static final String COUNTS = """
            SELECT %1$d AS idx,
              COUNT(DISTINCT CASE WHEN ISNULL(RTRIM(h.[%2$s]),'')<>''
                    THEN h.[%2$s] END) AS docs,
              COUNT(DISTINCT CASE WHEN s.shr IS NOT NULL AND h.[%2$s]=s.doc_no
                    THEN s.doc_no END) AS audited
            FROM [%3$s] h LEFT JOIN yj_doc_status s
              ON s.panel_code=CAST(? AS varchar(100)) AND s.doc_no=CAST(h.[%2$s] AS nvarchar(100))
            WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
            """;

    private DashboardDocCounts() {}

    private static String table(PanelRegistry.PanelDef def) {
        return def.hasHeadTable() ? def.headTable() : def.lineTable();
    }

    static boolean valid(PanelRegistry.PanelDef def) {
        return table(def) != null && IDENTIFIER.matcher(table(def)).matches()
                && def.groupCol() != null && IDENTIFIER.matcher(def.groupCol()).matches();
    }

    static void append(JdbcTemplate jdbc, List<PanelRegistry.PanelDef> panels, List<Map<String, Object>> out) {
        var parts = new StringJoiner(" UNION ALL ");
        var args = new ArrayList<String>();
        for (int i = 0; i < panels.size(); i++) {
            var def = panels.get(i);
            parts.add(COUNTS.formatted(i, def.groupCol(), table(def)));
            args.add(def.code());
        }
        try {
            var rows = jdbc.queryForList(parts + " ORDER BY idx", args.toArray());
            for (var row : rows) {
                var def = panels.get(((Number) row.get("idx")).intValue());
                int docs = ((Number) row.get("docs")).intValue();
                int audited = ((Number) row.get("audited")).intValue();
                out.add(entry(def, docs, audited));
            }
        } catch (BadSqlGrammarException ex) {
            // 旧账套缺表或缺列时只隔离出错面板，不能连带整批归零。
            if (panels.size() > 1) {
                int mid = panels.size() / 2;
                append(jdbc, panels.subList(0, mid), out);
                append(jdbc, panels.subList(mid, panels.size()), out);
            } else {
                DashboardChartCache.failed();
                out.add(entry(panels.getFirst(), 0, 0));
            }
        } catch (org.springframework.dao.DataAccessException ex) {
            DashboardChartCache.failed();
            for (var def : panels) out.add(entry(def, 0, 0));
        }
    }

    private static Map<String, Object> entry(PanelRegistry.PanelDef def, int docs, int audited) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("panelName", def.name());
        row.put("panelCode", def.code());
        row.put("count", docs);
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("草稿", docs - audited);
        status.put("已审核", audited);
        row.put("status", status);
        return row;
    }
}
