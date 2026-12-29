package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 手机扫码 · **半成品打印**的取数与落库(2026-12-05,新增)。
 *
 * <h3>用户口径(原话)</h3>
 * 「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
 *  也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」
 *
 * <h3>数据口径(为什么这么设计)</h3>
 * <ul>
 *   <li><b>单据身份 = 混料单号</b>({@code wo_mixing_list.单据编号} PL…)。
 *       用户口径是「根据混料单据号保存」⇒ 这里**不另发单号**,一张混料单就是这批半成品的打印单据;</li>
 *   <li>整锅只提交一次，按复称顺序一秤一袋，每袋一张标识卡。重称须先撤回整锅。</li>
 *   <li>落库 = {@code wo_semi_print}(见 {@code tools/migrate-semi-print-pick-selfmade-photo-20261205.sql}),
 *       **报表型 flat 表**,不挂 yj_panel 单据头/审批链(与 {@code wo_mixing_list} 同一种形态);</li>
 *   <li><b>物料水分</b>(2026-12-11 起):一锅料一个水分值,在**称重提交**时必填,写回
 *       {@code wo_mixing_list.物料水分} —— 现场口径「这个水分是混完料才能填的」⇒ 它属于"混完料过秤"这一步,
 *       不属于「提交本锅」(2026-12-06 那版把它放在提交前,已挪走);</li>
 *   <li>袋码 = 存货编码|批次号|重量|B复称行id，历史件沿用原码。</li>
 *   <li>「未打印单据」= 已保存的混料单里,<b>还没称过任何一件</b>,或者<b>有件没打标签</b>
 *       ({@code asp_print = 0});「已打印」= 有件且每件都打过纸。判据只认件上的 {@code asp_print},
 *       不认混料单上的打印次数(那是《成型配料记录》那张纸的次数,不是标签)。</li>
 * </ul>
 *
 * <p>手机端按件生成标签，一次发给打印站或本机打印，按打印记录 id 分别登记次数。
 */
@Service
public class SemiPrintService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SemiPrintService.class);

    /** 混料记录里「已保存」的标记(与 {@link MixScanService} 同一口径:保存前 N / 保存后 Y) */
    private static final String MARK_SAVED = "Y";
    /** 仅缺配料批次的历史单沿用称重日期。 */
    private static final DateTimeFormatter BATCH_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final JdbcTemplate jdbc;
    private final SemiReweigh reweigh;

    public SemiPrintService(JdbcTemplate jdbc) {
        this(jdbc, new ScaleReadingService(jdbc));
    }

    @org.springframework.beans.factory.annotation.Autowired
    public SemiPrintService(JdbcTemplate jdbc, ScaleReadingService scale) {
        this.jdbc = jdbc;
        this.reweigh = new SemiReweigh(jdbc, scale);
    }

    /**
     * 「物料水分」列是否已在库里(2026-12-06 迁移 {@code migrate-mix-record-params-20261206.sql})。
     *
     * <p>🔴 2026-12-11 用户口径:「这个水分是混完料才能填的」⇒ 这一格从「提交本锅」的工艺参数卡
     * 挪到**本页称重提交**时填,而且改成**必填**;落库仍写 {@code wo_mixing_list.物料水分}
     * (《成型配料记录》纸面与电脑端「混料记录」都读那一列,不另起炉灶)。
     * 缺列时不能"用户填了却静默丢掉",直接拒绝并给出迁移脚本名(与 {@code MixScanService.confirmDoc} 同口径)。
     */
    private volatile Boolean moistureColReady;

    private boolean moistureCol() {
        Boolean ready = moistureColReady;
        if (ready != null) return ready;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COL_LENGTH(N'dbo.wo_mixing_list', N'物料水分')", Integer.class);
            ready = n != null;
        } catch (Exception e) {
            ready = false;
        }
        if (!ready) {
            log.warn("wo_mixing_list 缺「物料水分」列:称重提交无法落水分,请先执行 "
                    + "tools/migrate-mix-record-params-20261206.sql");
        }
        moistureColReady = ready;
        return ready;
    }

    // ═══════════════════════ 列表:未打印 / 已打印 ═══════════════════════

    /**
     * **未打印的半成品单**:已保存的混料单里,还没称重过任何一件,或者还有件没打标签的。
     *
     * <p>为什么要「还没称重」也算进来:混料提交后手机直接跳进这一单的称重页(用户口径),
     * 那张单在称第一件之前一直是「件数 0」,它就是现场待办的第一条。
     *
     * @param keyword 可选:混料单号 / 工单号 / 产品编码 / 产品名称 片段
     * @param days    只看最近多少天的混料单(默认 30;老数据不该把现场清单淹掉)
     * @return [{混料单号, 工单号, 工单行号, 产品编码, 产品名称, 批次号, 生产线, 件数,
     *          未打印件数, 件重合计, 投料合计, 保存时间, 操作人, 已领走件数, 状态}]
     */
    public List<Map<String, Object>> openDocs(String keyword, int days) {
        return docs(keyword, days, true);
    }

    /**
     * **已打印的半成品单**:有件、且每一件都打过标签(补打印还在这一组里点进去)。
     *
     * @param keyword 可选关键字,口径同 {@link #openDocs}
     * @param days    只看最近多少天的混料单
     */
    public List<Map<String, Object>> doneDocs(String keyword, int days) {
        return docs(keyword, days, false);
    }

    /**
     * 未打印 / 已打印两组共用的取数。
     *
     * <p>SQL 结构:`混料单分组` LEFT JOIN `件汇总(OUTER APPLY)`,再按「未打印件数」二分 ——
     * 一个口径只写一次,不给两组各写一条 SQL(那正是两边算不一样的老路)。
     *
     * @param open true = 未打印组(件数 0 或有件没打),false = 已打印组(有件且全打过)
     */
    private List<Map<String, Object>> docs(String keyword, int days, boolean open) {
        String kw = trim(keyword);
        int win = days > 0 ? Math.min(days, 3650) : 30;
        StringBuilder where = new StringBuilder(" WHERE ISNULL(m.asp_cancel,'N') <> 'Y'"
                + " AND m.标记 = ? AND m.单据编号 IS NOT NULL AND LTRIM(RTRIM(m.单据编号)) <> ''"
                + " AND m.asp_time1 >= DATEADD(day, -" + win + ", GETDATE())");
        List<Object> args = new ArrayList<>();
        args.add(MARK_SAVED);
        if (!kw.isEmpty()) {
            where.append(" AND (m.单据编号 LIKE ? OR m.工单号 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ?)");
            String like = "%" + kw + "%";
            for (int i = 0; i < 4; i++) args.add(like);
        }
        String sql = "SELECT TOP 300 g.混料单号, g.工单号, g.工单行号, g.投料合计, g.保存时间, g.操作人,"
                + " ISNULL(s.件数,0) AS 件数, ISNULL(s.未打印件数,0) AS 未打印件数,"
                + " ISNULL(s.件重合计,0) AS 件重合计, ISNULL(s.已领件数,0) AS 已领件数,"
                + " ISNULL(s.批次号,N'') AS 批次号"
                + " FROM (SELECT m.单据编号 AS 混料单号, MIN(m.工单号) AS 工单号, MIN(m.工单行号) AS 工单行号,"
                + MixData.sumKgSql("m","实际用量") + " AS 投料合计,"
                + "         CONVERT(nvarchar(16), MAX(ISNULL(m.asp_time2, m.asp_time1)), 120) AS 保存时间,"
                + "         MAX(m.asp_user1) AS 操作人"
                + "       FROM dbo.wo_mixing_list m"
                + "       LEFT JOIN dbo.plang p ON p.pl_no = m.工单号 AND p.pl_xc = m.工单行号"
                + where
                + "       GROUP BY m.单据编号) g"
                + " OUTER APPLY (SELECT COUNT(*) AS 件数,"
                + "     SUM(CASE WHEN ISNULL(s2.asp_print,0) = 0 THEN 1 ELSE 0 END) AS 未打印件数,"
                + "     SUM(ISNULL(s2.重量,0)) AS 件重合计,"
                + "     SUM(CASE WHEN ISNULL(s2.领料单号,N'') <> N'' THEN 1 ELSE 0 END) AS 已领件数,"
                // 以件上已印的批次为准。
                + "     MAX(ISNULL(s2.批次号,N'')) AS 批次号"
                + "   FROM dbo.wo_semi_print s2"
                + "   WHERE s2.混料单号 = g.混料单号 AND ISNULL(s2.asp_cancel,'N') <> 'Y') s"
                + " WHERE " + (open
                        ? "(ISNULL(s.件数,0) = 0 OR ISNULL(s.未打印件数,0) > 0)"
                        : "(ISNULL(s.件数,0) > 0 AND ISNULL(s.未打印件数,0) = 0)")
                + " ORDER BY g.保存时间 DESC, g.混料单号 DESC";
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args.toArray());
        Map<String, Map<String, Object>> woIndex = woIndexOf(rows);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String docNo = trim(r.get("混料单号"));
            String woNo = trim(r.get("工单号"));
            int woLine = intOf(r.get("工单行号"));
            Map<String, Object> wo = woIndex.getOrDefault(woNo + "#" + woLine, Map.of());
            int pieces = intOf(r.get("件数"));
            int pending = intOf(r.get("未打印件数"));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("混料单号", docNo);
            v.put("工单号", woNo);
            v.put("工单行号", woLine);
            v.put("产品编码", trim(wo.get("dm")));
            v.put("产品名称", trim(wo.get("mc")));
            v.put("生产线", trim(wo.get("scx")));
            v.put("批次号", trim(r.get("批次号")));
            v.put("件数", pieces);
            v.put("未打印件数", pending);
            v.put("件重合计", round4(r.get("件重合计")).doubleValue());
            v.put("投料合计", round4(r.get("投料合计")).doubleValue());
            v.put("已领件数", intOf(r.get("已领件数")));
            v.put("保存时间", trim(r.get("保存时间")));
            v.put("操作人", trim(r.get("操作人")));
            v.put("状态", pieces == 0 ? "待称重" : (pending > 0 ? "待打印" : "已打印"));
            out.add(v);
        }
        return out;
    }

    // ═══════════════════════ 单据:抬头 + 件列表 ═══════════════════════

    /**
     * 一张**半成品打印单**的全部内容(单据页一次取齐):混料单抬头 + 已称的件。
     *
     * <p>新件取混料单配料批次，历史件补打保留件上的原码。
     *
     * @param docNo 混料单号(PL…)
     * @return {混料单号, 工单号, 工单行号, 产品编码, 产品名称, 规格型号, 计量单位, 生产线, 批次号,
     *          物料水分, 投料合计, 件数, 件重合计, 已打印件数, 明细:[{行id, 序号, 重量, 二维码内容, 打印次数,
     *          打印时间, 领料单号, 操作人, 创建时间}]}
     */
    public Map<String, Object> docOf(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供混料单号");
        return docOf(no, reweigh.current(no), 0);
    }

    private Map<String,Object> docOf(String no, SemiReweigh.Weights weights, int activeLine) {
        // 物料水分(2026-12-11 起在本页称重提交时填):库里有这一列才查,缺列照常开单据(称重时会明确报缺列)
        boolean hasMoisture = moistureCol();
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT TOP 1 工单号, 工单行号, 配料批次号"
                        + (hasMoisture ? ", ISNULL(物料水分,N'') AS moisture" : "")
                        + " FROM dbo.wo_mixing_list"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id", no);
        if (heads.isEmpty()) throw new IllegalArgumentException("没有找到混料单 " + no + "(半成品打印按混料单号归档)");
        String woNo = trim(heads.get(0).get("工单号"));
        String moisture = hasMoisture ? trim(heads.get(0).get("moisture")) : "";
        int woLine = activeLine > 0 ? activeLine : intOf(heads.get(0).get("工单行号"));
        Map<String, Object> woRow = new LinkedHashMap<>();
        woRow.put("工单号", woNo);
        woRow.put("工单行号", woLine);
        Map<String, Object> wo = woIndexOf(List.of(woRow)).getOrDefault(woNo + "#" + woLine, Map.of());
        String product = trim(wo.get("dm"));
        Map<String, Object> inv = invOf(product);

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 序号, 重量, ISNULL(批次号,N'') AS 批次号,"
                        + " ISNULL(二维码内容,N'') AS 二维码内容, ISNULL(asp_print,0) AS 打印次数,"
                        + " ISNULL(领料单号,N'') AS 领料单号, ISNULL(asp_user1,N'') AS 操作人, asp_time1,"
                        + " ISNULL(asp_user2,N'') AS 打印人, asp_time2,"
                        + " CASE WHEN EXISTS (SELECT 1 FROM dbo.wo_frame_label f WHERE f.半成品件id=s.id)"
                        + " THEN 1 ELSE 0 END AS 已灌料"
                        + " FROM dbo.wo_semi_print s WHERE 混料单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY ISNULL(序号,0), id", no);
        List<Map<String, Object>> pieces = new ArrayList<>();
        double sum = 0;
        int printed = 0;
        String batchOfDoc = trim(heads.get(0).get("配料批次号"));
        for (Map<String, Object> r : rows) {
            double w = round4(r.get("重量")).doubleValue();
            sum += w;
            int times = intOf(r.get("打印次数"));
            if (times > 0) printed += 1;
            String batch = trim(r.get("批次号"));
            if (batchOfDoc.isEmpty()) batchOfDoc = batch;
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", longOf(r.get("id")));
            v.put("序号", intOf(r.get("序号")));
            v.put("重量", w);
            v.put("批次号", batch);
            // 生产日期 = 这件**称重那天**(asp_time1 的日期部分);补打印读它,不读打印当天
            v.put("生产日期", dateOf(r.get("asp_time1")));
            v.put("二维码内容", trim(r.get("二维码内容")));
            v.put("打印次数", times);
            v.put("打印时间", tsOf(r.get("asp_time2")));
            v.put("领料单号", trim(r.get("领料单号")));
            v.put("已灌料", intOf(r.get("已灌料")) == 1);
            v.put("操作人", trim(r.get("操作人")));
            v.put("创建时间", tsOf(r.get("asp_time1")));
            pieces.add(v);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", PagePanelRegistry.SEMI_PRINT);
        out.put("按袋打印", true);
        out.put("单据编号", no);
        out.put("混料单号", no);
        out.put("工单号", woNo);
        out.put("工单行号", woLine);
        out.put("产品编码", product);
        out.put("产品名称", trim(wo.get("mc")));
        out.put("规格型号", trim(inv.get("规格型号")));
        // 工单表头产品可能按支/件管理，秤值和标签重量仍统一为 kg。
        out.put("计量单位", "kg");
        out.put("生产线", trim(wo.get("scx")));
        out.put("批次号", batchOfDoc);
        // 物料水分 = 称重提交时填的那一格(还没填就空着,页面据此决定要不要回填)
        out.put("物料水分", moisture);
        out.put("投料合计", round4(jdbc.queryForObject(
                "SELECT ISNULL(" + MixData.sumKgSql("m","实际用量") + ",0) FROM dbo.wo_mixing_list m"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Double.class, no)).doubleValue());
        out.put("件数", pieces.size());
        out.put("件重合计", round4(sum).doubleValue());
        out.put("已打印件数", printed);
        out.put("明细", pieces);
        out.putAll(weights.asMap());
        // 单据级只给「码前缀」(不含重量 —— 重量是逐件的,见每一件的 二维码内容)
        out.put("二维码内容", qrTextOf(product, batchOfDoc, 0));
        return out;
    }

    @Transactional
    public Map<String,Object> append(Map<String,Object> body, String user) {
        return reweigh.append(body,user);
    }

    @Transactional
    public Map<String,Object> undoLast(Map<String,Object> body, String user) {
        return reweigh.undoLast(body,user);
    }

    /**
     * 整锅提交，按秤生成标识卡。按袋打印客户端读取明细，旧客户端仅支持单件。
     * 顶层重量和件重合计都表示整锅，行id、序号和二维码内容沿用首件。
     */
    @Transactional
    public Map<String, Object> weigh(Map<String, Object> body, String user) {
        String docNo = trim(body.get("混料单号"));
        if (docNo.isEmpty()) throw new IllegalArgumentException("请先扫混料单/从列表进入一张单据");
        int activeLine = SemiReweigh.lockActivePot(jdbc, docNo);
        var weights = reweigh.current(docNo);
        BigDecimal weight = weights.finalWeight(body);
        if (weight.precision() > 14) throw new IllegalArgumentException("复称合计超过可记录范围");
        if (!moistureCol()) {
            throw new IllegalStateException("库还没有「物料水分」列:请先执行"
                    + " tools/migrate-mix-record-params-20261206.sql(这一格现在必填,不能不落库)");
        }

        Map<String, Object> doc = docOf(docNo, weights, activeLine);
        // 🔴 2026-12-11 用户口径:「这个水分是混完料才能填的」⇒ 物料水分从「提交本锅」挪到**这一页**,
        // 并且改成**必填**(混完料的成品就在秤上,测了水分随称重一起落库)。
        // 兼容:老版本 App 仍是在「提交本锅」时填的(单据上已有值)⇒ 没带就用库里那个,不逼人重填。
        String moisture = trim(body.get("物料水分"));
        if (moisture.isEmpty()) moisture = trim(doc.get("物料水分"));
        if (moisture.isEmpty()) {
            throw new IllegalArgumentException("请先填写物料水分:混完料才能测,这一格必填"
                    + "(纸面《成型配料记录》要印它)");
        }
        if (moisture.length() > 30) {
            throw new IllegalArgumentException("物料水分最多 30 个字符(例如 8.5%)");
        }
        int existing = nullToInt(jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.wo_semi_print WHERE 混料单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                Integer.class, docNo));
        if (existing > 0) {
            throw new IllegalArgumentException("本锅已完成复称，请先撤回再重新过秤");
        }
        var now = MixData.factoryNow();
        String batch = trim(doc.get("批次号"));
        if (batch.isEmpty() || batch.startsWith("PL")) {
            log.warn("SEMI_PRINT 混料单 {} 缺有效配料批次号，保留称重日标", docNo);
            batch = now.format(BATCH_FMT);
        }
        String source = trim(body.get("来源"));
        boolean byBag = Boolean.TRUE.equals(body.get("按袋打印"));
        List<Map<String,Object>> pieces = new ArrayList<>();
        // 无流水的旧提交只有一件。已有流水时绝不从客户端读取袋重。
        if (weights.rows().isEmpty()) {
            pieces.add(insertPiece(doc, batch, 1, weight, null, source, user, now));
        } else {
            for (var row : weights.rows()) {
                long weighId = longOf(row.get("行id"));
                if (weighId <= 0) throw new IllegalStateException("本锅复称记录已变动，请刷新后核对");
                var piece = insertPiece(doc, batch, pieces.size()+1, (BigDecimal) row.get("重量"),
                        byBag ? weighId : null, source, user, now);
                reweigh.seal(docNo, longOf(piece.get("行id")), user, weighId);
                pieces.add(piece);
            }
        }
        jdbc.update("UPDATE dbo.wo_mixing_list SET 物料水分 = ?"
                + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", moisture, docNo);

        Map<String, Object> out = new LinkedHashMap<>(pieces.getFirst());
        out.put("混料单号", docNo);
        out.put("重量", weight.doubleValue());
        out.put("物料水分", moisture);
        out.put("件数", pieces.size());
        out.put("件重合计", weight.doubleValue());
        out.put("明细", pieces);
        return out;
    }

    private Map<String,Object> insertPiece(Map<String,Object> doc, String batch, int seq,
            BigDecimal kg, Long bagId, String source, String user, LocalDateTime now) {
        String code = trim(doc.get("产品编码"));
        String qr = qrTextOf(code, batch, kg.doubleValue());
        if (bagId != null) qr = SemiBagCode.withBagId(qr, bagId);
        Long id = jdbc.queryForObject("INSERT INTO dbo.wo_semi_print (混料单号, 工单号, 工单行号, 序号, 产品编码, 产品名称,"
                        + " 规格型号, 计量单位, 批次号, 重量, 二维码内容, 来源, asp_user1, asp_time1, asp_cancel, asp_print)"
                        + " OUTPUT inserted.id VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'N',0)", Long.class,
                doc.get("混料单号"), trim(doc.get("工单号")), intOf(doc.get("工单行号")), seq,
                code, trim(doc.get("产品名称")), trim(doc.get("规格型号")), trim(doc.get("计量单位")),
                batch, kg, qr, source.isEmpty() ? "MANUAL" : source, user, now);
        if (id == null || id <= 0) throw new IllegalStateException("本锅复称记录已变动，请刷新后核对");
        return Map.ofEntries(Map.entry("行id", id), Map.entry("序号", seq), Map.entry("重量", kg.doubleValue()),
                Map.entry("批次号", batch), Map.entry("二维码内容", qr), Map.entry("生产日期", dateOf(now)),
                Map.entry("打印次数", 0), Map.entry("打印时间", ""), Map.entry("领料单号", ""),
                Map.entry("操作人", user), Map.entry("创建时间", tsOf(now)));
    }

    /** 整锅重称时同时作废原件及其复称流水，保留审计记录。领用或灌料后禁止撤回。 */
    @Transactional
    public int undoPiece(long id, String user) {
        if (id <= 0) return 0;
        String no = MixData.first(jdbc.queryForList("SELECT 混料单号 FROM dbo.wo_semi_print WHERE id=?",String.class,id));
        if (no == null) throw new IllegalStateException("该件不存在，不能重新过秤");
        SemiReweigh.lockActivePot(jdbc, no);
        var ids = jdbc.queryForList("SELECT id FROM dbo.wo_semi_print WITH (UPDLOCK,ROWLOCK)"
                + " WHERE 混料单号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id", Long.class, no);
        if (!ids.contains(id)) throw new IllegalStateException("该件不存在，不能重新过秤");
        for (long piece : ids) {
            int changed = jdbc.update("UPDATE dbo.wo_semi_print SET asp_cancel='Y',asp_user2=?,asp_time2=GETDATE() WHERE id = ?"
                    + " AND ISNULL(asp_cancel,'N') <> 'Y' AND ISNULL(领料单号,N'') = N''"
                    + " AND NOT EXISTS (SELECT 1 FROM dbo.wo_frame_label WHERE 半成品件id=?)", user,piece,piece);
            if (changed != 1) throw new IllegalStateException("本锅有成品已领走或已灌料，不能重新过秤");
            reweigh.cancel(piece,user);
        }
        // 旧签名只对撤回前的重量和水分有效。与作废件和复称流水同一事务，重称后必须重新确认。
        jdbc.update("UPDATE dbo.wo_mixing_list SET 确认人=NULL,asp_user2=?,asp_time2=?"
                + " WHERE 单据编号=? AND 标记='Y' AND ISNULL(asp_cancel,'N')<>'Y' AND 确认人 IS NOT NULL",
                user, MixData.factoryNow(), no);
        return ids.size();
    }

    /**
     * 记一次**标签**打印:{@code asp_print + 1}(补打印也算)。
     *
     * @param id 件行 id
     * @return 更新后该件的打印次数(0 = 行不存在)
     */
    public int markPrinted(long id) {
        if (id <= 0) return 0;
        try {
            if (jdbc.update("UPDATE dbo.wo_semi_print SET asp_print = ISNULL(asp_print,0) + 1,"
                    + " asp_user2 = COALESCE(asp_user2, asp_user1), asp_time2 = GETDATE() WHERE id = ?"
                    + " AND ISNULL(asp_cancel,'N') <> 'Y'", id) == 0) return 0;
            Integer n = jdbc.queryForObject(
                    "SELECT ISNULL(asp_print,0) FROM dbo.wo_semi_print WHERE id = ?", Integer.class, id);
            return n == null ? 0 : n;
        } catch (Exception e) {
            log.warn("半成品标签打印次数累加失败(不影响出纸):件id={} {}", id, e.getMessage());
            return 0;
        }
    }

    // ═══════════════════════ 小工具 ═══════════════════════

    /**
     * 旧码及新袋码的前三段。重量为空时仅返回单据级前缀。
     */
    static String qrTextOf(String code, String batch, double weight) {
        String c = trim(code);
        String b = trim(batch);
        if (c.isEmpty()) return "";
        if (!(weight > 0)) return b.isEmpty() ? c : c + "|" + b;
        String w = java.math.BigDecimal.valueOf(weight).setScale(4, RoundingMode.HALF_UP)
                .stripTrailingZeros().toPlainString();
        return c + "|" + b + "|" + w;
    }

    /** 产品编码 → 存货档案(规格型号/计量单位);取不到就给空,不影响单据打开 */
    private Map<String, Object> invOf(String code) {
        String c = trim(code);
        if (c.isEmpty()) return Map.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT ISNULL(规格型号,N'') AS 规格型号, ISNULL(计量单位,N'') AS 计量单位 FROM dbo.bs_inv"
                        + " WHERE 存货编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", c);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    /** 列表行里的「工单号#行号」→ 工单行抬头(产品编码/名称/生产线/批号);一次批量查 */
    private Map<String, Map<String, Object>> woIndexOf(List<Map<String, Object>> rows) {
        Set<String> nos = new LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String no = trim(r.get("工单号"));
            if (!no.isEmpty()) nos.add(no);
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (nos.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(nos.size(), "?"));
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(pl_no,N'') AS pl_no, ISNULL(pl_xc,0) AS pl_xc, ISNULL(dm,N'') AS dm,"
                        + " ISNULL(mc,N'') AS mc, ISNULL(scx,N'') AS scx, ISNULL(lot_no,N'') AS lot_no"
                        + " FROM dbo.plang WHERE pl_no IN (" + in + ") AND ISNULL(asp_cancel,'N') <> 'Y'",
                nos.toArray())) {
            out.put(trim(r.get("pl_no")) + "#" + intOf(r.get("pl_xc")), r);
        }
        return out;
    }

    /**
     * 日期列 → {@code yyyy-MM-dd}(标签上的「生产日期」)。
     *
     * <p>取的是**这件称重那一刻**({@code asp_time1}),不是打印当天 —— 用户口径
     * 「后面补打印的都是第一次生成的重量」,同理补打印也不该把生产日期改成补打那天。
     */
    private static String dateOf(Object o) {
        if (o == null) return "";
        try {
            if (o instanceof java.sql.Timestamp ts) return ts.toLocalDateTime().toLocalDate().toString();
            if (o instanceof java.time.LocalDate d) return d.toString();
            if (o instanceof java.time.LocalDateTime d) return d.toLocalDate().toString();
            if (o instanceof java.util.Date d) {
                return new java.sql.Timestamp(d.getTime()).toLocalDateTime().toLocalDate().toString();
            }
        } catch (RuntimeException e) {
            return "";
        }
        String s = trim(o);
        return s.length() >= 10 ? s.substring(0, 10) : s;
    }

    private static String tsOf(Object o) {
        if (o == null) return "";
        try {
            if (o instanceof java.sql.Timestamp ts) return ts.toLocalDateTime().format(TS);
            if (o instanceof java.time.LocalDateTime d) return d.format(TS);
            if (o instanceof java.util.Date d) {
                return new java.sql.Timestamp(d.getTime()).toLocalDateTime().format(TS);
            }
        } catch (RuntimeException e) {
            return "";
        }
        return trim(o);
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

    private static double dbl(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static int nullToInt(Integer v) {
        return v == null ? 0 : v;
    }

    private static BigDecimal round4(Object o) {
        return BigDecimal.valueOf(dbl(o)).setScale(4, RoundingMode.HALF_UP);
    }
}
