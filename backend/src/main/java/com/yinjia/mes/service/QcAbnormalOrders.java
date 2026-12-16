package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Map;
import java.util.Objects;

/** 生产异常报告可以追溯已完工行，无需开检验单。选择和保存执行同一车间、作废过滤。 */
@Service
public class QcAbnormalOrders {
    private final JdbcTemplate jdbc;
    private final MoldInspectionOrders orders;
    private final PanelPermissionService permissions;

    public QcAbnormalOrders(JdbcTemplate jdbc, MoldInspectionOrders orders, PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.orders = orders;
        this.permissions = permissions;
    }

    private String visibleLines(ArrayList<Object> args) {
        permissions.requirePanelView("QC_SCY");
        String shop = orders.scope("");
        String sql = " FROM dbo.plang p CROSS APPLY (SELECT p.scx AS 生产线) ln "
                + MoldInspectionOrders.SHOP
                + " WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND NULLIF(p.pl_no,N'') IS NOT NULL AND p.pl_xc>0";
        if (shop.isBlank()) return sql;
        args.add(shop);
        return sql + " AND ws.生产车间=?";
    }

    public Map<String, Object> page(String keyword, int pageNo, int pageSize) {
        var args = new ArrayList<>();
        String from = visibleLines(args);
        String kw = Objects.toString(keyword, "").trim();
        if (!kw.isEmpty()) {
            from += " AND (CHARINDEX(?,p.pl_no)>0 OR CHARINDEX(?,p.dm)>0 OR CHARINDEX(?,p.mc)>0)";
            args.add(kw);
            args.add(kw);
            args.add(kw);
        }
        int size = Math.clamp(pageSize, 1, 200);
        long offset = (Math.max(1, pageNo) - 1L) * size;
        Integer total = jdbc.queryForObject("SELECT COUNT(*)" + from, Integer.class, args.toArray());
        args.add(offset);
        args.add(offset + size);
        var rows = jdbc.queryForList("""
                SELECT 工单号,工单行号,产品编码,产品名称,规格型号,批次号,生产线,排产数量
                FROM (SELECT ROW_NUMBER() OVER (ORDER BY p.pl_no DESC,p.pl_xc,p.id) AS rn,
                      p.pl_no AS 工单号,p.pl_xc AS 工单行号,p.dm AS 产品编码,p.mc AS 产品名称,
                      p.gg AS 规格型号,p.批次号,p.scx AS 生产线,p.pl_sl AS 排产数量
                """ + from + ") src WHERE rn>? AND rn<=? ORDER BY rn", args.toArray());
        return Map.of("list", rows, "totalSize", total == null ? 0 : total);
    }

    /** 老单或无关联的单可留空，接口不能单独改一半或跨车间指定工单。 */
    public void validate(Map<String, Object> head) {
        if (!head.containsKey("工单号") && !head.containsKey("工单行号")) return;
        String no = Objects.toString(head.get("工单号"), "").trim();
        String line = Objects.toString(head.get("工单行号"), "").trim();
        if (no.isEmpty() && line.isEmpty()) {
            head.put("工单号", null);
            head.put("工单行号", null);
            return;
        }
        int number;
        try {
            number = Integer.parseInt(line);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("请同时选择工单号和工单行号");
        }
        if (no.isEmpty() || number <= 0) throw new IllegalArgumentException("请同时选择工单号和工单行号");
        var args = new ArrayList<>();
        String from = visibleLines(args);
        args.add(no);
        args.add(number);
        var matches = jdbc.queryForList("SELECT TOP 2 p.pl_no" + from + " AND p.pl_no=? AND p.pl_xc=?",
                String.class, args.toArray());
        if (matches.size() != 1) throw new IllegalArgumentException("工单行无效，请重新选择");
        head.put("工单号", matches.getFirst());
        head.put("工单行号", number);
    }
}
