package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.*;

import static com.yinjia.mes.service.WoPickDemandService.revision;

/** 唯一进度口径。仓库提交的草稿即算已发，弃审不释放，作废或删除后按剩余有效行重算。 */
@Component
final class OtherPickQueries {
    private final JdbcTemplate db;

    OtherPickQueries(JdbcTemplate db) { this.db = db; }

    private static final String ACTIVE = """
            WITH active AS (
                SELECT r.申请id,r.出库单号
                FROM dbo.wo_other_pick_issue r
                JOIN dbo.bd_other_out h ON h.单据编号=r.出库单号
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code='OTHER_OUT' AND s.doc_no=r.出库单号
                WHERE r.asp_cancel=N'N' AND ISNULL(h.asp_cancel,N'N')<>N'Y' AND ISNULL(s.canceled,'N')<>'Y'
            )
            """;

    private static final String BALANCES = ACTIVE + """
            , totals AS (
                SELECT a.申请id,l.存货编码,CAST(SUM(CAST(l.数量 AS decimal(18,4))) AS decimal(18,4)) 已发数量
                FROM active a JOIN dbo.bl_other_out l ON l.单据编号=a.出库单号
                WHERE ISNULL(l.asp_cancel,N'N')<>N'Y'
                GROUP BY a.申请id,l.存货编码
            ), balances AS (
                SELECT b.id,b.申请id,b.物料编码,b.物料名称,b.规格型号,b.计量单位,
                       b.申请数量,b.撤回数量,ISNULL(t.已发数量,0) 已发数量,
                       CASE WHEN b.申请数量>b.撤回数量+ISNULL(t.已发数量,0)
                            THEN b.申请数量-b.撤回数量-ISNULL(t.已发数量,0) ELSE 0 END 待发数量
                FROM dbo.bl_other_pick b LEFT JOIN totals t ON t.申请id=b.申请id AND t.存货编码=b.物料编码
                WHERE b.asp_cancel=N'N'
            )
            """;
    private static final String HEAD = """
            SELECT h.id,h.申请单号,h.申请人,h.部门,h.版本,CONVERT(varchar(19),h.asp_time1,120) 申请时间
            FROM dbo.bd_other_pick h
            """;

    Map<String,Object> list(String owner, boolean pending, int page, String keyword, String material) {
        var params = new ArrayList<Object>();
        String where = " WHERE h.asp_cancel=N'N'";
        if (owner != null) {
            where += " AND h.asp_user1=?";
            params.add(owner);
        }
        if (pending) {
            // 扫码须在同一行同时满足编码和余量，再按申请分页；选中后仍需要整张单的明细和版本。
            where += " AND EXISTS (SELECT 1 FROM balances b WHERE b.申请id=h.id AND b.待发数量>0";
            if (material != null) {
                where += " AND b.物料编码=?";
                params.add(material);
            }
            where += ")";
        }
        if (!keyword.isBlank()) {
            where += """
                     AND (CHARINDEX(?,h.申请单号)>0 OR CHARINDEX(?,h.申请人)>0 OR CHARINDEX(?,h.部门)>0
                       OR EXISTS (SELECT 1 FROM dbo.bl_other_pick x WHERE x.申请id=h.id AND x.asp_cancel=N'N'
                                  AND (CHARINDEX(?,x.物料编码)>0 OR CHARINDEX(?,x.物料名称)>0)))
                    """;
            params.addAll(Collections.nCopies(5, keyword.trim()));
        }
        int total = db.queryForObject(BALANCES+"SELECT COUNT(*) FROM dbo.bd_other_pick h"+where,
                Integer.class, params.toArray());
        if (total == 0) return Map.of("列表", List.of(), "总数", 0);
        params.add(Math.max(0L,(long)page-1)*10);
        var heads = db.queryForList(BALANCES+HEAD+where+
                " ORDER BY ISNULL(h.asp_time2,h.asp_time1) DESC,h.id DESC OFFSET ? ROWS FETCH NEXT 10 ROWS ONLY",
                params.toArray());
        populate(heads);
        return Map.of("列表",heads,"总数",total);
    }

    Map<String,Object> read(long id) {
        var heads = db.queryForList(HEAD+" WHERE h.id=? AND h.asp_cancel=N'N'", id);
        if (heads.isEmpty()) throw new IllegalArgumentException("未找到其他领料申请");
        populate(heads);
        return heads.getFirst();
    }

    /** 发料和申请人改量先串行锁单。锁外读到的进度只能作显示和乐观版本核对。 */
    void lock(long id, String owner) {
        var accounts = db.queryForList("""
                SELECT asp_user1 FROM dbo.bd_other_pick WITH (UPDLOCK,ROWLOCK)
                WHERE id=? AND asp_cancel=N'N'
                """, String.class, id);
        if (accounts.isEmpty() || (owner != null && !owner.equals(accounts.getFirst())))
            throw new IllegalArgumentException("未找到其他领料申请");
    }

    private void populate(List<Map<String,Object>> heads) {
        if (heads.isEmpty()) return;
        var ids = heads.stream().map(h -> h.get("id")).toArray();
        String filter = " WHERE 申请id IN (" + String.join(",", Collections.nCopies(ids.length, "?")) + ")";
        var items = db.queryForList(BALANCES+"SELECT * FROM balances"+filter+" ORDER BY id", ids);
        var issues = db.queryForList(ACTIVE+"SELECT 申请id,出库单号 FROM active"+filter+" ORDER BY 出库单号", ids);
        for (var h : heads) {
            var lines = items.stream().filter(l -> h.get("id").equals(l.get("申请id"))).toList();
            var numbers = issues.stream().filter(l -> h.get("id").equals(l.get("申请id")))
                    .map(l -> l.get("出库单号")).toList();
            h.put("明细",lines);
            h.put("出库单号",numbers);
            // 桌面端作废或改量不会写申请表，也必须使手机旧版本失效。
            h.put("版本",revision(h.get("id"),h.get("版本"),lines,numbers));
        }
    }
}
