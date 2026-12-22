package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 电脑端物料表。按工单行读取直属组装用料，混料按所选半成品子件行计算。
 */
@Service
public class WoBomSheetService {

    /** 清单类型:组装物料表(与前端菜单/页签同名,不许改成英文,见 ADR-0001) */
    public static final String KIND_ASM = "组装";
    /** 清单类型:混料物料表 */
    public static final String KIND_MIX = "混料";

    /** 半成品标记的**唯一判据**:子件编码以 {@code **TB} 结尾(大小写不敏感) */
    private static final String SEMI_MARK = "**TB";

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String LAYOUT_A4_TABLE = "A4_TABLE";

    private final JdbcTemplate jdbc;
    private final WorkOrderBomService asmBom;
    private final MixBomService mixBom;

    public WoBomSheetService(JdbcTemplate jdbc, WorkOrderBomService asmBom, MixBomService mixBom) {
        this.jdbc = jdbc;
        this.asmBom = asmBom;
        this.mixBom = mixBom;
    }

    /**
     * 一条工单行(物料表的**身份** = 工单号 + 行号)。
     *
     * @param id          行id(= {@code plang.id},临时 BOM {@code wo_bom.工单行id} 认的就是它)
     * @param productCode 产品编码({@code plang.dm})
     * @param spec        产品规格({@code plang.gg})
     * @param planQty     工单行的成品排产数量({@code plang.pl_sl})，混料另按配方和成型工序折算
     */
    public record Line(long id, String woNo, int lineNo, String productCode, String productName,
                       String spec, double planQty) { }

    // ═══════════════════════════ 取数:工单行 ═══════════════════════════

    public List<Line> lines(String orderNo, int lineNo) {
        String no = trim(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请输入工单号");
        StringBuilder sql = new StringBuilder(
                "SELECT id, pl_no, pl_xc, dm, mc, gg, pl_sl FROM dbo.plang"
                        + " WHERE pl_no = ? AND ISNULL(asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        args.add(no);
        if (lineNo > 0) {
            sql.append(" AND pl_xc = ?");
            args.add(lineNo);
        }
        sql.append(" ORDER BY pl_xc");
        List<Line> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(sql.toString(), args.toArray())) {
            out.add(new Line(longOf(r.get("id")), trim(r.get("pl_no")), intOf(r.get("pl_xc")),
                    trim(r.get("dm")), trim(r.get("mc")), trim(r.get("gg")), dbl(r.get("pl_sl"))));
        }
        return out;
    }

    /** 列表页/接口直出的工单行(键名与前端既有页面一致) */
    public List<Map<String, Object>> lineViews(String orderNo, int lineNo) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Line l : lines(orderNo, lineNo)) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", l.id());
            v.put("工单号", l.woNo());
            v.put("工单行号", l.lineNo());
            v.put("产品编码", l.productCode());
            v.put("产品名称", l.productName());
            v.put("产品规格", l.spec());
            v.put("排产数量", l.planQty());
            out.add(v);
        }
        return out;
    }

    public Map<String, Object> preview(String orderNo, int lineNo, long rowId, String kind, String semiId) {
        List<Line> rows = lines(orderNo, lineNo).stream().filter(r -> r.id() == rowId).toList();
        if (rows.size() != 1 || rows.getFirst().lineNo() != lineNo) {
            throw new IllegalArgumentException("工单行已变更或作废，请重新查询");
        }
        Line line = rows.getFirst();
        Map<String, Object> out = switch (kind) {
            case KIND_ASM -> asmPreview(line);
            case KIND_MIX -> mixPreview(line, semiId);
            default -> throw new IllegalArgumentException("请选择物料表类型");
        };
        out.put("预览标识", signature(out));
        return out;
    }

    public Map<String, Object> forPrint(String orderNo, int lineNo, long rowId, String kind,
                                        String semiId, String token) {
        if (token == null || token.isBlank() || kind == null) {
            throw new IllegalArgumentException("请重新预览物料表");
        }
        Map<String, Object> now = preview(orderNo, lineNo, rowId, kind, semiId);
        if (!Boolean.TRUE.equals(now.get("可打印")) || !token.equals(now.get("预览标识"))) {
            throw new IllegalStateException("物料表已变更，请核对新预览后再打印");
        }
        return now;
    }

    /** 只给已核对过的打印站任务补图。预览数据、预览标识及本机打印仍使用原始八列。
     * 商品码与前端 productCardQrText 一致，工单用料不带物料批号和箱数。
     * 图片与列键分开，避免旧代理把整串 PNG 当成文字画到纸上。
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> stationTable(Map<String, Object> verified) {
        var sheet = new LinkedHashMap<>((Map<String, Object>) verified.get("纸面"));
        var columns = new ArrayList<>((List<Map<String, Object>>) sheet.get("列"));
        String codeKey = KIND_MIX.equals(verified.get("清单类型")) ? "物料编号" : "子件编码";
        columns.add(1, col("二维码", "二维码", 10, "center"));
        sheet.put("列", columns);
        Map<String, String> images = new LinkedHashMap<>();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (var source : (List<Map<String, Object>>) verified.get("明细")) {
            var row = new LinkedHashMap<>(source);
            String code = trim(row.get(codeKey));
            if (!code.isEmpty()) row.put("二维码图", images.computeIfAbsent(code,
                    c -> PrintQrImage.dataUrl("0@" + c, 4, com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M)));
            rows.add(row);
        }
        return Map.of("纸面", sheet, "明细", rows);
    }

    /** 组装物料表:整份组装 BOM 直接出(临时工单 = 它自己的 BOM) */
    private Map<String, Object> asmPreview(Line line) {
        WorkOrderBomService.Bom bom = asmBom.ofRow(line.id(), line.productCode());
        List<Map<String, Object>> rows = new ArrayList<>();
        if (!bom.isEmpty()) {
            for (Map<String, Object> b : bom.lines()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("行序", strOf(intOf(b.get("行序"))));
                r.put("子件编码", trim(b.get("子件编码")));
                r.put("子件名称", trim(b.get("子件名称")));
                r.put("子件规格", trim(b.get("子件规格")));
                r.put("计量单位", trim(b.get("计量单位")));
                r.put("标准用量", fmt(dbl(b.get("标准用量"))));
                r.put("损耗量", fmt(dbl(b.get("损耗量"))));
                r.put("备注", trim(b.get("备注")));
                rows.add(r);
            }
        }
        Map<String, Object> out = base(line, KIND_ASM);
        out.put("BOM", bomView(bom));
        out.put("半成品可选", List.of());
        out.put("半成品", null);
        out.put("需求基数", 0d);
        out.put("超额数量", "");
        out.put("明细", rows);
        out.put("纸面", sheet(line, KIND_ASM, bom, null, null, 0d));
        if (rows.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", "当前产品未维护组装物料清单");
        } else {
            out.put("可打印", true);
            out.put("提示", "");
        }
        return out;
    }

    /** 混料物料表:组装 BOM → `**TB` 半成品 → 该半成品的《混料物料清单》 */
    private Map<String, Object> mixPreview(Line line, String semiId) {
        WorkOrderBomService.Bom asm = asmBom.ofRow(line.id(), line.productCode());
        List<Map<String, Object>> semis = semisOf(asm);
        Map<String, Object> out = base(line, KIND_MIX);
        out.put("BOM", bomView(asm));
        out.put("半成品可选", semiViews(semis));

        String want = trim(semiId);
        Map<String, Object> semi = null;
        String stop = "";
        if (asm.isEmpty()) {
            stop = "当前产品未维护组装物料清单";
        } else if (semis.isEmpty()) {
            stop = "当前组装清单没有混料半成品";
        } else if (!want.isEmpty()) {
            for (Map<String, Object> s : semis) {
                if (trim(s.get("子件行id")).equals(want)) { semi = s; break; }
            }
            if (semi == null) {
                throw new IllegalStateException("半成品已变更，请重新选择");
            }
        } else if (semis.size() == 1) {
            semi = semis.get(0);
        } else {
            stop = "请选择混料半成品";
        }

        MixBomService.Doc mix = null;
        double base = 0d;
        List<Map<String, Object>> rows = new ArrayList<>();
        if (semi != null) {
            String semiNo = trim(semi.get("子件编码"));
            double perUnit = dbl(semi.get("标准用量"));
            // 清单失效、缺单位或误差配置错误时保留具体原因，预览仍可打开，打印受限。
            String mixErr = "";
            try {
                mix = mixBom.of(semiNo);
            } catch (IllegalStateException e) {
                mix = new MixBomService.Doc("", "", "", "", "", "", List.of());
                mixErr = trim(e.getMessage()).replace(MixBomService.INVALID_TOLERANCE, "投料误差配置无效");
                if (mixErr.isEmpty()) mixErr = "混料物料清单已作废";
            }
            base = mixBom.demandBase(line.id(), mix, line.planQty(), perUnit);
            if (stop.isEmpty()) {
                if (!mixErr.isEmpty()) {
                    stop = mixErr;
                } else if (mix.isEmpty()) {
                    stop = "未维护混料物料清单";
                } else if (mix.lines().isEmpty()) {
                    // 清单本身在(不是"没维护"),但一行明细都没有 ⇒ 说清楚,别让人以为系统坏了
                    stop = "混料物料清单没有明细";
                } else {
                    for (Map<String, Object> m : mix.lines()) {
                        double unitUse = dbl(m.get("标准用量"));
                        Map<String, Object> r = new LinkedHashMap<>();
                        r.put("行序", strOf(intOf(m.get("行序"))));
                        r.put("物料编号", trim(m.get("物料编号")));
                        r.put("物料名称", trim(m.get("物料名称")));
                        r.put("规格型号", trim(m.get("规格型号")));
                        r.put("单位", trim(m.get("单位")));
                        r.put("添加比例", trim(m.get("添加比例")));
                        r.put("标准用量", plain(unitUse));
                        r.put("应配量", fmt(MixBomService.netRequirement(unitUse, base)));
                        rows.add(r);
                    }
                }
            }
        }
        Map<String, Object> semiView = semi == null ? null : semiView(semi);
        out.put("半成品", semiView);
        out.put("需求基数", base);
        out.put("超额数量", ""); // 兼容旧接口，操作员预览与打印均不下发投料误差。
        out.put("明细", rows);
        out.put("纸面", sheet(line, KIND_MIX, asm, semiView, mix, base));
        if (!stop.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", stop);
        } else if (rows.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", "混料物料清单没有明细");
        } else {
            out.put("可打印", true);
            out.put("提示", "");
        }
        return out;
    }

    /** 组装 BOM 里的直属半成品(编码以 `**TB` 结尾) */
    static boolean isSemi(String code) {
        return trim(code).toUpperCase(java.util.Locale.ROOT).endsWith(SEMI_MARK);
    }

    private static List<Map<String, Object>> semisOf(WorkOrderBomService.Bom bom) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (bom == null || bom.isEmpty()) return out;
        for (Map<String, Object> b : bom.lines()) {
            String code = trim(b.get("子件编码"));
            if (!isSemi(code)) continue;
            out.add(b);
        }
        return out;
    }

    private static List<Map<String, Object>> semiViews(List<Map<String, Object>> semis) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> s : semis) out.add(semiView(s));
        return out;
    }

    private static Map<String, Object> semiView(Map<String, Object> s) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("子件行id", trim(s.get("子件行id")));
        v.put("行序", intOf(s.get("行序")));
        v.put("编码", trim(s.get("子件编码")));
        v.put("名称", trim(s.get("子件名称")));
        v.put("规格", trim(s.get("子件规格")));
        v.put("单件用量", dbl(s.get("标准用量")));
        v.put("计量单位", trim(s.get("计量单位")));
        return v;
    }

    private static Map<String, Object> base(Line line, String kind) {
        Map<String, Object> wo = new LinkedHashMap<>();
        wo.put("行id", line.id());
        wo.put("工单号", line.woNo());
        wo.put("工单行号", line.lineNo());
        wo.put("产品编码", line.productCode());
        wo.put("产品名称", line.productName());
        wo.put("产品规格", line.spec());
        wo.put("排产数量", line.planQty());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工单", wo);
        out.put("清单类型", kind);
        return out;
    }

    private static Map<String, Object> bomView(WorkOrderBomService.Bom bom) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("来源", bom == null ? "" : bom.source());
        v.put("单据编号", bom == null ? "" : bom.docNo());
        v.put("版本号", bom == null ? "" : bom.version());
        v.put("数据来源", bom == null ? "" : bom.origin());
        return v;
    }

    // ═══════════════════════════ 纸面(标题 + 抬头 + 列定义) ═══════════════════════════

    private static Map<String, Object> sheet(Line line, String kind, WorkOrderBomService.Bom bom,
                                             Map<String, Object> semi, MixBomService.Doc mix,
                                             double base) {
        boolean isMix = KIND_MIX.equals(kind);
        String product = join(line.productCode(), line.productName());
        List<Map<String, Object>> head = new ArrayList<>();
        head.add(put("工单号", line.woNo()));
        head.add(put("行号", strOf(line.lineNo())));
        if (isMix) {
            head.add(put("成品", product));
            head.add(put("混料半成品", semi == null ? "" : join(str(semi.get("编码")), str(semi.get("名称")))));
            head.add(put("排产数量", fmt(line.planQty())));
            head.add(put("半成品需求基数", fmt(base)));
            head.add(put("混料清单单号", mix == null ? "" : mix.docNo()));
            head.add(put("版本号", mix == null ? "" : mix.version()));
        } else {
            head.add(put("产品编码", line.productCode()));
            head.add(put("产品名称", line.productName()));
            head.add(put("产品规格", line.spec()));
            head.add(put("BOM来源", bomSourceLabel(bom)));
            head.add(put("清单单号", bom == null ? "" : bom.docNo()));
            head.add(put("版本号", bom == null ? "" : bom.version()));
        }
        Map<String, Object> sheet = new LinkedHashMap<>();
        sheet.put("版式", LAYOUT_A4_TABLE);
        sheet.put("标题", isMix ? "混料物料表" : "组装物料表");
        sheet.put("抬头", head);
        Map<String, Object> cont = new LinkedHashMap<>();
        cont.put("左", line.woNo() + " #" + line.lineNo());
        cont.put("右", isMix
                ? join(product, semi == null ? "" : str(semi.get("编码")))
                : join(product, bom == null ? "" : bom.docNo()));
        sheet.put("续页", cont);
        sheet.put("列", isMix ? MIX_COLUMNS : ASM_COLUMNS);
        return sheet;
    }

    private static String bomSourceLabel(WorkOrderBomService.Bom bom) {
        if (bom == null || bom.source() == null || bom.source().isBlank()) return "";
        return bom.temporary() ? "临时工单用料" : "标准组装物料清单";
    }

    /** 组装表 8 列(与「物料清单」弹窗同序;宽 = 相对权重,浏览器按可用宽分) */
    private static final List<Map<String, Object>> ASM_COLUMNS = List.of(
            col("行序", "行序", 5, "center"),
            col("子件编码", "子件编码", 13, "left"),
            col("子件名称", "子件名称", 19, "left"),
            col("子件规格", "子件规格", 18, "left"),
            col("计量单位", "计量单位", 7, "center"),
            col("标准用量", "标准用量", 9, "right"),
            col("损耗量", "损耗量", 8, "right"),
            col("备注", "备注", 12, "left"));

    /** 混料表 8 列(方案 §2 列名一字不改) */
    private static final List<Map<String, Object>> MIX_COLUMNS = List.of(
            col("行序", "行序", 5, "center"),
            col("原料编码", "物料编号", 13, "left"),
            col("原料名称", "物料名称", 19, "left"),
            col("规格型号", "规格型号", 16, "left"),
            col("单位", "单位", 6, "center"),
            col("添加比例", "添加比例", 9, "center"),
            col("单支标准用量", "标准用量", 11, "right"),
            col("本工单应配量", "应配量", 11, "right"));

    private static Map<String, Object> col(String title, String key, int width, String align) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("标题", title);
        m.put("键", key);
        m.put("宽", width);
        m.put("对齐", align);
        return m;
    }

    private static Map<String, Object> put(String label, String value) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("标签", label);
        m.put("值", value == null ? "" : value);
        return m;
    }

    // ═══════════════════════════ 预览标识(打印前的"清单没变"凭据) ═══════════════════════════

    /** 直接签入有序的预览数据，包含完整抬头、版本、子件行、用量和所有明细。 */
    static String signature(Map<String, Object> preview) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(JSON.writeValueAsBytes(preview));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException | com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("无法生成物料表预览标识", e);
        }
    }

    // ═══════════════════════════ 小工具(与其他 Service 同口径) ═══════════════════════════

    /** 数量 → 纸面字符串:最多 6 位小数、去尾零(1.0000 → "1"、0.0081 → "0.0081") */
    static String fmt(double v) {
        if (!Double.isFinite(v)) return "0";
        BigDecimal b = BigDecimal.valueOf(v).setScale(6, RoundingMode.HALF_UP).stripTrailingZeros();
        String s = b.toPlainString();
        return s.isEmpty() ? "0" : s;
    }

    private static String plain(double v) {
        return BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
    }

    private static String join(String a, String b) {
        String x = trim(a), y = trim(b);
        if (x.isEmpty()) return y;
        if (y.isEmpty()) return x;
        return x + " " + y;
    }

    private static String strOf(int v) {
        return String.valueOf(v);
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static String trim(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static int intOf(Object v) {
        if (v instanceof Number n) return n.intValue();
        try {
            return v == null ? 0 : Integer.parseInt(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static long longOf(Object v) {
        if (v instanceof Number n) return n.longValue();
        try {
            return v == null ? 0 : Long.parseLong(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static double dbl(Object v) {
        if (v instanceof Number n) return n.doubleValue();
        try {
            return v == null ? 0d : Double.parseDouble(String.valueOf(v).replace(",", "").trim());
        } catch (NumberFormatException e) {
            return 0d;
        }
    }
}
