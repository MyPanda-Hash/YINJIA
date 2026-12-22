package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 「混料物料清单」({@code bs_mix_bom},面板 {@code MIX_BOM})的**唯一取数口径**(2026-11-18)。
 *
 * <h3>为什么要有这个类</h3>
 * 2026-11-18 用户口径:
 * <ul>
 *   <li>「生成工单领料的时候,关联物料清单生成混料领料单,从根据物料清单领料改为根据混料物料清单生成。」</li>
 *   <li>「扫码混料也是一样,扫工单码查询对应的物料清单,带出需要称重的物料,带入的bom从物料清单改为
 *       混料物料清单。」</li>
 * </ul>
 * 两条链路(生成工单领料 → 混料领料单;手机扫码 → 扫码混料)以前各读各的表
 * ({@code bs_asm_bom} 半成品那张 / 遗留 {@code mate}),同一套配方要维护两处、还常不一致。
 * 现在**都收口到本类**,以后改定位键/单位换算/排序只改这一处。
 *
 * <h3>定位键</h3>
 * {@code bs_mix_bom.产品编号} 是清单的定位键 —— **一个产品只有一张清单**(2026-12-04 用户口径:
 * 「一个物料有多个配方,按最新的配方来覆盖;混料物料清单只保留一个bom」,见
 * {@link ProcBomArchiveSyncService})。{@code 烧结类型} 只是「这张清单从哪来」的来源标记
 * (烧结工艺清单 / X烧结工艺清单),**不是**定位键;同一产品的多张旧清单已由归档同步合并/作废。
 * 清单里的产品编号是**原始产品编码**:归档时已剥掉烧结单的 {@code -tb} 后缀,也不带半成品的
 * {@code **TB} 标记。所以取数时把调用方给的编码归一成候选集再查:
 * <pre>
 *   C-87**TB   → C-87      (半成品编码:工单领料按半成品找它的混料配方)
 *   A-48-41-tb → A-48-41   (烧结工艺清单里的写法)
 *   T410       → T410      (成品编码:扫码混料按工单产品找)
 * </pre>
 * 若历史上仍留着同产品多张(迁移脚本尚未跑到的库),取数按「版本号倒序 → 单据编号倒序」
 * 取最新那张,**不把多张的行合并**(合并会把同一物料算两遍)。
 *
 * <h3>用量口径(与领料/称重两端共用)</h3>
 * 普通烧结清单里的「单支含量g」是切割前一根成型炭棒的用量(2026-12-08 起 = 烧结单表头「理论最高灌料重量g」
 * × 该行「添加比例」,归档时算好,见 {@link ProcBomArchiveSyncService#contentOf}),
 * 而生产领料单/电子秤按**存货档案的计量单位**记账(粉料多是 kg)。
 * 清单沿用「超额数量」列保存允许投料误差百分比，默认 3，0 表示不允许偏差。
 * 误差用于核对投料，领料和混料计划都按单支净用量计算。
 * <pre>
 *   单支需求g = 单支含量g
 *   标准用量  = 单支需求g 按存货单位换算
 *   应投/需求 = 标准用量 × 需求基数（普通烧结取本工单行的成型计划根数）
 * </pre>
 * 单位换算:
 * <ul>
 *   <li>单位 kg / 千克 / 公斤 ⇒ ÷1000</li>
 *   <li>单位 t / 吨 ⇒ ÷1,000,000</li>
 *   <li>单位 mg / 毫克 ⇒ ×1000</li>
 *   <li>其它(g / 支)保留原值。正用量行缺单位时不能据此领料或投料。</li>
 * </ul>
 * 该换算与测试库演示数据脚本 {@code tools/seed-test-mix-bom-20261118.sql} 的落数口径一致
 * (单支约 190~200 g,kg 料按 /1000 记账)。
 *
 * <p>清单里的「添加比例 / 设计添加量」是配方口径(百分比),**不参与**领料量计算,只随行带回供展示。
 */
@Service
public class MixBomService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(MixBomService.class);
    /** 面板码(与 {@link ProcBomArchiveSyncService#PANEL_MIX_BOM} 同一张面板) */
    public static final String PANEL = ProcBomArchiveSyncService.PANEL_MIX_BOM;
    static final int DEFAULT_TOLERANCE_PERCENT = 3;
    static final String INVALID_TOLERANCE = "允许投料误差应在 0% 到 100% 之间";

    private final JdbcTemplate jdbc;
    /** 迁移是否已加「超额数量」列(缺列时按默认 3% 算,不让扫码/领料 500) */
    private volatile Boolean overageColumn;

    public MixBomService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 一张有效的混料物料清单(抬头 + 归一化明细行)。
     *
     * @param docNo       清单单据编号(号池 MIX)
     * @param productCode 清单上的产品编号(已是原始编码)
     * @param productName 产品名称
     * @param sinterType  烧结类型(**来源标记**,烧结工艺清单 / X烧结工艺清单 —— 不是定位键,一个产品只有一张清单)
     * @param sourceNo    产生本清单的烧结单号(溯源自 {@code 来源单号})
     * @param lines       明细行(见 {@link #rowsOf(String)} 的键)
     */
    public record Doc(String docNo, String productCode, String productName, String sinterType,
                      String sourceNo, String version, List<Map<String, Object>> lines) {
        public boolean isEmpty() { return lines == null || lines.isEmpty(); }
    }

    /**
     * 按产品编码取混料物料清单。
     *
     * @param productCode 工单产品编码 / 半成品编码 / 烧结单调用的产品编号(自动归一,见类注释)
     * @return 永远非 null;没维护时 {@link Doc#isEmpty()} = true(调用方据此给"没有维护用料"的提示)
     */
    public Doc of(String productCode) {
        String code = str(productCode);
        Doc doc = ofProducts(List.of(code)).get(code);
        if (doc != null) {
            // 清单是克，秤读数是千克。空单位直接沿用克数会把一锅重量放大 1000 倍。
            // 仅校验单张取料路径，批量查询仍能列出有问题的原配方供排查。
            for (var line : doc.lines()) {
                checkTolerance(doc.docNo(), line);
                if (str(line.get("单位")).isEmpty() && num(line.get("标准用量")) > 0)
                    throw new IllegalStateException("混料清单 " + doc.docNo() + " 的物料 " + line.get("物料编号")
                            + " 缺少计量单位，请先核对存货档案并补齐单位");
            }
            return doc;
        }
        List<String> codes = candidates(code);
        if (!codes.isEmpty()) {
            String in = String.join(",", java.util.Collections.nCopies(codes.size(), "?"));
            List<Map<String, Object>> orphans = jdbc.queryForList(
                    "SELECT TOP 1 b.[单据编号] AS no FROM dbo.bs_mix_bom b"
                            + " WHERE b.[产品编号] IN (" + in + ")"
                            + "   AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                            + "   AND ISNULL(b.[状态],N'启用') <> N'停用'",
                    codes.toArray());
            if (!orphans.isEmpty()) {
                throw new IllegalStateException("该产品的混料物料清单「" + str(orphans.getFirst().get("no"))
                        + "」已被删除,不能再取料:请到 数据建模 → 物料及价格 → 混料物料清单 重新维护"
                        + "(或重新归档对应烧结工艺清单)");
            }
        }
        return emptyDoc();
    }

    /** 批量读取与单行共用最新有效版本。无有效版本的半成品留给汇总页逐行标异常。 */
    public Map<String,Doc> ofProducts(Collection<String> products) {
        String col = "CAST(? AS nvarchar(4000))";
        var heads = BomBatch.query(jdbc, products, code -> {
            var keys = new ArrayList<>(candidates(code));
            while (keys.size() < 3) keys.add(code);
            return keys;
        }, "(" + col + "," + col + "," + col + ")", """
                SELECT q.requestKey, h.* FROM (VALUES {keys}) q(requestKey,baseCode,plainCode)
                CROSS APPLY (
                  SELECT TOP 1 b.[单据编号] AS no, b.[产品编号] AS prod, ISNULL(b.[产品名称],N'') AS pname,
                    ISNULL(b.[烧结类型],N'') AS stype, ISNULL(b.[来源单号],N'') AS src,
                    MAX(ISNULL(b.[版本号],N'')) AS ver
                  FROM dbo.bs_mix_bom b
                  WHERE b.[产品编号] IN (q.requestKey,q.baseCode,q.plainCode)
                    AND ISNULL(b.asp_cancel,'N') <> 'Y' AND ISNULL(b.[状态],N'启用') <> N'停用'
                    AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code = 'MIX_BOM'
                                    AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
                  GROUP BY b.[单据编号], b.[产品编号], b.[产品名称], b.[烧结类型], b.[来源单号]
                  ORDER BY MAX(ISNULL(b.[版本号],N'')) DESC, b.[单据编号] DESC
                ) h
                """);
        var byNo = linesByDoc(heads.values().stream().map(rows -> str(rows.getFirst().get("no"))).toList());
        var result = new LinkedHashMap<String,Doc>();
        var versions = new java.util.HashMap<String,String>();
        heads.forEach((code, rows) -> {
            var doc = rows.getFirst();
            String no = str(doc.get("no"));
            String src = str(doc.get("src"));
            String ver = str(doc.get("ver"));
            if (ver.isEmpty()) ver = versions.computeIfAbsent(src, this::sourceVersionOf);
            result.put(code, new Doc(no, str(doc.get("prod")), str(doc.get("pname")),
                    str(doc.get("stype")), src, ver, byNo.getOrDefault(no, List.of())));
        });
        return result;
    }

    /**
     * 按「来源单号」回查源烧结工艺清单表头的**版本号**(混料物料清单表头版本号的历史兜底)。
     *
     * <p>只在清单自己的 `版本号` 为空时调用:同一张清单的版本号只有源单一个出处
     * (清单上的那一格是同步过去的副本),所以这里不去猜、也不取"最新归档",只认来源单号。
     * 查不到(源单已删/编码不是烧结单号)就给空串,调用方照旧留空。
     */
    private String sourceVersionOf(String sourceNo) {
        String no = str(sourceNo);
        if (no.isEmpty()) return "";
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT ISNULL(版本号, N'') AS ver FROM dbo.rd_mold_proc_head WHERE 单据编号 = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " UNION ALL"
                            + " SELECT ISNULL(版本号, N'') AS ver FROM dbo.rd_x_sinter_head WHERE 单据编号 = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", no, no);
            for (Map<String, Object> r : rows) {
                String ver = str(r.get("ver"));
                if (!ver.isEmpty()) {
                    log.debug("[混料物料清单] 表头版本号为空,按来源单 {} 补出 {}", no, ver);
                    return ver;
                }
            }
        } catch (RuntimeException e) {
            // 两张烧结头表缺失/字段被改名都不该让取料失败(清单本身是好的,只是版本号补不出来)
            log.warn("[混料物料清单] 回查来源单 {} 的版本号失败(表头留空,不影响取料):{}", no, e.getMessage());
        }
        return "";
    }

    /**
     * 归一化明细行(扫码混料 / 混料领料单共用一份取数)。
     *
     * <p>键与既有物料清单口径保持一致,调用方(明细页/扫料解锁/整单校验/生单)不必分辨来源:
     * <pre>
     *   物料编号 / 物料名称 / 规格型号 / 单位
     *   标准用量(单支净含量按存货单位换算) / 损耗量(混料清单没有该列 ⇒ 恒 0) / 备注
     *   单支含量g / 单支需求g / 允许误差百分比 / 超额数量(原配置) / 添加比例 / 设计添加量 / 物料种类 / 行序
     * </pre>
     * 同一物料在清单里出现多行时**只认第一行**(不累加,免得把重复录入算成两倍;与旧口径一致);
     * 没有物料编号的行跳过(扫不了码、也领不了料)。
     *
     * @param productCode 产品编码(自动归一候选,见类注释)
     */
    public List<Map<String, Object>> rowsOf(String productCode) {
        return of(productCode).lines();
    }

    /** 按清单单据编号取明细行(供 {@link #of(String)} 内部使用;也便于回填/自检直接按号取) */
    public List<Map<String, Object>> linesOf(String docNo) {
        String no = str(docNo);
        var lines = linesByDoc(List.of(no)).getOrDefault(no, List.of());
        lines.forEach(line -> checkTolerance(no, line));
        return lines;
    }

    private Map<String,List<Map<String,Object>>> linesByDoc(List<String> docs) {
        if (docs.isEmpty()) return Map.of();
        String overExpr = hasOverageColumn() ? "b.[超额数量]" : "NULL";
        var raw = BomBatch.query(jdbc, docs, List::of, "(CAST(? AS nvarchar(4000)))",
                "SELECT q.requestKey, " + overExpr + " AS overage, " + """
                ISNULL(b.[行序],0) AS seq, ISNULL(b.[物料种类],N'') AS kind,
                ISNULL(b.[物料编号],N'') AS code, ISNULL(b.[物料名称],N'') AS name,
                ISNULL(b.[添加比例],N'') AS ratio, ISNULL(b.[单支含量g],N'') AS content,
                ISNULL(b.[设计添加量],N'') AS design, ISNULL(b.[行备注],N'') AS memo,
                ISNULL(i.[存货名称],N'') AS invName, ISNULL(i.[规格型号],N'') AS invSpec,
                ISNULL(i.[计量单位],N'') AS invUnit
                FROM (VALUES {keys}) q(requestKey)
                JOIN dbo.bs_mix_bom b ON b.[单据编号] = q.requestKey AND ISNULL(b.asp_cancel,'N') <> 'Y'
                LEFT JOIN dbo.bs_inv i ON i.[存货编码] = b.[物料编号] AND ISNULL(i.asp_cancel,'N') <> 'Y'
                ORDER BY q.requestKey, ISNULL(b.[行序],999), b.id, i.id
                """);
        raw.replaceAll((no, rows) -> normalizeLines(rows));
        return raw;
    }

    private static List<Map<String,Object>> normalizeLines(List<Map<String,Object>> raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        java.util.Set<String> seen = new LinkedHashSet<>();
        for (Map<String, Object> r : raw) {
            String code = str(r.get("code"));
            if (code.isEmpty() || !seen.add(code)) continue;
            String unit = str(r.get("invUnit"));
            double grams = round6(num(r.get("content")));
            String overText = str(r.get("overage"));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("物料编号", code);
            v.put("物料名称", firstNonBlank(str(r.get("name")), str(r.get("invName")), code));
            v.put("规格型号", str(r.get("invSpec")));
            v.put("单位", unit);
            // 按克保留原有精度再换单位。若在吨或公斤上先截为六位，放大到整单时会丢量。
            v.put("标准用量", toStockQty(grams, unit));
            v.put("损耗量", 0d);
            v.put("备注", str(r.get("memo")));
            v.put("单支含量g", grams);
            v.put("单支需求g", grams);
            v.put("超额数量", overText.isEmpty() ? String.valueOf(DEFAULT_TOLERANCE_PERCENT) : overText);
            v.put("允许误差百分比", parseTolerance(overText));
            v.put("添加比例", str(r.get("ratio")));
            v.put("设计添加量", str(r.get("design")));
            v.put("物料种类", str(r.get("kind")));
            v.put("行序", intOf(r.get("seq")));
            out.add(v);
        }
        return out;
    }

    /** 配置的数字是百分数。只对空值应用默认值，错误配置不可静默放宽投料误差。 */
    public static double tolerancePercent(Object raw) {
        Double value = parseTolerance(raw);
        if (value == null) throw new IllegalArgumentException(INVALID_TOLERANCE);
        return value;
    }

    /** 与预排台账一样按工单行的路线取成型率，忽略当前工序、已报数量、投料率和已作废路线。 */
    public Map<Long,Double> formingFactors(Collection<Long> workOrderLineIds) {
        var ids = workOrderLineIds.stream().filter(id -> id != null && id > 0).map(String::valueOf).toList();
        var rows = BomBatch.query(jdbc, ids, List::of, "(CAST(? AS bigint))", """
                SELECT q.requestKey, MAX(r.换算率) AS factor
                FROM (VALUES {keys}) q(requestKey)
                JOIN dbo.plang p ON p.id=q.requestKey AND ISNULL(p.asp_cancel,'N')<>'Y'
                JOIN dbo.bs_route r ON r.工艺路线编码=p.工艺路线 AND r.工序名称=N'成型'
                  AND ISNULL(r.asp_cancel,'N')<>'Y' AND r.换算率>0
                WHERE ISNULL(p.工艺路线,N'')<>N''
                GROUP BY q.requestKey
                """);
        var result = new LinkedHashMap<Long,Double>();
        rows.forEach((id, factors) -> result.put(Long.valueOf(id), num(factors.getFirst().get("factor"))));
        return result;
    }

    private static boolean ordinary(Doc doc) {
        return doc != null && "烧结工艺清单".equals(str(doc.sinterType()));
    }

    /** 扫码、领料及物料表按同一工单行计算。X 烧结及未标来源的旧配方沿用原单支口径。 */
    public double demandBase(long workOrderLineId, Doc doc, double planQty, double semiUsage) {
        Double factor = ordinary(doc) && workOrderLineId > 0
                ? formingFactors(List.of(workOrderLineId)).get(workOrderLineId) : null;
        return demandBase(BigDecimal.valueOf(planQty), BigDecimal.valueOf(semiUsage), doc, factor)
                .setScale(4, RoundingMode.HALF_UP).doubleValue();
    }

    /** 已排产汇总传入批量读取的换算率。成型计划已包含件到根的换算，不能再乘一次组装单耗。 */
    public static BigDecimal demandBase(BigDecimal planQty, BigDecimal semiUsage, Doc doc, Double formingFactor) {
        if (!ordinary(doc) || formingFactor == null || formingFactor <= 0)
            return planQty.multiply(semiUsage);
        return formingFactor < 1 ? FormingPlan.roots(planQty, formingFactor)
                : planQty.multiply(BigDecimal.valueOf(formingFactor)).setScale(4, RoundingMode.HALF_UP);
    }

    /** 按存货单位计算整单净需求。先乘计划数，再按单据数量列的四位精度取舍。 */
    public static double netRequirement(double standard, double planQty) {
        return BigDecimal.valueOf(standard).multiply(BigDecimal.valueOf(planQty))
                .setScale(4, RoundingMode.HALF_UP).doubleValue();
    }

    // 批量排产读取时保留异常行，单张领料或投料则指出有问题的清单和物料。
    private static Double parseTolerance(Object raw) {
        if (raw instanceof Number n) {
            double percent = n.doubleValue();
            return percent >= 0 && percent <= 100 ? percent : null;
        }
        String s = str(raw);
        if (s.isEmpty()) return (double) DEFAULT_TOLERANCE_PERCENT;
        if (s.endsWith("%") || s.endsWith("％")) s = s.substring(0, s.length() - 1).trim();
        if (!s.matches("(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)")) return null;
        BigDecimal percent = new BigDecimal(s);
        return percent.compareTo(BigDecimal.valueOf(100)) <= 0 ? percent.doubleValue() : null;
    }

    private static void checkTolerance(String no, Map<String,Object> line) {
        if (line.get("允许误差百分比") == null)
            throw new IllegalStateException("混料清单 " + no + " 的物料 " + line.get("物料编号") + " " + INVALID_TOLERANCE);
    }

    /** 迁移是否已加「超额数量」列(结果缓存;迁移后需重启才生效 —— 重启本来就在部署流程里) */
    private boolean hasOverageColumn() {
        Boolean cached = overageColumn;
        if (cached != null) return cached;
        boolean ready;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('dbo.bs_mix_bom') AND name = N'超额数量'",
                    Integer.class);
            ready = n != null && n > 0;
        } catch (RuntimeException e) {
            ready = false;
        }
        overageColumn = ready;
        if (!ready) {
            log.warn("[混料物料清单] bs_mix_bom 缺「超额数量」列,按默认 {}% 计算;请执行 "
                    + "migrate-mix-bom-overage-20261208.sql 后重启", DEFAULT_TOLERANCE_PERCENT);
        }
        return ready;
    }

    // ═══════════════════════════ 归一化 / 换算 ═══════════════════════════

    /**
     * 产品编码 → 混料清单候选集(去重、保序)。
     *
     * <p>归一规则与前后端既有的「产品编号双形态」一致:去掉结尾的 {@code -tb}(大小写不敏感)
     * 与半成品标记 {@code **TB}(大小写不敏感),原值也一起作为候选(历史单可能两种写法都有)。
     */
    static List<String> candidates(String productCode) {
        String raw = str(productCode);
        if (raw.isEmpty()) return List.of();
        LinkedHashSet<String> out = new LinkedHashSet<>();
        out.add(raw);
        String base = raw.replaceAll("(?i)\\*\\*TB\\s*$", "").trim();
        out.add(base);
        String noTb = base.replaceAll("(?i)-tb\\s*$", "").trim();
        out.add(noTb);
        out.removeIf(s -> s == null || s.isBlank());
        return new ArrayList<>(out);
    }

    /**
     * 单支含量(g) → 该物料存货单位的单件用量。
     *
     * <p>见类注释「用量口径」:仅换算明确的重量单位。
     */
    static double toStockQty(double grams, String unit) {
        String u = str(unit).toLowerCase(Locale.ROOT).replace(" ", "");
        if (u.isEmpty()) return grams;
        if (u.equals("kg") || u.equals("千克") || u.equals("公斤") || u.equals("kgs"))
            return BigDecimal.valueOf(grams).movePointLeft(3).doubleValue();
        if (u.equals("t") || u.equals("吨")) return BigDecimal.valueOf(grams).movePointLeft(6).doubleValue();
        if (u.equals("mg") || u.equals("毫克")) return BigDecimal.valueOf(grams).movePointRight(3).doubleValue();
        return grams;
    }

    /** 文本数量 → double:支持 "19.9"、"1,234.5"、"324g"、"1/124"(取首个数字;解析不出 0) */
    static double num(Object raw) {
        if (raw instanceof Number n) return n.doubleValue();
        String s = str(raw);
        if (s.isEmpty()) return 0d;
        int slash = s.indexOf('/');
        if (slash > 0 && slash < s.length() - 1) {
            double a = num(s.substring(0, slash));
            double b = num(s.substring(slash + 1));
            return b == 0 ? 0d : a / b;
        }
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("-?\\d+(?:\\.\\d+)?").matcher(s.replace(",", ""));
        if (!m.find()) return 0d;
        try {
            return Double.parseDouble(m.group());
        } catch (NumberFormatException e) {
            return 0d;
        }
    }

    private static double round6(double v) {
        return BigDecimal.valueOf(v).setScale(6, RoundingMode.HALF_UP).doubleValue();
    }

    private static Doc emptyDoc() {
        return new Doc("", "", "", "", "", "", List.of());
    }

    private static String firstNonBlank(String... vals) {
        for (String v : vals) if (v != null && !v.isBlank()) return v;
        return "";
    }

    private static int intOf(Object v) {
        if (v instanceof Number n) return n.intValue();
        try {
            return v == null ? 0 : Integer.parseInt(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }
}
