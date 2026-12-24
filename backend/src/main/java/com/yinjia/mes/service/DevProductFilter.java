package com.yinjia.mes.service;

import java.util.List;

/** 仅用于研发文件选择产品。与 assignsOf 一致，重复分发取当前面板最后一条有效记录。 */
final class DevProductFilter {
    private DevProductFilter() {}

    static void append(StringBuilder sql, List<Object> args, String column,
                       String panel, String login, boolean admin) {
        if (!DevTaskService.isDevFilePanel(panel) || login == null || login.isBlank()) {
            sql.append(" AND 1=0");
            return;
        }
        String ownerPanel = DevTaskService.fileOwnerPanelOf(panel);
        String code = "LTRIM(RTRIM(t.[" + column + "]))";
        // 单据可能带 -tb 后缀，任务表按原始产品编号分发。
        String base = "CASE WHEN LOWER(RIGHT(" + code + ",3)) = N'-tb' THEN RTRIM(LEFT("
                + code + ",LEN(" + code + ")-3)) ELSE " + code + " END";
        sql.append(" AND EXISTS (SELECT 1 FROM (SELECT TOP 1 d.负责人 FROM rd_dev_task d")
                .append(" WHERE d.产品编号 = ").append(base)
                .append(" AND LEN(d.产品编号)>0 AND d.目标面板=? AND ISNULL(d.asp_cancel,'N')<>'Y'")
                .append(" ORDER BY d.id DESC) task WHERE LEN(task.负责人)>0");
        args.add(ownerPanel);
        if (!admin) {
            sql.append(" AND (task.负责人=?");
            args.add(login);
            // 规格书新引用还允许产品总负责人。已有单据的二级分配仍由保存门禁处理。
            if ("RD_SPEC_DOC".equals(ownerPanel)) {
                sql.append(" OR ?=(SELECT TOP 1 s.负责人 FROM rd_dev_task s WHERE s.产品编号=")
                        .append(base).append(" AND s.负责人 IS NOT NULL AND ISNULL(s.asp_cancel,'N')<>'Y' ORDER BY s.id)");
                args.add(login);
            }
            sql.append(")");
        }
        sql.append(")");
    }
}
