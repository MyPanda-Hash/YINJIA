package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

import static com.yinjia.mes.service.MixData.trim;

/** 同批多框共用码，只能归属到碳棒批次，不能据此推断某一框或某一锅。 */
public record WorkReportFrame(String qr, String batch, String mix, String order, int line, long rowId, String product) {
    private static final String INVALID = "灌料框标无效或工单行已变更，请重新扫码";

    public static WorkReportFrame lookup(JdbcTemplate jdbc, String qr) {
        return resolve(jdbc, trim(qr), false);
    }

    private static WorkReportFrame resolve(JdbcTemplate jdbc, String qr, boolean posting) {
        if (qr.length() > 200 || !qr.matches("[^|]+\\|[0-9]{8}-[0-9]{2,}"))
            throw new IllegalArgumentException("请扫描有效的灌料框标");
        // 先按唯一批次查找，再核对实际出过的完整码。提交时保留读锁直到报工事务结束。
        String hold = posting ? "WITH (REPEATABLEREAD)" : "";
        var rows = jdbc.queryForList("""
                SELECT TOP 2 b.工单号,b.工单行号,b.产品编码,b.批次号,b.配料批次号,p.id AS 行ID,p.dm AS 现产品
                FROM dbo.wo_carb_batch b %s
                JOIN dbo.plang p %s ON p.pl_no=b.工单号 AND p.pl_xc=b.工单行号
                WHERE b.批次号=? AND b.asp_cancel='N' AND ISNULL(p.asp_cancel,'N')<>'Y'
                  AND EXISTS (SELECT 1 FROM dbo.wo_frame_label f %s
                              WHERE f.批次号=b.批次号 AND f.二维码内容=? AND f.asp_cancel='N')
                """.formatted(hold, posting ? "WITH (UPDLOCK,ROWLOCK)" : "", hold),
                qr.substring(qr.indexOf('|') + 1), qr);
        if (rows.size() != 1) throw new IllegalArgumentException(INVALID);
        var row = rows.getFirst();
        String batch = trim(row.get("批次号")), product = trim(row.get("产品编码"));
        int line = ((Number) row.get("工单行号")).intValue();
        if (line <= 0 || !qr.equals(product + "|" + batch) || !product.equals(trim(row.get("现产品"))))
            throw new IllegalArgumentException(INVALID);
        return new WorkReportFrame(qr, batch, trim(row.get("配料批次号")), trim(row.get("工单号")), line,
                ((Number) row.get("行ID")).longValue(), product);
    }

    public void attach(Map<String,Object> context) {
        if (!(context.get("工单") instanceof Map<?,?> head) || !(head.get("id") instanceof Number id)
                || id.longValue() != rowId || !product.equals(trim(head.get("物料编码"))))
            throw new IllegalArgumentException(INVALID);
        context.put("框标码", qr);
        context.put("碳棒批次", batch);
        context.put("配料批次号", mix);
    }

    /** 先按原码校验幂等回执，仅新报工在锁内复查。工单批次号仍由原有链路处理。 */
    static WorkReportFrame bind(JdbcTemplate jdbc, Map<String,Object> detail) {
        if (!detail.containsKey("框标码")) return null;
        var frame = resolve(jdbc, trim(detail.get("框标码")), true);
        if (!frame.order.equals(trim(detail.get("工单号")))
                || !Integer.toString(frame.line).equals(trim(detail.get("工单行号"))))
            throw new IllegalArgumentException("灌料框标与报工工单行不符，请重新扫码");
        return frame;
    }
}
