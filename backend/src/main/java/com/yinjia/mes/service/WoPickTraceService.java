package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.*;

/** 工单追溯按申请物料汇总，展开后保留实际发退物料、仓库和批号。 */
public final class WoPickTraceService {
    private WoPickTraceService() {}

    // 无行号的旧出库单仍在原「领料数据」表展示，不推断它属于哪一行。
    private static final String SCOPE = """
            WITH target AS (
                SELECT DISTINCT pl_no,pl_xc FROM dbo.plang
                WHERE pl_no=? AND pl_xc>0 AND pl_xc=ISNULL(CAST(? AS int),pl_xc) AND ISNULL(asp_cancel,'N')<>'Y'
            )
            """;
    private static final String REQUESTS = SCOPE + """
            SELECT d.工单行号,ISNULL(d.领料类型,N'组装') 领料类型,d.id 申请ID,d.批次号,d.领料单号 单据编号,
                   CONVERT(varchar(19),d.创建时间,120) 时间,
                   CASE WHEN d.完成方式=N'结单' THEN N'已结单' ELSE d.状态 END 状态,
                   x.物料编码 编码,x.物料名称 名称,x.规格型号,x.计量单位,x.需求数量 数量
            FROM target p JOIN dbo.wo_pick_doc d ON d.工单号=p.pl_no AND d.工单行号=p.pl_xc
            JOIN dbo.wo_pick_line x ON x.单头id=d.id
            WHERE d.状态<>N'已作废' AND ISNULL(d.asp_cancel,'N')<>'Y' AND ISNULL(x.asp_cancel,'N')<>'Y'
              AND x.物料编码 NOT LIKE N'%**TB%' AND x.需求数量>0
            ORDER BY d.工单行号,d.领料类型,d.id,x.行号,x.id
            """;

    // 每个出库行只取一次。优先匹配轮次，旧申请从未建过轮次时才允许按预留号匹配。
    private static final String ISSUES = SCOPE + """
            SELECT h.工单行号,COALESCE(d.领料类型,NULLIF(h.领料类型,N''),N'未分类') 领料类型,
                   d.id 申请ID,d.批次号,r.轮次,h.单据编号,h.单据编号 领料单号,
                   CONVERT(varchar(19),COALESCE(r.提交时间,h.asp_time1,h.单据日期),120) 时间,
                   CASE WHEN ISNULL(s.shr,N'')=N'' THEN N'待审核' ELSE N'已审核' END 状态,
                   l.id 来源行id,l.材料编码 编码,l.材料名称 名称,l.原物料编号,l.原物料名称,l.规格型号,
                   l.计量单位,l.数量,l.仓库,l.批号
            FROM target p JOIN dbo.bd_material_out h ON h.加工单号=p.pl_no AND h.工单行号=p.pl_xc
            JOIN dbo.bl_material_out l ON l.单据编号=h.单据编号
            LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_OUT' AND s.doc_no=h.单据编号
            OUTER APPLY (SELECT TOP 1 w.id,w.台账id,w.轮次,w.提交时间,w.asp_cancel
                         FROM dbo.wo_pick_round w WHERE w.领料单号=h.单据编号
                         ORDER BY ISNULL(w.asp_cancel,'N'),w.id DESC) r
            OUTER APPLY (SELECT TOP 1 a.id,a.领料类型,a.批次号,a.asp_cancel,a.状态 FROM dbo.wo_pick_doc a
                         WHERE a.工单号=p.pl_no AND a.工单行号=p.pl_xc
                           AND (a.id=r.台账id OR (r.id IS NULL AND a.领料单号=h.单据编号))
                         ORDER BY ISNULL(a.asp_cancel,'N'),a.id DESC) d
            WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y' AND l.数量>0
              AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(r.asp_cancel,'N')<>'Y'
              AND ISNULL(d.asp_cancel,'N')<>'Y' AND ISNULL(d.状态,N'')<>N'已作废'
              AND (r.id IS NULL OR d.id IS NOT NULL)
              AND (r.id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM dbo.wo_pick_round w WHERE w.台账id=d.id))
            ORDER BY h.工单行号,h.单据编号,TRY_CAST(l.行号 AS int),l.id
            """;

    // 退料台账精确到来源出库行。整单从未有过台账时，才展示显式带工单行的手工退料。
    private static final String RETURNS = SCOPE + """
            , ret AS (
                SELECT h.单据编号,h.加工单号,h.工单行号,COALESCE(h.asp_time1,h.单据日期) atTime,
                       CASE WHEN ISNULL(s.shr,N'')=N'' THEN N'待审核' ELSE N'已审核' END 状态
                FROM target p JOIN dbo.bd_material_ret h ON h.加工单号=p.pl_no AND h.工单行号=p.pl_xc
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_RET' AND s.doc_no=h.单据编号
                WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
            )
            SELECT t.工单行号,t.单据编号,t.状态,CONVERT(varchar(19),COALESCE(a.退料时间,t.atTime),120) 时间,
                   a.领料单号,a.物料编码 编码,a.物料名称 名称,a.计量单位,a.仓库,a.批号,a.退料数量,a.备注,
                   CASE WHEN a.备注 LIKE N'%，出库行ID=%' THEN 0 ELSE 1 END 来源顺序
            FROM ret t JOIN dbo.wo_pick_return a ON a.退料单号=t.单据编号
              AND a.工单号=t.加工单号 AND a.工单行号=t.工单行号
            WHERE ISNULL(a.asp_cancel,'N')<>'Y' AND a.退料数量>0
            UNION ALL
            SELECT t.工单行号,t.单据编号,t.状态,CONVERT(varchar(19),t.atTime,120),
                   NULL,l.材料编码,l.材料名称,l.计量单位,l.仓库,l.批号,l.数量,NULL,2
            FROM ret t JOIN dbo.bl_material_ret l ON l.单据编号=t.单据编号
            WHERE ISNULL(l.asp_cancel,'N')<>'Y' AND l.数量>0
              AND NOT EXISTS(SELECT 1 FROM dbo.wo_pick_return a WHERE a.退料单号=t.单据编号)
            ORDER BY 来源顺序,时间,单据编号
            """;

    private record Source(String no,int line,String code) {
        static Source of(Map<String,Object> row) {
            return new Source(text(row,"领料单号"), lineNumber(row), text(row,"编码"));
        }
    }

    public static List<Map<String,Object>> load(JdbcTemplate jdbc, String woNo, Integer line) {
        var materials = new LinkedHashMap<Key,Material>();
        for (var row : jdbc.queryForList(REQUESTS,woNo,line)) {
            material(materials,row).request(row);
        }
        var sources = new HashMap<Source,List<Map<String,Object>>>();
        for (var row : jdbc.queryForList(ISSUES,woNo,line)) {
            material(materials,row).issue(row);
            if ("已审核".equals(row.get("状态")))
                sources.computeIfAbsent(Source.of(row),k->new ArrayList<>()).add(row);
        }
        for (var row : jdbc.queryForList(RETURNS,woNo,line)) {
            var source = Source.of(row);
            // 每笔只在其来源单内核销，按出库行 ID 区分同一替代物料对应的不同申请物料。
            BigDecimal unassigned = qty(row,"退料数量");
            var issued = sources.get(source);
            if (issued != null) {
                var balances = WoPickReturnService.balances(issued,List.of(row));
                for (var b : balances) {
                    BigDecimal taken = qty(b,"已退数量");
                    if (taken.signum()>0) material(materials,b).returned(row,b,taken);
                    unassigned = unassigned.subtract(taken);
                    b.put("数量",b.get("可退数量"));
                }
                sources.put(source,balances);
            }
            // 手工退料或旧数据缺少来源时仍保留本行有效退料，不猜测替代关系、申请批次。
            if (unassigned.signum()>0) {
                row.put("领料类型","未分类");
                material(materials,row).returned(row,row,unassigned);
            }
        }
        return materials.values().stream().map(Material::summary).toList();
    }

    private static String text(Map<String,Object> row,String key) {
        return Objects.toString(row.get(key),"").trim();
    }

    private static int lineNumber(Map<String,Object> row) {
        return ((Number)row.get("工单行号")).intValue();
    }

    private static BigDecimal qty(Map<String,Object> row,String key) {
        return new BigDecimal(text(row,key));
    }

    private record Key(int line,String kind,String code,String unit) {}

    private static Material material(Map<Key,Material> materials,Map<String,Object> row) {
        String original=text(row,"原物料编号");
        String code=original.isEmpty()?text(row,"编码"):original;
        var key=new Key(lineNumber(row), text(row,"领料类型"),
                code.toUpperCase(Locale.ROOT), text(row,"计量单位").toUpperCase(Locale.ROOT));
        return materials.computeIfAbsent(key,k->new Material(k,code,row));
    }

    private static final class Material {
        final Map<String,Object> result = new LinkedHashMap<>();
        final List<Map<String,Object>> events = new ArrayList<>();
        final Map<String,BigDecimal> open = new HashMap<>();
        final Map<String,BigDecimal> closed = new HashMap<>();
        BigDecimal asked, sent=BigDecimal.ZERO, draft=BigDecimal.ZERO, back=BigDecimal.ZERO, pending=BigDecimal.ZERO;

        Material(Key key,String code,Map<String,Object> row) {
            result.put("工单行号",key.line());
            result.put("领料类型",key.kind());
            result.put("物料编码",code);
            result.put("物料名称",text(row,"原物料编号").isEmpty()?text(row,"名称"):text(row,"原物料名称"));
            result.put("规格型号",text(row,"规格型号"));
            result.put("计量单位",text(row,"计量单位"));
        }

        void request(Map<String,Object> row) {
            var value=qty(row,"数量");
            asked=asked==null?value:asked.add(value);
            var batches = WoPickDocService.STATE_OPEN.equals(row.get("状态")) ? open : closed;
            batches.merge(text(row,"申请ID"),value,BigDecimal::add);
            event("申请",row,row,value);
        }

        void issue(Map<String,Object> row) {
            var value=qty(row,"数量");
            sent=sent.add(value);
            if ("待审核".equals(row.get("状态"))) draft=draft.add(value);
            open.computeIfPresent(text(row,"申请ID"),(k,v)->v.subtract(value));
            closed.computeIfPresent(text(row,"申请ID"),(k,v)->v.subtract(value));
            event("发料",row,row,value);
        }

        void returned(Map<String,Object> row,Map<String,Object> issue,BigDecimal value) {
            if ("待审核".equals(row.get("状态"))) pending=pending.add(value);
            else back=back.add(value);
            event("退料",row,issue,value);
        }

        void event(String type,Map<String,Object> row,Map<String,Object> source,BigDecimal value) {
            Map<String,Object> event=new LinkedHashMap<>();
            event.put("类型",type);
            for (String k:List.of("时间","单据编号","状态","仓库","批号")) event.put(k,row.get(k));
            for (String k:List.of("申请ID","批次号","轮次")) event.put(k,source.get(k));
            event.put("数量",value);
            event.put("物料编码",text(row,"编码"));
            event.put("物料名称",text(row,"名称"));
            if ("退料".equals(type)) event.put("来源领料单号",row.get("领料单号"));
            events.add(event);
        }

        // 每批分别取正差额。超发不抵下一批，退料不重开申请，已结未发仅供追溯。
        private BigDecimal unissued(Map<String,BigDecimal> batches) {
            if (asked==null) return null;
            return batches.values().stream().filter(n->n.signum()>0).reduce(BigDecimal.ZERO,BigDecimal::add);
        }

        Map<String,Object> summary() {
            result.put("申请数量",asked);
            result.put("实发数量",sent);
            result.put("待审发料数量",draft);
            result.put("已退数量",back);
            result.put("待审退料数量",pending);
            result.put("待发数量",unissued(open));
            result.put("已结未发数量",unissued(closed));
            events.sort(Comparator.comparing(e->text(e,"时间")));
            result.put("过程明细",events);
            return result;
        }
    }
}
