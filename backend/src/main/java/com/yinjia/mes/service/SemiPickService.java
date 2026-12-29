package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 手机扫码 · **半成品领料**的取数与落库(2026-12-05,新增)。
 *
 * <h3>用户口径(原话)</h3>
 * 「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
 *  就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」
 *
 * <h3>为什么**不建单据头、不过库存**(本类最重要的一条)
 * </h3>
 * 用户明确「只要做一个记录就行」「半成品仓实际不入库」⇒ 这里**不生成 MATERIAL_OUT/领料单**、
 * 不走审核钩子、不动 {@code kucun}:
 * <ul>
 *   <li>落库 = {@code wo_semi_pick}(一行 = 领走一件),与 {@code wo_mixing_list} 同一种 flat 记录形态;</li>
 *   <li>「单据」身份 = 领料记录号 {@code BLL + yyMMdd + 4 位流水}:一次提交 = 一张记录,
 *       电脑端那张记录表按这个号成组看(与混料记录的单据编号同义);</li>
 *   <li>领走的同时把 {@code wo_semi_print.领料单号} 回填到被领走的那几件上 ——
 *       这样「半成品打印」那边能看出哪几件已经被拿走,同一件不会被领两次。</li>
 * </ul>
 *
 * <p>按标签给出的批次与重量精确找件，纯编码旧标签仍取最早未领件。系统外的标签可以
 * 只登记，但不能借此重新领取已撤回或已领的系统件。记录的工单是生产来源，不是领用工单。
 */
@Service
public class SemiPickService {
    private static final String DOC_PREFIX = "BLL";
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyMMdd");
    private static final int MAX_LINES = 200;
    private static final String UNAVAILABLE = "该件已领走、已撤回或标签不符，请重新扫码";
    private final JdbcTemplate jdbc;

    public SemiPickService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** B 后是复称流水号，不能用它当打印记录 id。扫码与提交都按完整袋码核对。 */
    private record Tag(String code, String batch, BigDecimal weight, String raw, boolean hasBatch, boolean bag) {
        static Tag read(String code, String batch, double weight, String raw) {
            code = trim(code);
            batch = trim(batch);
            raw = trim(raw);
            if (code.isEmpty() || weight < 0 || !Double.isFinite(weight))
                throw new IllegalArgumentException("请扫描半成品的标签二维码");
            if (raw.isEmpty()) raw = SemiPrintService.qrTextOf(code, batch, weight);
            String[] parts = raw.split("\\|", -1);
            boolean bag = parts.length == 4;
            if (parts.length > 4) throw new IllegalArgumentException(UNAVAILABLE);
            if (bag) {
                if (!SemiBagCode.valid(raw) || parts[1].isBlank())
                    throw new IllegalArgumentException(UNAVAILABLE);
            } else if (raw.startsWith("0@")) {
                parts = raw.substring(2).split("@", -1);
            } else if (raw.startsWith(code + "#") && !raw.contains("|") && !raw.contains("@")) {
                parts = (code + "|" + raw.substring(code.length()+1).replace('#','|')).split("\\|", -1);
            }
            if ((!bag && parts.length > 3) || !code.equalsIgnoreCase(trim(parts[0]))
                    || (parts.length >= 2 && !batch.isEmpty() && !batch.equalsIgnoreCase(trim(parts[1]))))
                throw new IllegalArgumentException(UNAVAILABLE);
            if (parts.length >= 2) batch = trim(parts[1]);
            BigDecimal amount = round4(weight);
            if (parts.length >= 3) {
                double value = dbl(parts[2]);
                if (!Double.isFinite(value) || value <= 0 || (weight > 0 && !amount.equals(round4(value))))
                    throw new IllegalArgumentException(UNAVAILABLE);
                amount = round4(value);
            }
            return new Tag(code, batch, amount, raw, parts.length >= 2 || !batch.isEmpty(), bag);
        }
    }

    public Map<String, Object> scan(String code, String batch, double weight, String raw) {
        return resolve(Tag.read(code, batch, weight, raw), null, false);
    }

    private Map<String,Object> resolve(Tag tag, Long pieceId, boolean submit) {
        var rows = findPiece(tag, pieceId, submit);
        var out = new LinkedHashMap<String,Object>();
        out.put("码内数值", tag.weight().doubleValue());
        out.put("二维码内容", tag.raw());
        if (rows.isEmpty()) {
            // 提交时绝不把原件换成另一件，也不允许去掉打印记录 id 把系统件降级为无来源记录。
            if (tag.bag() || pieceId != null || knownLabel(tag, submit)) throw new IllegalStateException(UNAVAILABLE);
            var inv = invOf(tag.code());
            out.put("匹配", false);
            out.put("按重量匹配", false);
            out.put("打印记录id", 0L);
            out.put("半成品编码", tag.code());
            out.put("批次号", tag.batch());
            out.put("半成品名称", trim(inv.get("存货名称")));
            out.put("规格型号", trim(inv.get("规格型号")));
            out.put("计量单位", trim(inv.get("计量单位")));
            out.put("重量", tag.weight().doubleValue());
            out.put("混料单号", "");
            out.put("工单号", "");
            out.put("工单行号", 0);
            out.put("备注", "未匹配半成品打印记录");
            out.put("提示", "没找到这张标签的半成品打印记录(仍可提交,重量取码里的值)");
            return out;
        }
        var row = rows.getFirst();
        String actualCode = trim(row.get("产品编码"));
        String actualBatch = trim(row.get("批次号"));
        BigDecimal actualWeight = round4(row.get("重量"));
        String stored = trim(row.get("二维码内容"));
        if ((tag.bag() ? !tag.raw().equals(stored) : stored.chars().filter(c -> c == '|').count() >= 3)
                || !actualCode.equalsIgnoreCase(tag.code())
                || (tag.hasBatch() && !actualBatch.equalsIgnoreCase(tag.batch()))
                || (tag.weight().signum() > 0 && !tag.weight().equals(actualWeight)))
            throw new IllegalStateException(UNAVAILABLE);
        var inv = invOf(actualCode);
        out.put("匹配", true);
        out.put("按重量匹配", tag.weight().signum() > 0);
        out.put("打印记录id", longOf(row.get("id")));
        if (tag.bag()) out.put("袋号", intOf(row.get("序号")));
        out.put("半成品编码", actualCode);
        out.put("批次号", actualBatch);
        out.put("半成品名称", nonEmpty(trim(row.get("产品名称")), trim(inv.get("存货名称"))));
        out.put("规格型号", nonEmpty(trim(row.get("规格型号")), trim(inv.get("规格型号"))));
        out.put("计量单位", nonEmpty(trim(row.get("计量单位")), trim(inv.get("计量单位"))));
        out.put("重量", actualWeight.doubleValue());
        out.put("混料单号", trim(row.get("混料单号")));
        out.put("工单号", trim(row.get("工单号")));
        out.put("工单行号", intOf(row.get("工单行号")));
        out.put("提示", "");
        return out;
    }

    private List<Map<String,Object>> findPiece(Tag tag, Long pieceId, boolean submit) {
        if (submit && pieceId == null) return List.of();
        StringBuilder sql = new StringBuilder("SELECT TOP 1 id,混料单号,工单号,工单行号,产品编码,产品名称,"
                + "规格型号,计量单位,批次号,重量,二维码内容,序号 FROM dbo.wo_semi_print"
                + (submit ? " WITH (UPDLOCK, ROWLOCK)" : "")
                + " WHERE ISNULL(领料单号,N'')=N'' AND ISNULL(asp_cancel,'N')<>'Y'");
        List<Object> args = new ArrayList<>();
        if (pieceId != null) {
            sql.append(" AND id=?");
            args.add(pieceId);
        } else {
            sql.append(" AND 产品编码=?");
            args.add(tag.code());
        }
        if (tag.bag()) {
            sql.append(" AND 二维码内容 COLLATE Latin1_General_100_BIN2=?");
            args.add(tag.raw());
        } else {
            // 先排除所有四段码再取 TOP 1，防止旧标签领到同批同重的新袋。
            sql.append(" AND ISNULL(二维码内容,N'') NOT LIKE N'%|%|%|%'");
            if (pieceId == null && tag.hasBatch()) {
                sql.append(" AND ISNULL(批次号,N'')=?");
                args.add(tag.batch());
            }
            if (pieceId == null && tag.weight().signum() > 0) {
                sql.append(" AND ROUND(重量,4)=?");
                args.add(tag.weight());
            }
        }
        return jdbc.queryForList(sql + " ORDER BY id", args.toArray());
    }

    /** 是否存在该编码及标签所指批次的来源，包含已领、重称作废的件。 */
    private boolean knownLabel(Tag tag, boolean submit) {
        String sql = "SELECT TOP 1 id FROM dbo.wo_semi_print"
                + (submit ? " WITH (HOLDLOCK)" : "") + " WHERE 产品编码=?";
        var rows = tag.hasBatch()
                ? jdbc.queryForList(sql + " AND ISNULL(批次号,N'')=?", tag.code(), tag.batch())
                : jdbc.queryForList(sql, tag.code());
        return !rows.isEmpty();
    }

    /** 提交时从打印记录重取来源及实重，事务内先占件再写领用记录。任一件冲突整张回滚。 */
    @Transactional
    public Map<String, Object> submit(List<Map<String, Object>> lines, String user) {
        if (lines == null || lines.isEmpty()) throw new IllegalArgumentException("还没有扫到任何半成品,不能提交");
        if (lines.size() > MAX_LINES) throw new IllegalArgumentException("一次最多领取 " + MAX_LINES + " 件半成品");
        Set<String> seen = new LinkedHashSet<>();
        String docNo = nextDocNo();
        var rows = new ArrayList<Map<String,Object>>();
        for (var input : lines) {
            if (input == null) throw new IllegalArgumentException(UNAVAILABLE);
            var tag = Tag.read(trim(input.get("半成品编码")), trim(input.get("批次号")),
                    dbl(input.get("重量")), trim(input.get("二维码内容")));
            Long pieceId = longOrNull(input.get("打印记录id"));
            String key = pieceId != null ? "id:" + pieceId : "ext:" + tag.code() + "|" + tag.batch() + "|" + tag.weight();
            if (!seen.add(key)) throw new IllegalArgumentException("这一件已经在清单里了(同一件不能领两次)");
            rows.add(resolve(tag, pieceId, true));
        }
        var saved = new ArrayList<Map<String,Object>>();
        BigDecimal sum = BigDecimal.ZERO;
        for (var row : rows) {
            Long pieceId = longOrNull(row.get("打印记录id"));
            if (pieceId != null) {
                int n = jdbc.update("UPDATE dbo.wo_semi_print SET 领料单号=? WHERE id=?"
                        + " AND ISNULL(领料单号,N'')=N'' AND ISNULL(asp_cancel,'N')<>'Y'", docNo, pieceId);
                if (n != 1) throw new IllegalStateException(UNAVAILABLE);
            }
            int seq = saved.size() + 1;
            String code = trim(row.get("半成品编码"));
            String name = nonEmpty(trim(row.get("半成品名称")), code);
            BigDecimal weight = round4(row.get("重量"));
            int inserted = jdbc.update("INSERT INTO dbo.wo_semi_pick (单据编号, 序号, 混料单号, 工单号, 工单行号,"
                            + " 半成品编码, 半成品名称, 规格型号, 计量单位, 批次号, 重量, 打印记录id,"
                            + " 二维码内容, 备注, asp_user1, asp_time1, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE(),'N')",
                    docNo, seq, row.get("混料单号"), row.get("工单号"), row.get("工单行号"),
                    code, name, row.get("规格型号"), row.get("计量单位"), row.get("批次号"), weight, pieceId,
                    row.get("二维码内容"), trim(row.get("备注")), user);
            if (inserted != 1) throw new IllegalStateException("半成品领料记录写入失败，请刷新后重试");
            saved.add(Map.of("序号", seq, "半成品编码", code, "半成品名称", name,
                    "批次号", row.get("批次号"), "重量", weight.doubleValue()));
            sum = sum.add(weight);
        }
        return Map.of("单据编号", docNo, "行数", saved.size(), "件重合计", sum.doubleValue(),
                "操作人", trim(user), "明细", saved);
    }

    /**
     * 今天(或指定日期)已提交的领料记录(提交后给现场看一眼"刚才领了什么")。
     *
     * @param date yyyy-MM-dd;空 = 今天
     * @return [{单据编号, 行数, 件重合计, 领料人, 时间, 明细:[{半成品编码, 批次号, 重量}]}]
     */
    public List<Map<String, Object>> todayDocs(String date) {
        String day = trim(date).isEmpty() ? LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE) : trim(date);
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT 单据编号, COUNT(*) AS 行数, SUM(ISNULL(重量,0)) AS 件重合计,"
                        + " MAX(asp_user1) AS 领料人, CONVERT(nvarchar(16), MAX(asp_time1), 120) AS 时间"
                        + " FROM dbo.wo_semi_pick WHERE ISNULL(asp_cancel,'N') <> 'Y'"
                        + "   AND asp_time1 >= CAST(? AS date) AND asp_time1 < DATEADD(day, 1, CAST(? AS date))"
                        + " GROUP BY 单据编号 ORDER BY MAX(asp_time1) DESC", day, day);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> h : heads) {
            String no = trim(h.get("单据编号"));
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT 序号, ISNULL(半成品编码,N'') AS 半成品编码, ISNULL(批次号,N'') AS 批次号,"
                            + " ISNULL(重量,0) AS 重量 FROM dbo.wo_semi_pick"
                            + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY ISNULL(序号,0), id", no);
            List<Map<String, Object>> lines = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                Map<String, Object> v = new LinkedHashMap<>();
                v.put("序号", intOf(r.get("序号")));
                v.put("半成品编码", trim(r.get("半成品编码")));
                v.put("批次号", trim(r.get("批次号")));
                v.put("重量", round4(r.get("重量")).doubleValue());
                lines.add(v);
            }
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", no);
            v.put("行数", intOf(h.get("行数")));
            v.put("件重合计", round4(h.get("件重合计")).doubleValue());
            v.put("领料人", trim(h.get("领料人")));
            v.put("时间", trim(h.get("时间")));
            v.put("明细", lines);
            out.add(v);
        }
        return out;
    }

    // ═══════════════════════ 小工具 ═══════════════════════

    /**
     * 取一个领料记录号:{@code BLL + yyMMdd + 4 位流水}(按当天已有号取 max+1)。
     *
     * <p>取号范围在事务结束后释放，跨实例提交也不能复用同一流水号。
     */
    private String nextDocNo() {
        String prefix = DOC_PREFIX + LocalDate.now().format(DAY_FMT);
        Integer max = jdbc.queryForObject(
                "SELECT MAX(TRY_CAST(RIGHT(RTRIM(单据编号), 4) AS int)) FROM dbo.wo_semi_pick"
                        + " WITH (UPDLOCK, HOLDLOCK) WHERE 单据编号 LIKE ?", Integer.class, prefix + "[0-9][0-9][0-9][0-9]");
        int seq = (max == null ? 0 : max) + 1;
        if (seq > 9999) throw new IllegalStateException("当天半成品领料记录号已用完");
        return prefix + String.format("%04d", seq);
    }

    /** 存货档案(名称/规格/单位);取不到给空,不影响记录 */
    private Map<String, Object> invOf(String code) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(存货名称,N'') AS 存货名称, ISNULL(规格型号,N'') AS 规格型号,"
                        + " ISNULL(计量单位,N'') AS 计量单位 FROM dbo.bs_inv"
                        + " WHERE 存货编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", code);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    private static String nonEmpty(String v, String fallback) {
        return v == null || v.trim().isEmpty() ? (fallback == null ? "" : fallback) : v;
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

    private static Long longOrNull(Object o) {
        long v = longOf(o);
        return v > 0 ? v : null;
    }

    private static double dbl(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static BigDecimal round4(Object o) {
        return BigDecimal.valueOf(dbl(o)).setScale(4, RoundingMode.HALF_UP);
    }
}
