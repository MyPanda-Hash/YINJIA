package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 一条检验记录计一次。直接按现有来料/自制明细视图汇总，沿用各自权限，不混算不同物料单位。 */
@Service
public class QcMaterialSummary {
    private final JdbcTemplate jdbc;
    private final PanelPermissionService permissions;

    public QcMaterialSummary(JdbcTemplate jdbc, PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.permissions = permissions;
    }

    public List<Map<String, Object>> list(String panelCode, LocalDate start, LocalDate end) {
        String view = switch (panelCode) {
            case "QC_INSP_REC_DETAIL" -> "dbo.v_qc_insp_rec_detail";
            case "QC_SELF_INSP_REC_DETAIL" -> "dbo.v_qc_self_insp_rec_detail";
            default -> throw new IllegalArgumentException("请选择来料或自制检验明细表");
        };
        // 两张汇总各自跟随明细菜单，不能用同模块参照的读取权限查看另一类检验结果。
        permissions.requireAnyPerm(panelCode, "查看检验数据汇总", "view");
        if (start != null && end != null && start.isAfter(end)) {
            throw new IllegalArgumentException("开始日期不能晚于结束日期");
        }
        var args = new ArrayList<String>();
        var sql = new StringBuilder("""
                SELECT 物料编码,物料名称,COUNT(*) AS 记录数,
                       SUM(CASE WHEN 检验状态=N'已完成检验' THEN 1 ELSE 0 END) AS 已完成检验,
                       SUM(CASE WHEN 检验状态=N'已完成检验' AND 是否合格 IN (N'合格',N'是') THEN 1 ELSE 0 END) AS 合格,
                       SUM(CASE WHEN 检验状态=N'已完成检验' AND 是否合格 IN (N'不合格',N'否') THEN 1 ELSE 0 END) AS 不合格
                FROM """).append(' ').append(view).append(" WHERE ISNULL(asp_cancel,'N')<>'Y'");
        // 两个视图的单据日期分别可能是日期或 ISO 文本。
        if (start != null) {
            sql.append(" AND CONVERT(nvarchar(10),单据日期,23)>=?");
            args.add(start.toString());
        }
        if (end != null) {
            sql.append(" AND NULLIF(CONVERT(nvarchar(10),单据日期,23),'')<=?");
            args.add(end.toString());
        }
        sql.append(" GROUP BY 物料编码,物料名称 ORDER BY 记录数 DESC,物料编码,物料名称");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }
}
