package com.yinjia.mes.service;

/** 手机仓库收货的来源范围。仅用于收货页面，不改变原单或审批流的业务范围。 */
final class MobileReceiptOrigin {
    private MobileReceiptOrigin() {}

    // 只有手机生产退料提交会写这本台账。其他退料与生产退料共表，不能凭单号前缀判断。
    static final String RETURN = """
            EXISTS (SELECT 1 FROM dbo.wo_pick_return t
                    WHERE t.退料单号=h.单据编号 AND t.工单号=h.加工单号 AND t.工单行号=h.工单行号
                      AND ISNULL(t.asp_cancel,'N')<>'Y' AND NULLIF(t.领料单号,N'') IS NOT NULL)
            """;

    // 弃审清空 wgzt 和完工时间，保留 jc_no。首次报工只证明生单来源，不能再为任何批次提供实收依据。
    static final String REPORTS = """
            WITH origins AS (
                SELECT s.报工单号,p.pl_no,p.pl_xc,s.gxdm,p.dm,
                       CASE WHEN s.wgzt='Y' AND ISNULL(s.asp_cancel,'N')<>'Y'
                            AND ISNULL(d.canceled,'N')<>'Y' THEN 1 ELSE 0 END AS approved,
                       s.jc_no,
                       CONVERT(varchar(8),COALESCE(s.wgsj,s.sc_date),112) AS batch
                FROM dbo.scjl s JOIN dbo.plang p ON p.pl_no=s.gldh AND ISNULL(p.asp_cancel,'N')<>'Y'
                LEFT JOIN dbo.yj_doc_status d ON d.panel_code='WO_REPORT' AND d.doc_no=s.报工单号
                WHERE %s
            )
            """.formatted(WoReportService.ON_ROW);

    // 优先核对生单关联。未记录触发单号的老草稿还要核对原始生单标记和每批产品的实际报工。
    static final String FINISH = """
            ISNULL(h.外部单据号,N'')=N'' AND EXISTS (
                SELECT 1 FROM origins origin
                LEFT JOIN dbo.form_flow_link l ON l.target_panel_code='FINISH_IN' AND l.target_form_no=h.单据编号
                WHERE origin.pl_no=h.加工单号 AND origin.pl_xc=h.工单行号
                  AND (l.id IS NULL OR (l.source_panel_code='WO_FINISH' AND l.link_status='ACTIVE'
                      AND l.source_form_no=h.加工单号 AND l.source_line_key=CONCAT(h.加工单号,N'#',h.工单行号)))
                  AND ((l.source_detail_key=origin.报工单号
                        AND (origin.approved=1 OR NULLIF(origin.jc_no,N'') IS NOT NULL))
                      OR (l.source_detail_key IS NULL AND origin.approved=1
                      AND CHARINDEX(CONCAT(N'由报工自动生成(最后一道工序 ',origin.gxdm,N' 按完工日分批);'),h.备注)=1))
                  AND EXISTS (SELECT 1 FROM dbo.bl_finish_in i WHERE i.单据编号=h.单据编号
                              AND ISNULL(i.asp_cancel,'N')<>'Y')
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.bl_finish_in i
                      WHERE i.单据编号=h.单据编号 AND ISNULL(i.asp_cancel,'N')<>'Y'
                        AND NOT EXISTS (
                            SELECT 1 FROM origins b
                            WHERE b.approved=1 AND b.pl_no=origin.pl_no AND b.pl_xc=origin.pl_xc AND b.gxdm=origin.gxdm
                              AND b.batch=i.批号 AND b.dm=i.产品编码
                        )
                  )
            )
            """;
}
