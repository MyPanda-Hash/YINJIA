package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 加标水行可选关联一张数据记录。仍由通用明细保存写入，关联本身不改变两张单的状态。 */
final class SpikeRecordLinks {
    private static final String PANEL = "数据记录面板";
    private static final String NO = "数据记录单号";
    private static final String INVALID = "关联的数据记录不存在、已作废或无查看权限，请重新选择";
    private record Link(String panel, String no) {}

    static void check(PanelRegistry.PanelDef def, String no, List<Map<String, Object>> rows, Set<String> columns,
                      JdbcTemplate jdbc, PanelPermissionService permissions, QueryService query) {
        // 旧版和未填写关联的行不传这两个键。labelsToCols 对缺席的键不会写 NULL。
        var posted = rows.stream().filter(r -> r.containsKey(PANEL) || r.containsKey(NO)).toList();
        if (posted.isEmpty()) return;
        String panelCol = detailCol(def, columns, PANEL);
        String noCol = detailCol(def, columns, NO);

        // 未改的旧关联允许原样保存（包括其他人填写的、目标后来作废的记录）。
        Map<String, Link> previous = new HashMap<>();
        if (posted.stream().anyMatch(r -> !text(r.get("id")).isEmpty())) {
            var old = jdbc.queryForList("SELECT [" + def.pkCol() + "] AS lineId, [" + panelCol
                    + "] AS panelCode, [" + noCol + "] AS docNo FROM [" + def.lineTable()
                    + "] WHERE [" + def.groupCol() + "]=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
            for (var r : old) previous.put(text(r.get("lineId")), new Link(text(r.get("panelCode")), text(r.get("docNo"))));
        }
        Set<Link> checked = new HashSet<>();
        Set<String> allowed = new HashSet<>();
        for (var row : posted) {
            String id = text(row.get("id"));
            if (!id.isEmpty() && !previous.containsKey(id))
                throw new IllegalArgumentException("加标水明细已变化，请刷新后重试");
            if (!row.containsKey(PANEL) || !row.containsKey(NO)) throw new IllegalArgumentException(INVALID);
            var link = new Link(text(row.get(PANEL)), text(row.get(NO)));
            if (link.panel.isBlank() && link.no.isBlank()) continue;
            if (link.equals(previous.get(id)) || !checked.add(link)) continue;
            if (!ButtonService.DATA_REC_AUDITOR_PANELS.contains(link.panel) || link.no.isBlank()
                    || !link.no.equals(link.no.strip()) || link.no.length() > 60)
                throw new IllegalArgumentException(INVALID);
            try {
                if (allowed.add(link.panel)) permissions.requirePanelView(link.panel);
                // 与打开单据共用可见范围和作废过滤。只核对单号，不拉取实验数据。
                var result = query.queryFormDataList(link.panel, "", Map.of("_exactDocNo", link.no), 1, 1, null, true);
                if (!Integer.valueOf(1).equals(result.get("totalSize"))) throw new IllegalArgumentException(INVALID);
            } catch (AccessDeniedException denied) {
                throw new IllegalArgumentException(INVALID);
            }
        }
    }

    private static String detailCol(PanelRegistry.PanelDef def, Set<String> columns, String label) {
        var field = def.byLabel(label);
        if (field == null || !field.inPlace("detail") || field.hidden() || !field.visible() || !columns.contains(field.col()))
            throw new IllegalStateException("加标水关联字段未就绪，请联系管理员检查明细字段");
        return field.col();
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString();
    }
}
