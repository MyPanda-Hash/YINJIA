package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 手机扫码 · **自制料制程拍照录入**的取数(2026-12-05,新增)。
 *
 * <h3>用户口径(原话)</h3>
 * 「自制料制成拍照录入:和已有开放的开发模板里的一样,现在客户需要选择比如多个子批次号可以按顺序拍照
 *  (需要在电脑上新增并且已经保存,登录手机后才可以看到,一个子批次号有正反两面要照,然后再到下一个。
 *  并且要方便拍错修改)。」
 *
 * <h3>为什么这里只做"取数",不做上传</h3>
 * 「和已有开放的开发模板里的一样」指的正是「手机扫码 · 实验室记录手机登记」
 * ({@code views/mobile/MobileLabRecord.vue} + {@code business/labMobile.js})那套:
 * <ul>
 *   <li>数据**就是电脑端同一张单**({@code RD_SELFMADE} 面板的 {@code rd_selfmade_head/detail}),
 *       不另建表、不做同步链 —— 手机存的东西电脑端同一面板里直接看到;</li>
 *   <li>照片由 {@link SelfmadePhotoFiles} 单独处理，复用附件存储和既有锚点，
 *       只回填同一单号下这一行的这一面。</li>
 *   <li>所以本类只负责两件事:① 列出「电脑上新增并且已经保存」的单据;② 给出每张单的子批次行
 *       与两面的照片现状(哪一面还没拍、能不能重拍)。</li>
 * </ul>
 *
 * <p>「一个子批次号有正反两面」落在 {@code rd_selfmade_detail} 的两个附件列
 * {@code 正面照片} / {@code 反面照片}(见 {@code tools/migrate-semi-print-pick-selfmade-photo-20261205.sql})。
 */
@Service
public class SelfmadePhotoService {

    /** 面板码(与 {@code yj_panel.panel_code} 一致;手机端不给它另开页面码 —— 它就是那张单本身) */
    public static final String PANEL = "RD_SELFMADE";

    /** 两个附件列(也是 {@code yj_field.label}、附件锚点的基础键) */
    public static final String FACE_FRONT = "正面照片";
    public static final String FACE_BACK = "反面照片";

    private final JdbcTemplate jdbc;

    public SelfmadePhotoService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 与电脑端制程记录查询一样，单据必须有有效明细。保存标记只描述单头，
     * 历史换号或删行后可能仍为 Y，不能据此判定可拍照。
     * 至少录入一个子批次才列出，已拍过照片的有效明细保留，方便查看和重拍。
     * 在 TOP 200 之前过滤，避免空单挤掉正常单据。已保存字段继续供旧版客户端读取。
     *
     * @param keyword 可选:单据编号 / 材料名 / 主批次 片段
     * @return [{单据编号, 单据日期, 材料名, 主批次, 录入人, 行数, 完成行数, 已拍数, 总照片数,
     *          已保存, 已填子批次行数, 状态}]
     */
    public List<Map<String, Object>> docs(String keyword) {
        String kw = trim(keyword);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 200 h.单据编号, CONVERT(nvarchar(10), h.单据日期, 23) AS 单据日期,"
                        + " ISNULL(h.材料名,N'') AS 材料名, ISNULL(h.主批次,N'') AS 主批次,"
                        + " ISNULL(h.录入人,N'') AS 录入人,"
                        + " COUNT(d.id) AS 行数,"
                        + " SUM(CASE WHEN ISNULL(d.正面照片,N'') <> N'' THEN 1 ELSE 0 END) AS 正面行数,"
                        + " SUM(CASE WHEN ISNULL(d.反面照片,N'') <> N'' THEN 1 ELSE 0 END) AS 反面行数,"
                        + " SUM(CASE WHEN ISNULL(d.正面照片,N'') <> N'' AND ISNULL(d.反面照片,N'') <> N''"
                        + "          THEN 1 ELSE 0 END) AS 完成行数,"
                        + " SUM(CASE WHEN LTRIM(RTRIM(ISNULL(d.子批次,N''))) <> N'' THEN 1 ELSE 0 END) AS 已填子批次行数,"
                        + " CASE WHEN EXISTS (SELECT 1 FROM dbo.yj_doc_status s"
                        + "                    WHERE s.panel_code = ? AND s.doc_no = h.单据编号 AND s.saved = 'Y')"
                        + "      THEN 1 ELSE 0 END AS 已保存"
                        + " FROM dbo.rd_selfmade_head h"
                        + " JOIN dbo.rd_selfmade_detail d ON d.单据编号 = h.单据编号"
                        + "   AND ISNULL(d.asp_cancel,'N') <> 'Y'"
                        + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'" + SelfmadeRowService.ACTIVE_DOC);
        List<Object> args = new ArrayList<>();
        args.add(PANEL);
        if (!kw.isEmpty()) {
            sql.append(" AND (h.单据编号 LIKE ? OR h.材料名 LIKE ? OR h.主批次 LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append(" GROUP BY h.单据编号, h.单据日期, h.材料名, h.主批次, h.录入人, h.asp_time1")
                .append(" HAVING MAX(NULLIF(LTRIM(RTRIM(d.子批次)), N'')) IS NOT NULL")
                .append(" OR MAX(NULLIF(d.正面照片, N'')) IS NOT NULL")
                .append(" OR MAX(NULLIF(d.反面照片, N'')) IS NOT NULL")
                .append(" ORDER BY h.asp_time1 DESC, h.单据编号 DESC");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            int lines = intOf(r.get("行数"));
            int front = intOf(r.get("正面行数"));
            int back = intOf(r.get("反面行数"));
            int done = intOf(r.get("完成行数"));
            int filledBatch = intOf(r.get("已填子批次行数"));
            boolean saved = intOf(r.get("已保存")) > 0;
            int shot = front + back;
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", trim(r.get("单据编号")));
            v.put("单据日期", trim(r.get("单据日期")));
            v.put("材料名", trim(r.get("材料名")));
            v.put("主批次", trim(r.get("主批次")));
            v.put("录入人", trim(r.get("录入人")));
            v.put("行数", lines);
            v.put("正面行数", front);
            v.put("反面行数", back);
            v.put("完成行数", done);
            v.put("已拍数", shot);
            v.put("总照片数", lines * 2);
            v.put("已保存", saved);
            v.put("已填子批次行数", filledBatch);
            v.put("状态", done == lines ? "已拍完" : "待拍照");
            out.add(v);
        }
        return out;
    }

    /**
     * 一张单据的**子批次行 + 两面照片现状**(手机拍照页按顺序走这一份)。
     *
     * <p>行序 = {@code 序号} 升序(电脑端录入的顺序,用户要求「按顺序拍照」)。
     *
     * @param docNo 单据编号
     * @return {单据编号, 材料名, 主批次, 录入人, 单据日期, 行数, 完成行数,
     *          明细:[{行id, 序号, 子批次, 正面照片, 反面照片, 有正面, 有反面, 已拍完,
     *                 异常情况描述, 正面锚点, 反面锚点, 正面附件ID, 反面附件ID}]}
     */
    public Map<String, Object> docOf(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供单据编号");
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 单据编号, CONVERT(nvarchar(10), 单据日期, 23) AS 单据日期, ISNULL(材料名,N'') AS 材料名,"
                        + " ISNULL(主批次,N'') AS 主批次, ISNULL(录入人,N'') AS 录入人"
                        + " FROM dbo.rd_selfmade_head h WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + SelfmadeRowService.ACTIVE_DOC, no);
        if (heads.isEmpty()) throw new IllegalArgumentException("没有找到自制料制程记录 " + no);
        Map<String, Object> h = heads.get(0);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, ISNULL(序号,N'') AS 序号, ISNULL(子批次,N'') AS 子批次,"
                        + " ISNULL(正面照片,N'') AS 正面照片, ISNULL(反面照片,N'') AS 反面照片,"
                        + " ISNULL(异常情况描述,N'') AS 异常情况描述"
                        + " FROM dbo.rd_selfmade_detail WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY TRY_CAST(序号 AS int), id", no);
        // 一次按单号取回所有手机照片的 ID。电脑端“流程卡/配料表”是独立附件，不用于手机重拍。
        Map<String, List<Long>> ids = new LinkedHashMap<>();
        for (Map<String, Object> photo : jdbc.queryForList(
                "SELECT field_key, id FROM dbo.yj_attachment WHERE panel_code=? AND doc_no=? "
                        + "AND (field_key LIKE N'正面照片-%' OR field_key LIKE N'反面照片-%') ORDER BY id",
                PANEL, no)) {
            ids.computeIfAbsent(trim(photo.get("field_key")), k -> new ArrayList<>()).add(longOf(photo.get("id")));
        }
        List<Map<String, Object>> lines = new ArrayList<>();
        int done = 0;
        for (Map<String, Object> r : rows) {
            long id = longOf(r.get("id"));
            String front = trim(r.get("正面照片"));
            String back = trim(r.get("反面照片"));
            boolean ok = !front.isEmpty() && !back.isEmpty();
            if (ok) done += 1;
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", id);
            v.put("序号", trim(r.get("序号")));
            v.put("子批次", trim(r.get("子批次")));
            v.put("正面照片", front);
            v.put("反面照片", back);
            v.put("正面附件ID", ids.getOrDefault(FACE_FRONT + "-" + id, List.of()));
            v.put("反面附件ID", ids.getOrDefault(FACE_BACK + "-" + id, List.of()));
            v.put("有正面", !front.isEmpty());
            v.put("有反面", !back.isEmpty());
            v.put("已拍完", ok);
            v.put("异常情况描述", trim(r.get("异常情况描述")));
            // 保留原有附件锚点，兼容旧客户端。
            v.put("正面锚点", id > 0 ? FACE_FRONT + "-" + id : "");
            v.put("反面锚点", id > 0 ? FACE_BACK + "-" + id : "");
            lines.add(v);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", PANEL);
        out.put("单据编号", no);
        out.put("单据日期", trim(h.get("单据日期")));
        out.put("材料名", trim(h.get("材料名")));
        out.put("主批次", trim(h.get("主批次")));
        out.put("录入人", trim(h.get("录入人")));
        out.put("行数", lines.size());
        out.put("完成行数", done);
        out.put("明细", lines);
        return out;
    }

    /** 附件列的基础键(给前端拼锚点用;也当场说明"这两列是登记过的明细字段") */
    public Set<String> photoFields() {
        return new LinkedHashSet<>(List.of(FACE_FRONT, FACE_BACK));
    }

    private static String trim(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int intOf(Object o) {
        if (o instanceof Number n) return n.intValue();
        try {
            return (int) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static long longOf(Object o) {
        if (o instanceof Number n) return n.longValue();
        try {
            return (long) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }
}
