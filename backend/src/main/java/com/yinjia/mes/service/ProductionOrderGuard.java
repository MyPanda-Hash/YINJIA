package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

/** 生产作业按有效工单行判定。历史查看、清除暂存、结掉未发申请和退料不要求工单仍在生产。 */
public final class ProductionOrderGuard {
    private ProductionOrderGuard() {}

    /** 同一表达式用于手机开单列表和实际写入。外层工单表别名为 p。 */
    public static String restrictionSql() {
        return "CASE WHEN " + PlangClose.closed("p") + " THEN N'已结案'"
                + " WHEN ISNULL(p.pl_sl,0)<=0 OR NULLIF(LTRIM(RTRIM(p.scx)),N'') IS NULL"
                + " OR NOT EXISTS (SELECT 1 FROM dbo.plang_pc pc WHERE pc.plang_id=p.id"
                + " AND pc.pl_no=p.pl_no AND ISNULL(pc.asp_cancel,'N')<>'Y'"
                + " AND NULLIF(LTRIM(RTRIM(pc.scx)),N'') IS NOT NULL)"
                + " THEN N'未排产' ELSE N'' END";
    }

    /** 与 PlangStatus 的完工口径一致。只限制新增请领，保留已提交申请的仓库作业。 */
    public static String requestRestrictionSql() {
        return "CASE WHEN " + PlangDone.done("p")
                + " OR (p.pl_sl>0 AND p.rk_sl>=p.pl_sl) THEN N'生产完工' ELSE "
                + restrictionSql() + " END";
    }

    /** 写入方在事务内先锁工单行，再锁申请或混料单，避免校验后被撤排或结案。 */
    public static void requireActive(JdbcTemplate jdbc, String wo, int line) {
        requireActive(jdbc,wo,line,false);
    }

    /** 仅限制新增申请、手工重开，已提交的轮次仍可继续发料。 */
    public static void requireCanRequest(JdbcTemplate jdbc, String wo, int line) {
        requireActive(jdbc,wo,line,true);
    }

    private static void requireActive(JdbcTemplate jdbc, String wo, int line, boolean newRequest) {
        var rows = jdbc.queryForList("SELECT " + (newRequest ? requestRestrictionSql() : restrictionSql())
                + " AS 生产限制 FROM dbo.plang p WITH (UPDLOCK, ROWLOCK)"
                + " WHERE p.pl_no=? AND p.pl_xc=? AND ISNULL(p.asp_cancel,'N')<>'Y'", wo, line);
        if (rows.size() != 1) throw new IllegalStateException("工单行不存在或不唯一，请刷新后重试");
        String reason = (String) rows.getFirst().get("生产限制");
        if (reason == null || !reason.isEmpty())
            throw new IllegalStateException("工单 " + wo + " 第 " + line + " 行"
                    + (reason == null ? "状态不明确" : reason) + "，不能继续生产作业");
    }
}
