package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;

/** 产品文件矩阵的请求内快照。批量传行号和编号，由 SQL Server 按原列排序规则匹配。 */
final class ProductDocBoard {
    // 每行三个参数，给 SQL Server 2100 参数上限留余量。
    private static final int PAGE = 600;
    private final Map<String, Map<String, Hit>> files = new HashMap<>();
    private final Map<String, Map<String, Object>> details = new HashMap<>();

    record Hit(int level, long id, String no) {
        static final Hit EMPTY = new Hit(0, 0, "");
        // 同一产品的多个炭棒可能跨批，按原 TOP 1 排序再合并。
        static Hit better(Hit a, Hit b) {
            return b.level > a.level || b.level == a.level && b.id > a.id ? b : a;
        }
    }

    ProductDocBoard(JdbcTemplate jdbc, List<Map<String, Object>> tasks, Map<String, String[]> panels) {
        if (tasks.isEmpty()) return;
        var codes = tasks.stream().map(t -> t.get("产品编号").toString()).toList();
        for (var entry : panels.entrySet()) {
            files.put(entry.getKey(), fileHits(jdbc, entry.getKey(), entry.getValue(), codes));
        }
        for (int start = 0; start < codes.size(); start += PAGE) {
            readDetails(jdbc, codes.subList(start, Math.min(codes.size(), start + PAGE)));
        }
    }

    // 角标只查本人有权查看且被分配的面板，沿用单品的产品编号和炭棒唯一归属规则。
    static Map<String, Hit> fileHits(JdbcTemplate jdbc, String panel, String[] meta, List<String> codes) {
        var rods = "RD_MOLD_PROC".equals(panel) ? MoldRodCodes.forProducts(jdbc, codes) : null;
        Map<String, Hit> hits = new HashMap<>();
        var args = new ArrayList<Object>();
        for (int i = 0; i < codes.size(); i++) {
            String code = codes.get(i);
            var forms = rods != null ? rods.get(code) : DevTaskService.productCodeForms(code);
            for (String form : forms) {
                args.add(i);
                args.add(form);
                if (args.size() == PAGE * 2) {
                    readFiles(jdbc, panel, meta, codes, args, hits);
                    args.clear();
                }
            }
        }
        if (!args.isEmpty()) readFiles(jdbc, panel, meta, codes, args, hits);
        return hits;
    }

    Hit best(String product, String mainPanel) {
        Hit best = Hit.EMPTY;
        for (String panel : DevTaskService.panelsOfFile(mainPanel)) {
            Hit hit = files.getOrDefault(panel, Map.of()).getOrDefault(product, Hit.EMPTY);
            if (hit.level > best.level || hit.level == best.level && best.no.isBlank()) best = hit;
        }
        return best;
    }

    private static void readFiles(JdbcTemplate jdbc, String panel, String[] meta, List<String> codes,
                                  List<Object> args, Map<String, Hit> hits) {
        // 表名、列名只取自 DevTaskService 固定面板清单。编号全部绑定参数。
        String values = String.join(",", Collections.nCopies(args.size() / 2, "(?,?)"));
        String sql = """
                WITH ranked AS (
                    SELECT p.idx, h.id, h.单据编号 AS docNo, r.lvl,
                           ROW_NUMBER() OVER (PARTITION BY p.idx ORDER BY r.lvl DESC, h.id DESC) AS rn
                    FROM (VALUES %s) p(idx,code)
                    JOIN %s h ON h.[%s]=p.code
                    LEFT JOIN yj_doc_status s ON s.panel_code=? AND s.doc_no=h.单据编号
                    CROSS APPLY (VALUES (CASE WHEN s.archived='Y' THEN 3 WHEN s.pending='Y' THEN 2 ELSE 1 END)) r(lvl)
                    WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                )
                SELECT idx,id,docNo,lvl FROM ranked WHERE rn=1
                """.formatted(values, meta[0], meta[1]);
        args.add(panel);
        for (var row : jdbc.queryForList(sql, args.toArray())) {
            String code = codes.get(((Number) row.get("idx")).intValue());
            hits.merge(code, new Hit(((Number) row.get("lvl")).intValue(),
                    ((Number) row.get("id")).longValue(), Objects.toString(row.get("docNo"), "")), Hit::better);
        }
    }

    // 规格书责任人优先，其次取首个任务负责人，再用产品责任人匹配启用账号。
    // 列表只读，不触发 supervisorOf 的懒回填。批准按单号倒序，编辑人按产品信息表 id 倒序。
    private void readDetails(JdbcTemplate jdbc, List<String> codes) {
        var args = new ArrayList<Object>();
        for (int i = 0; i < codes.size(); i++) {
            args.add(i);
            args.add(codes.get(i));
            args.add(DevTaskService.baseProductCode(codes.get(i)));
        }
        String sql = """
                SELECT p.idx, info.editor, info.creator, creatorUser.real_name AS creatorName,
                       ownerUser.real_name AS ownerName, spec.批准日期 AS approved
                FROM (VALUES %s) p(idx,code,baseCode)
                OUTER APPLY (SELECT TOP 1 ISNULL(h.编辑人,N'') AS editor, ISNULL(h.asp_user1,N'') AS creator
                    FROM rd_prod_info_head h WHERE ISNULL(h.asp_cancel,'N')<>'Y'
                    AND LTRIM(RTRIM(h.产品编号))=LTRIM(RTRIM(p.code)) ORDER BY h.id DESC) info
                OUTER APPLY (SELECT TOP 1 批准日期 FROM rd_spec_doc_head WHERE 产品编号=p.code
                    AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 单据编号 DESC) spec
                OUTER APPLY (SELECT TOP 1 负责人 FROM rd_dev_task WHERE 产品编号=p.code AND 目标面板='RD_SPEC_DOC'
                    AND ISNULL(asp_cancel,'N')<>'Y' AND 负责人 IS NOT NULL ORDER BY id DESC) task
                OUTER APPLY (SELECT TOP 1 负责人 FROM rd_dev_task WHERE 产品编号=p.baseCode
                    AND ISNULL(asp_cancel,'N')<>'Y' AND 负责人 IS NOT NULL ORDER BY id) firstTask
                OUTER APPLY (SELECT TOP 1 责任人 FROM rd_prod_info_head WHERE 产品编号=p.baseCode
                    AND ISNULL(asp_cancel,'N')<>'Y' AND 责任人 IS NOT NULL ORDER BY id DESC) supervisor
                OUTER APPLY (SELECT TOP 1 username FROM yj_user WHERE real_name=NULLIF(LTRIM(RTRIM(supervisor.责任人)),N'')
                    AND ISNULL(enabled,'1')='1' ORDER BY id) fallbackUser
                LEFT JOIN yj_user ownerUser ON ownerUser.username=COALESCE(NULLIF(task.负责人,N''),
                    LTRIM(RTRIM(firstTask.负责人)),fallbackUser.username)
                LEFT JOIN yj_user creatorUser ON creatorUser.username=LTRIM(RTRIM(info.creator))
                """.formatted(String.join(",", Collections.nCopies(codes.size(), "(?,?,?)")));
        for (var row : jdbc.queryForList(sql, args.toArray())) {
            details.put(codes.get(((Number) row.get("idx")).intValue()), row);
        }
    }

    void fill(String code, Map<String, Object> row) {
        var detail = details.get(code);
        row.put("产品负责人", Objects.toString(detail.get("ownerName"), ""));
        row.put("批准日期", Objects.toString(detail.get("approved"), "").trim());
        row.put("填写人", filler(detail));
    }

    static String filler(Map<String, Object> row) {
        String editor = Objects.toString(row.get("editor"), "").trim();
        if (!editor.isEmpty()) return editor;
        String acc = Objects.toString(row.get("creator"), "").trim();
        String name = Objects.toString(row.get("creatorName"), "");
        return name.isBlank() ? acc : name;
    }
}
