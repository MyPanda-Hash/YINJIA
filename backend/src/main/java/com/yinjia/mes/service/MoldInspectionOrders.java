package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldStandards.text;

/** 工单行候选。手机与桌面共用车间约束、工艺版本选择和首件当天防重规则。 */
@Service
public class MoldInspectionOrders {
    public static final String FIRST = "QC_FIRST_INSP";
    public static final String PATROL = "QC_LINE_PATROL";

    private final JdbcTemplate jdbc;
    private final ScheduleBoardService board;
    private final PanelPermissionService permissions;
    private final WoInspGateGuard gate;

    public MoldInspectionOrders(JdbcTemplate jdbc, ScheduleBoardService board,
                                PanelPermissionService permissions, WoInspGateGuard gate) {
        this.jdbc = jdbc;
        this.board = board;
        this.permissions = permissions;
        this.gate = gate;
    }

    public record Query(String panelCode, String keyword, LocalDate date, String workshop, String team,
                        int pageNo, int pageSize) {}

    public Map<String, Object> page(Query query, boolean onlyNewFirst) {
        boolean first = FIRST.equals(query.panelCode());
        if (!first && (!PATROL.equals(query.panelCode()) || onlyNewFirst)) {
            throw new IllegalArgumentException("不支持的检验面板");
        }
        permissions.requirePanelView(query.panelCode());
        LocalDate today = LocalDate.now();
        LocalDate day = first || query.date() == null ? today : query.date();
        if (day.isAfter(today)) throw new IllegalArgumentException("巡线日期不能晚于今天");
        String shop = scope(query.workshop());
        String team = text(query.team());
        int size = Math.clamp(query.pageSize(), 1, 200);
        long offset = (Math.max(1, query.pageNo()) - 1L) * size;
        var args = new ArrayList<Object>();
        args.add(day);
        StringBuilder from = new StringBuilder("""
                FROM dbo.plang p
                CROSS JOIN (SELECT CAST(? AS date) AS dt) d
                """);
        if (first) from.append(FIRST_DOCS);
        else from.append(MOLD_ACTIVITY);
        from.append(" CROSS APPLY (SELECT ").append(first ? "p.scx" : MOLD_LINE).append(" AS 生产线) ln")
                .append(SHOP).append(" WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ").append(PlangClose.notClosed("p"));
        if (first) {
            from.append(" AND ").append(PlangDone.notDone("p"));
            if (onlyNewFirst) from.append(" AND td.单据编号 IS NULL");
        } else {
            from.append(PATROL_SCOPE);
            args.add(ProcessShop.resolve("成型", ""));
            args.add(today);
        }
        if (!shop.isBlank()) {
            from.append(" AND ws.生产车间=?");
            args.add(shop);
        }
        if (!team.isEmpty()) {
            from.append(" AND p.lb=?");
            args.add(team);
        }
        String keyword = text(query.keyword());
        if (keyword.contains("#")) {
            from.append(" AND CONCAT(p.pl_no,N'#',p.pl_xc)=?");
            args.add(keyword);
        } else if (!keyword.isEmpty()) {
            from.append(" AND (CHARINDEX(?,p.pl_no)>0 OR CHARINDEX(?,p.dm)>0 OR CHARINDEX(?,p.mc)>0"
                    + " OR CHARINDEX(?,p.批次号)>0)");
            args.add(keyword);
            args.add(MoldStandards.baseCode(keyword).isEmpty() ? keyword : MoldStandards.baseCode(keyword));
            args.add(keyword);
            args.add(keyword);
        }
        Integer total = jdbc.queryForObject("SELECT COUNT(*) " + from, Integer.class, args.toArray());
        List<Map<String, Object>> rows = new ArrayList<>();
        if (total != null && total > offset) {
            args.add(offset);
            args.add(size);
            rows = jdbc.queryForList(ORDER_FIELDS + (first
                    ? "td.单据编号 AS 已有单号, prev.单据编号 AS 历史单号 "
                    : "N'' AS 已有单号, N'' AS 历史单号 ")
                    + from + " ORDER BY p.pl_no DESC,p.pl_xc,p.id OFFSET ? ROWS FETCH NEXT ? ROWS ONLY",
                    args.toArray());
            decorate(rows);
        }
        var result = new LinkedHashMap<String, Object>();
        if (first) {
            gate.decorate(FIRST, rows);
            result.put("gate", gate.meta(FIRST));
        }
        result.put("list", rows);
        result.put("totalSize", total == null ? 0 : total);
        return result;
    }

    private void decorate(List<Map<String, Object>> rows) {
        var products = rows.stream().map(r -> text(r.get("产品编码"))).distinct().toList();
        var source = MoldInspectionSource.loadPage(jdbc, products);
        for (var row : rows) {
            String product = text(row.get("产品编码"));
            String pinned = text(row.remove("绑定工艺"));
            var choice = MoldInspectionSource.choose(source, product, pinned);
            row.putAll(choice.selected().patrol(product));
            row.put("可选工艺", choice.alternatives(product));
            row.put("生产状态", PlangStatus.of(row));
            row.put("绑定工艺失效", !pinned.isEmpty() && choice.selected().number().isEmpty());
        }
    }

    String scope(String requested) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || text(auth.getName()).isEmpty()) throw new AccessDeniedException("请先登录");
        String own = text(board.workshopOf(auth.getName()));
        if (own.isEmpty()) return text(requested);
        if (!text(requested).isEmpty() && !own.equals(requested.trim())) {
            throw new AccessDeniedException("无权查看其他车间的生产工单");
        }
        return own;
    }

    private static final String ORDER_FIELDS = """
            SELECT p.id AS 行id, p.pl_no AS 工单号, p.pl_xc AS 工单行号,
                   ISNULL(p.dm,N'') AS 产品编码, ISNULL(p.mc,N'') AS 产品名称, ISNULL(p.gg,N'') AS 规格型号,
                   ISNULL(p.批次号,N'') AS 批次号, ISNULL(ln.生产线,N'') AS 生产线, ISNULL(ws.生产车间,N'') AS 生产车间,
                   ISNULL(p.lb,N'') AS 排产班组, ISNULL(p.pl_sl,0) AS 排产数量, ISNULL(p.rk_sl,0) AS 入库数量,
                   ISNULL(p.khdm,N'') AS 客户, ISNULL(p.完工状态,N'') AS 完工状态, N'N' AS 结案,
                   ISNULL(p.工艺路线,N'') AS 工艺路线, p.成型配方单号 AS 绑定工艺,
            """;

    static final String SHOP = """
             OUTER APPLY (SELECT TOP 1 pl.生产车间 FROM dbo.bs_prod_line pl
                          WHERE pl.生产线=ln.生产线 AND ISNULL(pl.asp_cancel,'N')<>'Y' ORDER BY pl.id DESC) ws
            """;

    private static final String ACTIVE_FIRST = """
            SELECT TOP 1 h.单据编号 FROM dbo.qc_first_insp_head h
            WHERE h.工单号=p.pl_no AND h.工单行号=p.pl_xc AND ISNULL(h.asp_cancel,'N')<>'Y'
            AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                            WHERE s.panel_code=N'QC_FIRST_INSP' AND s.doc_no=h.单据编号 AND s.canceled='Y')
            """;

    static final String FIRST_TODAY = " OUTER APPLY (" + ACTIVE_FIRST
            + " AND h.单据日期=d.dt ORDER BY h.id DESC) td ";
    private static final String FIRST_DOCS = FIRST_TODAY + " OUTER APPLY (" + ACTIVE_FIRST
            + " AND (h.单据日期<d.dt OR h.单据日期 IS NULL) ORDER BY h.单据日期 DESC,h.id DESC) prev ";

    // 按成型工序而非工单创建日。先看指定日的报工、手排，再看工序区间，老数据用工单日期区间。
    // 报工与 WorkOrderDayPlanService.actualByDate 同锚点，历史无 gd_id 时只匹配同批次的首行。
    private static final String MOLD_ACTIVITY = """
            OUTER APPLY (
                SELECT TOP 1 w.计划开工日期,w.计划完工日期,w.实际生产线,w.计划生产线,w.状态
                FROM dbo.wo_process_line w
                WHERE w.工单行id=p.id AND w.工序=N'成型' AND ISNULL(w.asp_cancel,'N')<>'Y'
                ORDER BY w.工序序,w.id
            ) op
            OUTER APPLY (
                SELECT SUM(m.计划数量) AS dayQty,MAX(NULLIF(m.生产线,N'')) AS 生产线
                FROM dbo.wo_day_plan m WHERE m.工单行id=p.id AND m.工序=N'成型'
                AND m.计划日期=d.dt AND m.asp_cancel='N'
            ) manual
            OUTER APPLY (
                SELECT TOP 1 1 AS reported, NULLIF(s.scx,N'') AS 生产线
                FROM dbo.scjl s LEFT JOIN dbo.plang_pc pc ON pc.id=s.gd_id
                WHERE s.gldh=p.pl_no AND s.gxdm=N'成型' AND s.wgzt='Y' AND ISNULL(s.asp_cancel,'N')<>'Y'
                AND CAST(COALESCE(s.sc_date,s.wgsj,s.asp_time1) AS date)=d.dt
                AND (pc.plang_id=p.id OR (ISNULL(s.gd_id,0)=0 AND p.id=(
                    SELECT TOP 1 p2.id FROM dbo.plang p2 WHERE p2.pl_no=s.gldh
                    AND ISNULL(p2.批次号,N'')=ISNULL(s.批次号,N'') AND ISNULL(p2.asp_cancel,'N')<>'Y' ORDER BY p2.id
                )))
                ORDER BY s.id DESC
            ) actual
            CROSS APPLY (SELECT COALESCE(actual.生产线,NULLIF(op.实际生产线,N''),
                          manual.生产线,NULLIF(op.计划生产线,N'')) AS 生产线) mold
            """;

    // 工单可能已流转到组装。优先用巡线当日的成型报工线，缺少成型工序线才取工单线。
    private static final String MOLD_LINE = "COALESCE(mold.生产线,p.scx)";
    // 有车间归属时只认成型。历史产线档案缺失时，须有明确的成型工序线、报工或当前工序，
    // 不能仅凭工单在计划期内且当前工序为空就把组装、切炭等工单列进来。
    // 日排产会把逾期未完成量摊到今天，仅已落实且未结束的成型任务延续，不把已转切炭、组装的行算进来。
    private static final String PATROL_SCOPE = """
             AND (ws.生产车间=? OR (NULLIF(ws.生产车间,N'') IS NULL
                  AND (mold.生产线 IS NOT NULL OR actual.reported=1 OR p.当前工序=N'成型')))
             AND (actual.reported=1 OR (
                NULLIF(ln.生产线,N'') IS NOT NULL AND (p.完工时间 IS NULL OR CAST(p.完工时间 AS date)>=d.dt)
                AND (manual.dayQty>0 OR (manual.dayQty IS NULL AND
                    (op.计划开工日期 IS NOT NULL OR ISNULL(p.当前工序,N'') IN (N'成型',N''))
                    AND CAST(COALESCE(op.计划开工日期,p.st_date) AS date)<=d.dt
                    AND (CAST(COALESCE(op.计划完工日期,p.cp_date,d.dt) AS date)>=d.dt
                        OR (d.dt=CAST(? AS date) AND p.完工时间 IS NULL
                            AND (op.状态=N'已落实' OR (op.状态 IS NULL AND p.当前工序=N'成型'))))
                ))
             ))
            """;
}
