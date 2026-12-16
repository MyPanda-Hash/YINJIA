package com.yinjia.mes.service;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 按产品编号精确取可用组装清单。多版本保留给研发人员确认，不按模糊搜索结果猜版本。 */
@Service
public class RdAssemblyService {
    private final JdbcTemplate jdbc;

    public RdAssemblyService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Object> byProduct(String code) {
        // 组装、启用和作废判定与 WorkOrderBomService.standardBoms 一致。
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT b.单据编号, b.版本号, b.默认BOM, b.产品名称, b.子件编码,
                       COALESCE(NULLIF(b.子件名称,N''), inv.存货名称, N'') AS 子件名称,
                       COALESCE(NULLIF(b.子件规格,N''), inv.规格型号, N'') AS 子件规格,
                       b.标准用量
                FROM dbo.bs_asm_bom b
                OUTER APPLY (
                    SELECT TOP 1 i.存货名称, i.规格型号 FROM dbo.bs_inv i
                    WHERE i.存货编码=b.子件编码 AND ISNULL(i.asp_cancel,'N')<>'Y' ORDER BY i.id
                ) inv
                WHERE b.产品编码=? AND b.工序=N'组装' AND ISNULL(b.asp_cancel,'N')<>'Y'
                  AND ISNULL(b.状态,N'启用')<>N'停用' AND ISNULL(b.子件编码,N'')<>N''
                  AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM'
                                  AND s.doc_no=b.单据编号 AND s.canceled='Y')
                ORDER BY b.版本号 DESC, b.单据编号 DESC, ISNULL(b.行序,999), b.id
                """, code);
        // 新开发产品可能仅有商品档案；清单没有产品名称时才用档案兜底。
        String name = "";
        if (rows.isEmpty() || rows.stream().anyMatch(row -> row.get("产品名称") == null
                || row.get("产品名称").toString().isBlank())) {
            name = jdbc.queryForObject("""
                    SELECT CASE WHEN COUNT(DISTINCT 存货名称)=1 THEN MAX(存货名称) ELSE N'' END FROM dbo.bs_inv
                    WHERE 存货编码=? AND ISNULL(asp_cancel,'N')<>'Y'
                    """, String.class, code);
        }
        return Map.of("产品名称", name, "明细", rows);
    }
}
