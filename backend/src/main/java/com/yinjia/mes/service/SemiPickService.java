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
 * <h3>扫码匹配口径</h3>
 * 扫的是半成品标签,内容是 {@code 存货编码|批次号}(见 {@link SemiPrintService#qrTextOf})。
 * 匹配 = 编码全等 + 批号全等(批号两边都空也算相等;与 {@code business/scanPick.matchPickRows} 同一口径,
 * 不做模糊匹配),并且**只挑还没被领走的那一件**({@code 领料单号 IS NULL}),按 id 升序取最早的一件。
 *
 * <p>匹配不到时**不拦**:用户口径只要求"扫到码就能记录领走"。找不到打印记录时仍写一行,
 * 重量记 0、{@code 打印记录id} 留空、备注写明"未匹配标签",现场照样能留痕。
 */
@Service
public class SemiPickService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SemiPickService.class);

    /** 领料记录号前缀(BLL + yyMMdd + 4 位流水;全库 yj_panel 的 prefix 里 BLL 未被占用) */
    private static final String DOC_PREFIX = "BLL";
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyMMdd");
    /** 明细上限:一屏提交最多多少行(防一次贴进来几千行把事务拖死) */
    private static final int MAX_LINES = 200;

    private final JdbcTemplate jdbc;

    public SemiPickService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ═══════════════════════ 扫码:找那件还没被领走的半成品 ═══════════════════════

    /**
     * 扫一个半成品标签 → 这一件的身份(能不能领、重多少、哪一锅混出来的)。
     *
     * <h3>匹配顺序(2026-12-05 第二轮:标签码带上了重量)</h3>
     * <ol>
     *   <li>码里带**重量**(第 3 段)⇒ 先按「产品编码 + 批次号(码里没批号就不限) + 重量」精确找那一件:
     *       同一批次打了 N 件、每件重量不同时,扫哪张标签就领哪一件,不会"扫谁都领最早那件";</li>
     *   <li>没带重量 / 重量对不上(手工改过秤值等)⇒ 退回「编码 + 批次」里**最早一件未领**;</li>
     *   <li>还找不到 ⇒ `匹配:false`,仍允许提交(用户口径"扫码就能提交领走"),重量用码里的值。</li>
     * </ol>
     *
     * <p>码里没批号(第 1 种形态,只有物料编码)时**不按批次过滤** —— 只带编码的标签本来就不区分批次。
     *
     * @param code   存货编码({@code 存货编码|批次号|重量} 的第 1 段)
     * @param batch  批次号(可空)
     * @param weight 码里带的数值(第 3 段:数量或重量;≤0 视为没带)
     * @param raw    扫到的原始码(原样留痕到记录里,便于事后对账)
     * @return {匹配, 按重量匹配, 打印记录id, 半成品编码, 半成品名称, 规格型号, 计量单位, 批次号,
     *          重量, 混料单号, 工单号, 工单行号, 二维码内容, 码内数值, 提示}
     */
    public Map<String, Object> scan(String code, String batch, double weight, String raw) {
        String c = trim(code);
        String b = trim(batch);
        double asked = round4(weight).doubleValue();
        if (c.isEmpty()) throw new IllegalArgumentException("这个码里没有存货编码:请扫半成品的标签二维码");
        Map<String, Object> inv = invOf(c);

        // ① 码里带重量:先精确对上那一件
        List<Map<String, Object>> hits = asked > 0 ? findPiece(c, b, asked) : List.of();
        // ② 退一步:同编码(+批次)里最早一件未领
        if (hits.isEmpty()) hits = findPiece(c, b, -1d);
        // ③ 再退一步:码上的批次与件上的批次对不上(件上批次为空 / 老数据批次不一致)时,
        //    只按编码(带重量优先)再找一遍 —— 否则站在现场就是"这张标签谁也扫不出来"
        boolean batchRelaxed = false;
        if (hits.isEmpty() && !b.isEmpty()) {
            hits = asked > 0 ? findPiece(c, "", asked) : List.of();
            if (hits.isEmpty()) hits = findPiece(c, "", -1d);
            batchRelaxed = !hits.isEmpty();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("半成品编码", c);
        out.put("批次号", b);
        out.put("码内数值", asked);
        out.put("二维码内容", trim(raw).isEmpty() ? (b.isEmpty() ? c : c + "|" + b) : trim(raw));
        if (hits.isEmpty()) {
            // 没匹配到打印记录:仍然允许记录(用户口径只要"扫码就能提交领走"),但把话说清楚
            out.put("匹配", false);
            out.put("按重量匹配", false);
            out.put("打印记录id", 0L);
            out.put("半成品名称", trim(inv.get("存货名称")));
            out.put("规格型号", trim(inv.get("规格型号")));
            out.put("计量单位", trim(inv.get("计量单位")));
            out.put("重量", asked > 0 ? asked : 0d);
            out.put("混料单号", "");
            out.put("工单号", "");
            out.put("工单行号", 0);
            out.put("提示", "没找到这张标签的半成品打印记录(可能还没打印,或该批次已被领完):仍可提交"
                    + (asked > 0 ? ",重量取码里的值" : ",重量记为 0"));
            return out;
        }
        Map<String, Object> r = hits.get(0);
        double pieceWeight = round4(r.get("重量")).doubleValue();
        boolean byWeight = asked > 0 && Math.abs(pieceWeight - asked) < 0.00005;
        out.put("匹配", true);
        out.put("按重量匹配", byWeight);
        out.put("打印记录id", longOf(r.get("id")));
        out.put("半成品名称", nonEmpty(trim(r.get("产品名称")), trim(inv.get("存货名称"))));
        out.put("规格型号", nonEmpty(trim(r.get("规格型号")), trim(inv.get("规格型号"))));
        out.put("计量单位", nonEmpty(trim(r.get("计量单位")), trim(inv.get("计量单位"))));
        out.put("重量", pieceWeight);
        out.put("混料单号", trim(r.get("混料单号")));
        out.put("工单号", trim(r.get("工单号")));
        out.put("工单行号", intOf(r.get("工单行号")));
        String tip = "";
        if (!byWeight && asked > 0) {
            tip = "码里的重量 " + asked + " 与这件打印记录的 " + pieceWeight + " 不一致:按同批次最早未领的一件记";
        }
        if (batchRelaxed) {
            tip = (tip.isEmpty() ? "" : tip + ";")
                    + "码上的批次 " + b + " 与本件批次 " + trim(r.get("批次号")) + " 不一致:按物料编码找到的这一件";
        }
        out.put("提示", tip);
        return out;
    }

    /** 件行查询:weight &lt; 0 ⇒ 不加重量条件;批号为空 ⇒ 不限批次 */
    private List<Map<String, Object>> findPiece(String code, String batch, double weight) {
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 1 id, 混料单号, 工单号, 工单行号, ISNULL(产品编码,N'') AS 产品编码,"
                        + " ISNULL(产品名称,N'') AS 产品名称, ISNULL(规格型号,N'') AS 规格型号,"
                        + " ISNULL(计量单位,N'') AS 计量单位, ISNULL(批次号,N'') AS 批次号,"
                        + " ISNULL(重量,0) AS 重量, ISNULL(二维码内容,N'') AS 二维码内容"
                        + " FROM dbo.wo_semi_print WHERE 产品编码 = ?");
        List<Object> args = new ArrayList<>();
        args.add(code);
        if (!batch.isEmpty()) {
            sql.append(" AND ISNULL(批次号,N'') = ?");
            args.add(batch);
        }
        if (weight >= 0) {
            // 重量是 decimal(18,8):用 0.0001 容差比,避免 4 位小数落地后的尾差对不上
            sql.append(" AND ABS(ISNULL(重量,0) - ?) < 0.0001");
            args.add(round4(weight));
        }
        sql.append(" AND ISNULL(领料单号,N'') = N'' AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    // ═══════════════════════ 提交:生成一张领料记录 + 回填件上的领料单号 ═══════════════════════

    /**
     * **提交领走**:把这一批扫到的件写成一张半成品领料记录。
     *
     * <p>不做库存过账(用户口径:半成品仓实际不入库),所以这里**没有**任何
     * {@code StockLedgerService} 调用、也不生成领料单;只有 {@code wo_semi_pick} 一行件 + 件上回填。
     *
     * @param lines 明细行 [{打印记录id?, 半成品编码, 半成品名称?, 规格型号?, 计量单位?, 批次号?,
     *              重量?, 二维码内容?}]
     * @param user  领走人(记 asp_user1)
     * @return {单据编号, 行数, 件重合计, 明细}
     */
    @Transactional
    public synchronized Map<String, Object> submit(List<Map<String, Object>> lines, String user) {
        List<Map<String, Object>> src = new ArrayList<>();
        for (Map<String, Object> l : lines == null ? List.<Map<String, Object>>of() : lines) {
            if (l == null) continue;
            if (trim(l.get("半成品编码")).isEmpty()) continue;
            src.add(l);
            if (src.size() >= MAX_LINES) break;
        }
        if (src.isEmpty()) throw new IllegalArgumentException("还没有扫到任何半成品,不能提交");

        String docNo = nextDocNo();
        int seq = 0;
        double sum = 0;
        List<Map<String, Object>> saved = new ArrayList<>();
        for (Map<String, Object> l : src) {
            seq += 1;
            String code = trim(l.get("半成品编码"));
            String batch = trim(l.get("批次号"));
            BigDecimal weight = round4(l.get("重量"));
            sum += weight.doubleValue();
            Long pieceId = longOrNull(l.get("打印记录id"));
            jdbc.update("INSERT INTO dbo.wo_semi_pick (单据编号, 序号, 混料单号, 工单号, 工单行号,"
                            + " 半成品编码, 半成品名称, 规格型号, 计量单位, 批次号, 重量, 打印记录id,"
                            + " 二维码内容, 备注, asp_user1, asp_time1, asp_cancel)"
                            + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,GETDATE(),'N')",
                    docNo, seq, trim(l.get("混料单号")), trim(l.get("工单号")), intOf(l.get("工单行号")),
                    code, nonEmpty(trim(l.get("半成品名称")), code), trim(l.get("规格型号")),
                    trim(l.get("计量单位")), batch, weight, pieceId,
                    trim(l.get("二维码内容")), trim(l.get("备注")), user);
            // 回填:同一件不会被第二张记录领第二次(窄条件:还没被领走才写)
            if (pieceId != null && pieceId > 0) {
                int n = jdbc.update("UPDATE dbo.wo_semi_print SET 领料单号 = ? WHERE id = ?"
                        + " AND ISNULL(领料单号,N'') = N'' AND ISNULL(asp_cancel,'N') <> 'Y'", docNo, pieceId);
                if (n == 0) {
                    // 别人刚领走同一件:不影响本次记录(记录已经写了),只留痕,由现场看记录表对账
                    log.warn("半成品领料回填失败(该件已被其他领料记录领走):件id={} 本次单号={}", pieceId, docNo);
                }
            }
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("序号", seq);
            v.put("半成品编码", code);
            v.put("半成品名称", nonEmpty(trim(l.get("半成品名称")), code));
            v.put("批次号", batch);
            v.put("重量", weight.doubleValue());
            saved.add(v);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", docNo);
        out.put("行数", saved.size());
        out.put("件重合计", round4(sum).doubleValue());
        out.put("操作人", user == null ? "" : user);
        out.put("明细", saved);
        return out;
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
     * <p>和混料单号同一套算法(见 {@link MixScanService#saveDoc} 的号段口径),本方法 synchronized
     * ⇒ 单实例内不会两个手机同时算出同一个号。
     */
    private String nextDocNo() {
        String prefix = DOC_PREFIX + LocalDate.now().format(DAY_FMT);
        Integer max = jdbc.queryForObject(
                "SELECT MAX(TRY_CAST(RIGHT(RTRIM(单据编号), 4) AS int)) FROM dbo.wo_semi_pick"
                        + " WHERE RTRIM(单据编号) LIKE ?", Integer.class, prefix + "[0-9][0-9][0-9][0-9]");
        int seq = (max == null ? 0 : max) + 1;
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
