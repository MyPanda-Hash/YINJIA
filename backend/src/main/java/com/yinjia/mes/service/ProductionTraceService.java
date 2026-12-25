package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * 全流程追溯。查询命中的最小单位是有效工单行，不按日期、物料或 FIFO 推算某箱的耗料。
 * 检索与明细共享来源权限。标签命中原记录后只使用记录上的工单号、行号关联。
 */
@Service
public class ProductionTraceService {
    public record Lookup(String key, String material, String batch, int line, int page) {}
    private final JdbcTemplate db;
    private final ScheduleBoardService board;
    private final ProcessTaskService tasks;
    private final PanelPermissionService perm;

    public ProductionTraceService(JdbcTemplate db, ScheduleBoardService board,
                                  ProcessTaskService tasks, PanelPermissionService perm) {
        this.db = db;
        this.board = board;
        this.tasks = tasks;
        this.perm = perm;
    }

    private boolean sees(String... panels) {
        for (String panel : panels) if (perm.hasAnyPerm(panel, "view")) return true;
        return false;
    }

    private record Access(boolean mix, boolean print, boolean pick, boolean box) {}

    private Access access() {
        return new Access(sees("WO_MIXING_LIST", PagePanelRegistry.MIX_SCAN),
                sees(PagePanelRegistry.SEMI_PRINT, "WO_MIXING_LIST"),
                sees("SEMI_PICK_LIST", PagePanelRegistry.SEMI_PICK),
                sees(PagePanelRegistry.FINISH_LABEL) || (sees("FINISH_IN")
                        && perm.hasAnyPerm("FINISH_IN", "export", "print")));
    }

    // 有物料码时同时核对物料与批号，不把同日其它物料当成命中。
    private static final String MIX = """
            FROM dbo.wo_mixing_list l
            LEFT JOIN dbo.wo_mix_job_detail pot ON pot.混料记录号=l.单据编号 AND pot.asp_cancel='N'
            LEFT JOIN dbo.wo_mix_job_head j ON j.id=pot.主单id AND j.工单号=l.工单号
                AND j.工单行号=l.工单行号 AND j.asp_cancel='N'
            WHERE ISNULL(l.asp_cancel,'N')<>'Y' AND l.标记='Y' AND NULLIF(TRIM(l.单据编号),N'') IS NOT NULL
            """ + MixData.MATERIAL;
    private static final String FRAME = """
            FROM dbo.wo_carb_batch b JOIN dbo.wo_frame_label f ON f.批次号=b.批次号
            WHERE b.asp_cancel='N' AND f.asp_cancel='N'
            """;
    private static final String BOX = """
            FROM dbo.wo_finish_label_head h JOIN dbo.wo_finish_label_detail d ON d.单据编号=h.单据编号
            WHERE h.asp_cancel='N' AND d.asp_cancel='N'
            """;

    private static String clean(String value) {
        return value == null ? "" : value.trim();
    }

    public Map<String, Object> search(Lookup query) {
        String key = clean(query.key()), material = clean(query.material()), batch = clean(query.batch());
        if (key.length() > 300 || material.length() > 120 || batch.length() > 120 || query.line() < 0)
            throw new IllegalArgumentException("请核对查询内容");
        int page = Math.max(1, query.page());
        var params = Map.of("q", key, "mat", material, "batch", batch, "line", query.line(),
                "start", (page - 1L) * 30, "end", page * 30L);
        var access = access();
        var sources = new ArrayList<String>();
        if (!key.isEmpty()) {
            sources.add("""
                    SELECT h.加工单号 wo,ISNULL(h.工单行号,0) xc,1 allowWhole FROM dbo.bd_material_out h
                    JOIN dbo.bl_material_out m ON m.单据编号=h.单据编号
                    LEFT JOIN dbo.yj_doc_status s ON s.panel_code='MATERIAL_OUT' AND s.doc_no=h.单据编号
                    WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(m.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                    AND (h.单据编号=:q OR m.批号=:q OR (:batch<>'' AND m.材料编码=:mat AND m.批号=:batch))
                    """);
            sources.add("""
                    SELECT h.加工单号,COALESCE(h.工单行号,old.pl_xc),0 FROM dbo.bd_finish_in h
                    LEFT JOIN dbo.plang old ON h.工单行号 IS NULL AND h.加工单号=old.pl_no
                      AND NULLIF(h.批次号,'')=old.批次号 AND ISNULL(old.asp_cancel,'N')<>'Y'
                    LEFT JOIN dbo.bl_finish_in d ON d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y'
                    LEFT JOIN dbo.yj_doc_status s ON s.panel_code='FINISH_IN' AND s.doc_no=h.单据编号
                    WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                      AND (h.单据编号=:q OR d.批号=:q OR h.批次号=:q)
                    """);
            if (access.mix()) sources.add("SELECT l.工单号,l.工单行号,0 " + MIX + """
                     AND (l.物料批次=:q OR l.配料批次号=:q OR j.混料主单号=:q OR l.单据编号=:q
                         OR (:batch<>'' AND l.物料编号=:mat AND l.物料批次=:batch))
                    """);
            if (access.print()) {
                sources.add("""
                        SELECT 工单号,工单行号,0 FROM dbo.wo_semi_print WHERE ISNULL(asp_cancel,'N')<>'Y'
                          AND (二维码内容=:q OR 批次号=:q OR 混料单号=:q)
                        """);
                sources.add("SELECT b.工单号,b.工单行号,0 " + FRAME
                        + " AND (f.二维码内容=:q OR b.批次号=:q OR b.配料批次号=:q OR f.单据编号=:q)");
            }
            if (access.pick()) sources.add("""
                    SELECT 工单号,工单行号,0 FROM dbo.wo_semi_pick WHERE ISNULL(asp_cancel,'N')<>'Y'
                      AND (单据编号=:q OR 二维码内容=:q OR 批次号=:q)
                    """);
            if (access.box()) sources.add("SELECT h.工单号,h.工单行号,0 " + BOX
                    + " AND (d.箱码=:q OR h.单据编号=:q OR h.入库单号=:q OR h.批号=:q)");
        }

        // 老领料单没有行号时按整单列候选，明细沿用追溯中的范围标识。其它未知行号不猜。
        String where = sources.isEmpty() ? "" : """
                 AND (p.pl_no=:q OR p.dm=:q OR EXISTS (SELECT 1 FROM (
                """ + String.join("\n UNION ALL\n", sources) + """
                ) hits WHERE hits.wo=p.pl_no AND (hits.xc=p.pl_xc OR (hits.allowWhole=1 AND hits.xc=0))))
                """;
        String from = " FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND (:line=0 OR p.pl_xc=:line) " + where;
        String sql = """
                WITH matches AS (
                   SELECT p.id 行id,p.pl_no 工单号,p.pl_xc 工单行号,p.dm 产品编码,p.mc 产品名称,
                          p.当前工序,p.完工状态,CONVERT(char(10),p.pl_date,23) 工单日期,
                          ROW_NUMBER() OVER(ORDER BY p.pl_date DESC,p.pl_no DESC,p.pl_xc,p.id) rn,
                          COUNT(*) OVER() 总行数
                """ + from + ") SELECT * FROM matches WHERE rn>:start AND rn<=:end ORDER BY rn";
        var jdbc = new NamedParameterJdbcTemplate(db);
        var rows = jdbc.queryForList(sql, params);
        // 只有非首页越界时才补查，同一过滤条件、同一追溯权限。
        int total = !rows.isEmpty() ? ((Number) rows.getFirst().get("总行数")).intValue()
                : page == 1 ? 0 : jdbc.queryForObject("SELECT COUNT(*)" + from, params, Integer.class);
        return Map.of("rows", rows, "total", total, "access", access);
    }

    public Map<String, Object> detail(long id) {
        var rows = db.queryForList("""
                SELECT pl_no,pl_xc,工艺路线,jldw,当前工序,完工状态 FROM dbo.plang
                WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, id);
        if (rows.isEmpty()) throw new IllegalArgumentException("未找到有效工单行");
        var row = rows.getFirst();
        String no = row.get("pl_no").toString().trim();
        int line = ((Number) row.get("pl_xc")).intValue();
        var data = new LinkedHashMap<String, Object>();
        var trace = board.trace(no, id);
        if (!(trace.get("头") instanceof Map<?, ?> head) || !(head.get("工单行号") instanceof Number n)
                || n.intValue() != line) throw new IllegalArgumentException("未找到有效工单行");
        for (String section : List.of("头","领料数据","入库单据","质检数据","排产数据","时间线"))
            data.put(section, trace.get(section));
        data.put("工单行", row);
        data.put("工序步骤", tasks.detail(no, id).get("工序步骤"));
        data.put("报工记录", db.queryForList("""
                SELECT s.报工单号,s.gxdm 工序,s.sl 报工数量,s.碳棒批次 炭棒批次,s.scx 生产线,
                       COALESCE(NULLIF(s.ywman,''),s.asp_user1) 报工人,
                       CONVERT(char(16),COALESCE(s.asp_time1,s.sc_date),120) 报工时间,
                       CASE WHEN s.wgzt='Y' THEN N'已审核' ELSE N'未审核' END 单据状态
                FROM dbo.scjl s LEFT JOIN dbo.plang_pc pc ON pc.id=s.gd_id
                WHERE s.gldh=? AND ISNULL(s.asp_cancel,'N')<>'Y' AND
                  ((pc.plang_id=? AND ISNULL(pc.asp_cancel,'N')<>'Y') OR (ISNULL(s.gd_id,0)=0 AND
                   (s.工单行号=? OR (ISNULL(s.工单行号,0)=0 AND NULLIF(s.批次号,N'')=?))))
                ORDER BY s.id
                """, no,id,line,head.get("批次号")));
        var a = access();
        data.put("access", a);
        if (a.mix()) data.put("混料记录", db.queryForList("""
                SELECT j.混料主单号,COALESCE(pot.锅次,l.混料批次) 锅次,l.单据编号 混料记录号,l.配料批次号,
                       l.物料编号,l.物料名称,l.物料批次,l.计划用量,l.实际用量,l.重量单位,l.配方版本,
                       COALESCE(NULLIF(l.原物料编号,N''),l.物料编号) 原物料编号,
                       CASE WHEN NULLIF(l.原物料编号,N'') IS NULL THEN l.物料名称 ELSE l.原物料名称 END 原物料名称,
                       ISNULL(l.替代规则ID,0) 替代规则ID,
                       l.转速,l.物料水分,l.asp_user1 操作人,l.确认人,
                       CONVERT(char(16),l.开始时间,120) 开始时间,CONVERT(char(16),l.结束时间,120) 结束时间
                """ + MIX + " AND l.工单号=? AND l.工单行号=? ORDER BY l.单据编号,l.序号,l.id", no,line));
        if (a.print()) {
            data.put("半成品称重", db.queryForList("""
                    SELECT 混料单号,批次号,重量,领料单号,asp_print 打印次数,asp_user1 操作人,
                           CONVERT(char(16),asp_time1,120) 称重时间,二维码内容 FROM dbo.wo_semi_print
                    WHERE 工单号=? AND 工单行号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id
                    """,no,line));
            data.put("灌料记录", db.queryForList("""
                    SELECT f.单据编号 框标单号,b.批次号 炭棒批次,b.配料批次号,f.混料单号,
                           CONVERT(char(10),b.灌料日期,23) 灌料日期,COUNT(*) 框数,
                           MAX(f.asp_user1) 操作人,MAX(f.二维码内容) 二维码内容
                    """ + FRAME + """
                     AND b.工单号=? AND b.工单行号=?
                    GROUP BY f.单据编号,b.批次号,b.配料批次号,f.混料单号,b.灌料日期 ORDER BY f.单据编号
                    """,no,line));
        }
        if (a.pick()) data.put("半成品领料记录",db.queryForList("""
                SELECT 单据编号,混料单号,半成品编码,批次号,重量,asp_user1 领用人,CONVERT(char(16),asp_time1,120) 领料时间
                FROM dbo.wo_semi_pick WHERE 工单号=? AND 工单行号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id
                """,no,line));
        if (a.box()) data.put("成品打码", db.queryForList("""
                SELECT h.单据编号 打码单号,h.入库单号,h.批号,d.箱序号,d.箱码,d.装箱数量,d.打印次数,
                       CONVERT(char(10),h.炭棒日期,23) 炭棒日期,CONVERT(char(10),h.组装日期,23) 组装日期,
                       h.asp_user1 操作人,CONVERT(char(16),h.asp_time1,120) 打码时间
                """ + BOX + " AND h.工单号=? AND h.工单行号=? ORDER BY h.单据编号,d.箱序号",no,line));
        for (String panel : List.of("QC_BHC","QC_BHCP")) {
            if (!sees(panel)) continue;
            String table = panel.equals("QC_BHC") ? "qc_bhc" : "qc_bhc_cp";
            data.put(panel, db.queryForList("""
                    SELECT 单据编号,批次号,不合格品数量,问题描述,处理意见,单据状态 FROM dbo.%s
                    WHERE 工单号=? AND 工单行号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id
                    """.formatted(table),no,line));
        }
        return data;
    }
}
