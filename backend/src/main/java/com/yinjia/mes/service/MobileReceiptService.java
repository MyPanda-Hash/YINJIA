package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.PagePanelRegistry.MOBILE_RECEIPT;

/** 仓管核对生产工单的实物收货。页面权限只覆盖草稿投影和送审，不开放原单编辑或审核。 */
@Service
public class MobileReceiptService {
    private final JdbcTemplate db;
    private final PanelPermissionService permissions;
    private final ButtonService buttons;

    public MobileReceiptService(JdbcTemplate db, PanelPermissionService permissions, ButtonService buttons) {
        this.db = db;
        this.permissions = permissions;
        this.buttons = buttons;
    }

    private record Source(String head, String lines, String code, String name, String qty, String seq, String scope) {}

    private Source source(String panel) {
        permissions.requirePanelView(MOBILE_RECEIPT);
        permissions.requireAnyPerm(MOBILE_RECEIPT, "查询", "query");
        // 列表、查看和锁单送审共用正向来源证明，备注和客户端传入的单号都不能证明来源。
        return switch (panel == null ? "" : panel) {
            case "MATERIAL_RET" -> new Source("bd_material_ret", "bl_material_ret", "材料编码", "材料名称",
                    "数量", "行号", MobileReceiptOrigin.RETURN);
            case "FINISH_IN" -> new Source("bd_finish_in", "bl_finish_in", "产品编码", "产品名称",
                    "实收数量", "序号", MobileReceiptOrigin.FINISH);
            default -> throw new IllegalArgumentException("不支持的收货单据");
        };
    }

    public record Head(String no, String date, String workOrder, String workLine, String warehouse) {}
    public record Line(String id, String code, String name, String spec, String unit, String batch,
                       String warehouse, String qty) {}
    public record Receipt(String panel, Head head, List<Line> lines) {}
    public record Page(List<Head> list, int total) {}

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private static String locks(boolean submit) {
        return submit ? " WITH (UPDLOCK,HOLDLOCK)" : "";
    }

    private List<Head> drafts(String panel, Source src, String filter, boolean exact, boolean submit) {
        String lock = locks(submit);
        String sql = ("FINISH_IN".equals(panel) ? MobileReceiptOrigin.REPORTS : "") + """
                SELECT h.单据编号,h.单据日期,h.加工单号,h.工单行号,h.仓库,
                       s.shr,s.canceled,s.stopped,s.pending,s.archived,s.deleting,s.modify_state,
                       s.effective,s.erp_close_state
                FROM dbo.%s h%s
                LEFT JOIN dbo.yj_doc_status s%s ON s.panel_code=? AND s.doc_no=h.单据编号
                WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(h.加工单号,N'')<>N''
                  AND ISNULL(h.单据编号,N'')<>N'' AND ISNULL(h.是否已转ERP,N'')<>N'是'
                  AND %s AND s.shr IS NULL AND ISNULL(s.pending,'N')<>'Y'
                """.formatted(src.head, lock, lock, src.scope);
        String order = " ORDER BY h.单据日期 DESC,h.id DESC";
        List<Map<String,Object>> rows;
        if (exact) rows = db.queryForList(sql + " AND h.单据编号=?", panel, filter);
        else if (filter.isEmpty()) rows = db.queryForList(sql + order, panel);
        else rows = db.queryForList(sql + " AND (CHARINDEX(?,h.单据编号)>0 OR CHARINDEX(?,h.加工单号)>0)" + order,
                panel, filter, filter);
        return rows.stream().filter(r -> "草稿".equals(QueryService.docStatus(panel, r)))
                .map(r -> new Head(text(r.get("单据编号")), text(r.get("单据日期")), text(r.get("加工单号")),
                        text(r.get("工单行号")), text(r.get("仓库")))).toList();
    }

    public Page list(String panel, String q, int page) {
        var all = drafts(panel, source(panel), text(q), false, false);
        return new Page(all.stream().skip(20L * Math.max(0L, (long)page - 1)).limit(20).toList(), all.size());
    }

    public Receipt detail(String panel, String no) {
        return read(panel, no, false);
    }

    private Receipt read(String panel, String no, boolean submit) {
        Source src = source(panel);
        if (text(no).isEmpty()) throw new IllegalArgumentException("请选择单据");
        var heads = drafts(panel, src, text(no), true, submit);
        if (heads.size() != 1) throw new IllegalStateException("单据已变更，请刷新后重新核对");
        Head head = heads.getFirst();
        String sql = """
                SELECT id,%s AS code,%s AS name,规格型号,计量单位,批号,仓库,%s AS qty
                FROM dbo.%s%s WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                ORDER BY %s,id
                """.formatted(src.code, src.name, src.qty, src.lines, locks(submit), src.seq);
        var lines = db.query(sql, (rs, index) -> {
            var qty = rs.getBigDecimal("qty");
            String wh = text(rs.getString("仓库"));
            return new Line(rs.getString("id"), text(rs.getString("code")), text(rs.getString("name")),
                    text(rs.getString("规格型号")), text(rs.getString("计量单位")), text(rs.getString("批号")),
                    wh.isEmpty() ? head.warehouse : wh, qty == null ? "" : qty.stripTrailingZeros().toPlainString());
        }, head.no);
        return new Receipt(panel, head, lines);
    }

    @Transactional
    public Map<String,Object> submit(Receipt seen, String warehouseCode) {
        permissions.requireAnyPerm(MOBILE_RECEIPT, "提交审批", "submit");
        if (seen == null || seen.head == null) throw new IllegalArgumentException("请选择单据");
        // 先锁单比对未经修改的快照，再按独立传入的仓库编码补空。送审失败时一起回滚。
        Receipt current = read(seen.panel, seen.head.no, true);
        if (!current.equals(seen)) throw new IllegalStateException("单据已变更，请刷新后重新核对");
        if (current.lines.isEmpty() || current.lines.stream().anyMatch(l -> l.qty.isBlank()))
            throw new IllegalStateException("请先在原单补全明细、仓库和数量");
        long missing = current.lines.stream().filter(l -> l.warehouse.isBlank()).count();
        if (missing > 0 && "FINISH_IN".equals(current.panel)) {
            fillWarehouse(current.head.no, text(warehouseCode), missing);
        } else if (missing > 0 || !text(warehouseCode).isEmpty()) {
            throw new IllegalStateException("单据已变更，请刷新后重新核对");
        }
        return buttons.callButton(current.panel, "提交审批", Map.of("编号", current.head.no), Map.of());
    }

    private void fillWarehouse(String no, String code, long missing) {
        if (code.isEmpty()) throw new IllegalArgumentException("请选择仓库");
        var names = db.queryForList("""
                SELECT 仓库名称 FROM dbo.bs_wh WITH (HOLDLOCK)
                WHERE 仓库编码=? AND 状态=N'启用' AND ISNULL(停用,0)<>1 AND ISNULL(asp_cancel,'N')<>'Y'
                """, String.class, code);
        if (names.size() != 1 || text(names.getFirst()).isEmpty())
            throw new IllegalArgumentException("仓库不可用，请刷新后重新选择");
        String name = text(names.getFirst());
        String actor = SecurityContextHolder.getContext().getAuthentication().getName();
        int heads = db.update("""
                UPDATE dbo.bd_finish_in SET 仓库=?,asp_user2=?,asp_time2=SYSDATETIME()
                WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' AND NULLIF(LTRIM(RTRIM(仓库)),N'') IS NULL
                """, name, actor, no);
        int lines = db.update("""
                UPDATE dbo.bl_finish_in SET 仓库=?,asp_user2=?,asp_time2=SYSDATETIME()
                WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' AND NULLIF(LTRIM(RTRIM(仓库)),N'') IS NULL
                """, name, actor, no);
        if (heads != 1 || lines != missing) throw new IllegalStateException("单据已变更，请刷新后重新核对");
    }
}
