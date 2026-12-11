package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工单物料表(组装 / 混料)的**唯一取数口径**(2026-12-11)。
 *
 * <p>方案:`docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md`;
 * 实现契约(接口/纸面载荷/数量口径):`docs/development/工单物料表扫码与打印-20261211.md`。
 *
 * <h3>一张工单行 = 一个产品,两张纸</h3>
 * <ul>
 *   <li><b>组装物料表</b>:直接复用 {@link WorkOrderBomService#ofRow} ——
 *       **临时工单 {@code wo_bom} 优先 → 产品标准组装 BOM 兜底**,行顺序也用它,
 *       与「物料清单」弹窗、生产领料、报工三处**同一份取数**(不要另写一套 SQL);</li>
 *   <li><b>混料物料表</b>:先在同一份组装 BOM 里找标记 {@code **TB} 的**直属半成品**,再按该半成品编码
 *       走 {@link MixBomService#of} 取《混料物料清单》。一个工单行可能有多个半成品 ⇒ 由调用方
 *       用 {@code semiCode} 指定一个,服务端校验它确实属于本工单行的组装 BOM(方案 §3)。</li>
 * </ul>
 *
 * <h3>混料数量口径(只在这里算一遍)</h3>
 * <pre>
 *   半成品需求基数 = 工单排产数量(plang.pl_sl) × 该半成品在组装 BOM 里的标准用量
 *   原料应配量     = 半成品需求基数 × 混料清单行的「标准用量」
 * </pre>
 * ⚠ 混料清单的 {@code 标准用量} **已经**乘过 {@code 1 + 超额数量%/100} 并按存货单位(kg/t)换算过
 * (见 {@link MixBomService} 类注释)。**不要再乘一次超额比例**,也不要把「添加比例」当用量 ——
 * 方案 §2 的算例(排产 100 × 每件 2 支 × 单支 0.0644kg = 12.88kg)就是按这个口径得出的。
 *
 * <h3>纸面数据为什么由服务端拼</h3>
 * 方案 §2 末段要求「手机和电脑打印同一工单行、同一清单类型时,物料、列值和顺序一致」。
 * 三条出纸链路(手机站点 / 电脑本机 / 打印代理)如果各自格式化数字、各自排它那一版的列,
 * 迟早会不一致 ⇒ 这里一次性产出
 * {@code 纸面}(标题 + 抬头 + 列定义 + 续页文案)与 {@code 明细}(**值一律字符串**),
 * 前端浏览器纸面与 PowerShell 代理都只是"照着画",不再做任何取数/换算/四舍五入。
 */
@Service
public class WoBomSheetService {

    /** 清单类型:组装物料表(与前端菜单/页签同名,不许改成英文,见 ADR-0001) */
    public static final String KIND_ASM = "组装";
    /** 清单类型:混料物料表 */
    public static final String KIND_MIX = "混料";

    /** 半成品标记的**唯一判据**:子件编码以 {@code **TB} 结尾(大小写不敏感) */
    private static final String SEMI_MARK = "**TB";

    /** 纸面版式:代理端据此选 `Send-TableSheetToPrinter`(A4 纵向通用表格) */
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
     * @param planQty     排产数量({@code plang.pl_sl};混料基数就乘它)
     */
    public record Line(long id, String woNo, int lineNo, String productCode, String productName,
                       String spec, double planQty) { }

    // ═══════════════════════════ 取数:工单行 ═══════════════════════════

    /**
     * 按工单号(+可选行号)取**有效**工单行。
     *
     * <p>作废行({@code asp_cancel='Y'})不返回 —— 二维码指向作废行时由调用方提示「核对二维码」,
     * 不能把作废行的 BOM 当成现役打出去。
     *
     * @param orderNo 工单号;空 ⇒ 抛 400
     * @param lineNo  工单行号;{@code <=0} = 全部行
     * @return 按行号升序;查不到返回空列表(不抛错,列表页据此给"没找到这张工单")
     */
    public List<Line> lines(String orderNo, int lineNo) {
        String no = trim(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请先扫描或输入工单号");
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

    /**
     * 按工单号 + 行号定位**唯一**一行。
     *
     * <p>行号缺省({@code <=0})时:只有一行就直接用它(手机扫到没有行号的老工单码也能直达),
     * 多行则要求先选 —— **绝不替现场猜第一行**(猜错就把料打到别的产品上,与扫码混料同一口径)。
     */
    public Line lineOf(String orderNo, int lineNo) {
        String no = trim(orderNo);
        List<Line> rows = lines(no, lineNo);
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("没有找到这张工单的有效行:" + no
                    + (lineNo > 0 ? " #" + lineNo : "") + "(可能已作废,请核对二维码)");
        }
        if (lineNo > 0) return rows.get(0);
        if (rows.size() > 1) {
            throw new IllegalArgumentException("这张工单有 " + rows.size() + " 行,请先选一行再预览");
        }
        return rows.get(0);
    }

    // ═══════════════════════════ 预览(纸面 + 明细) ═══════════════════════════

    /**
     * 生成一张物料表的**预览**(= 出纸内容的唯一真源)。
     *
     * @param line     工单行
     * @param kind     {@link #KIND_ASM} / {@link #KIND_MIX};其它值按组装处理(空串 = 组装,与页面默认页签一致)
     * @param semiCode 混料表要打的半成品编码(空 = 自动:本行只有一个半成品时直接用它,多个则要求先选)
     * @return 见实现文件 §二 的接口契约;{@code 可打印=false} 时 {@code 提示} 是给人看的原因
     */
    public Map<String, Object> preview(Line line, String kind, String semiCode) {
        String k = mixKind(kind) ? KIND_MIX : KIND_ASM;
        return mixKind(kind) ? mixPreview(line, semiCode) : asmPreview(line);
    }

    private static boolean mixKind(String kind) {
        String k = trim(kind);
        return KIND_MIX.equals(k) || "MIX".equalsIgnoreCase(k) || "混料物料表".equals(k);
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
        out.put("纸面", sheet(line, KIND_ASM, bom, null, null, 0d, ""));
        if (rows.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", "当前产品未维护组装物料清单");
        } else {
            out.put("可打印", true);
            out.put("提示", "");
        }
        out.put("预览标识", signature(line, KIND_ASM, bom, null, 0d, rows));
        return out;
    }

    /** 混料物料表:组装 BOM → `**TB` 半成品 → 该半成品的《混料物料清单》 */
    private Map<String, Object> mixPreview(Line line, String semiCode) {
        WorkOrderBomService.Bom asm = asmBom.ofRow(line.id(), line.productCode());
        List<Map<String, Object>> semis = semisOf(asm);
        Map<String, Object> out = base(line, KIND_MIX);
        out.put("BOM", bomView(asm));
        out.put("半成品可选", semiViews(semis));

        String want = trim(semiCode);
        Map<String, Object> semi = null;
        String stop = "";
        if (asm.isEmpty()) {
            stop = "当前产品未维护组装物料清单";
        } else if (semis.isEmpty()) {
            stop = "当前产品的组装物料清单里没有半成品(**TB)子件";
        } else if (!want.isEmpty()) {
            for (Map<String, Object> s : semis) {
                if (trim(s.get("子件编码")).equalsIgnoreCase(want)) { semi = s; break; }
            }
            if (semi == null) {
                // 方案 §3:有多个混料半成品时,服务端必须校验所选目标属于该工单行的组装 BOM
                throw new IllegalArgumentException("所选半成品「" + want + "」不属于这张工单行的组装物料清单");
            }
        } else if (semis.size() == 1) {
            semi = semis.get(0);
        } else {
            stop = "这个工单行有 " + semis.size() + " 个混料半成品,请先选一个再打印";
        }

        MixBomService.Doc mix = null;
        double base = 0d;
        List<Map<String, Object>> rows = new ArrayList<>();
        if (semi != null) {
            String semiNo = trim(semi.get("子件编码"));
            double perUnit = dbl(semi.get("标准用量"));
            base = round4(line.planQty() * perUnit);
            // 取混料清单:@link MixBomService#of 在「清单被『删除单据』作废、行还在」时会抛
            // IllegalStateException(带一句"已被删除,不能再取料"的人话)。预览是只读动作,
            // 这里把它降级成**提示**(不把整页打成 500),打印仍会被「可打印=false」挡住。
            String mixErr = "";
            try {
                mix = mixBom.of(semiNo);
            } catch (IllegalStateException e) {
                mix = new MixBomService.Doc("", "", "", "", "", "", List.of());
                mixErr = trim(e.getMessage());
                if (mixErr.isEmpty()) mixErr = "半成品「" + semiNo + "」的混料物料清单已被删除,不能再取料";
            }
            if (stop.isEmpty()) {
                if (!mixErr.isEmpty()) {
                    stop = mixErr;
                } else if (mix.isEmpty()) {
                    stop = "半成品「" + semiNo + "」没有维护混料物料清单";
                } else if (mix.lines().isEmpty()) {
                    // 清单本身在(不是"没维护"),但一行明细都没有 ⇒ 说清楚,别让人以为系统坏了
                    stop = "半成品「" + semiNo + "」的混料物料清单(" + mix.docNo() + ")没有明细行";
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
                        r.put("标准用量", fmt(unitUse));
                        // 本工单应配量 = 半成品需求基数 × 单支标准用量(标准用量已含超额、已按存货单位换算)
                        r.put("应配量", fmt(round4(base * unitUse)));
                        rows.add(r);
                    }
                }
            }
        }
        String overage = overageOf(mix);
        Map<String, Object> semiView = semi == null ? null : semiView(semi);
        out.put("半成品", semiView);
        out.put("需求基数", base);
        out.put("超额数量", overage);
        out.put("明细", rows);
        out.put("纸面", sheet(line, KIND_MIX, asm, semiView, mix, base, overage));
        if (!stop.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", stop);
        } else if (rows.isEmpty()) {
            out.put("可打印", false);
            out.put("提示", "这个半成品的混料物料清单没有明细行");
        } else {
            out.put("可打印", true);
            out.put("提示", "");
        }
        out.put("预览标识", signature(line, KIND_MIX, asm, semiView, base, rows));
        return out;
    }

    /** 组装 BOM 里的直属半成品(编码以 `**TB` 结尾) */
    private static List<Map<String, Object>> semisOf(WorkOrderBomService.Bom bom) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (bom == null || bom.isEmpty()) return out;
        for (Map<String, Object> b : bom.lines()) {
            String code = trim(b.get("子件编码"));
            if (!code.toUpperCase(java.util.Locale.ROOT).endsWith(SEMI_MARK)) continue;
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
        v.put("编码", trim(s.get("子件编码")));
        v.put("名称", trim(s.get("子件名称")));
        v.put("规格", trim(s.get("子件规格")));
        v.put("单件用量", dbl(s.get("标准用量")));
        v.put("计量单位", trim(s.get("计量单位")));
        return v;
    }

    /** 混料清单的「超额数量%」(表头展示用;清单里逐行存,取第一行 —— 同一张清单各行一致) */
    private static String overageOf(MixBomService.Doc mix) {
        if (mix == null || mix.lines() == null) return "";
        for (Map<String, Object> m : mix.lines()) {
            String v = trim(m.get("超额数量"));
            if (!v.isEmpty()) return v;
        }
        return "";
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
                                             double base, String overage) {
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
            head.add(put("超额比例", overage.isEmpty() ? "" : overage + "%"));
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

    /** 组装表 8 列(与「物料清单」弹窗同序;宽 = 相对权重,代理/浏览器各自按可用宽分) */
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

    /**
     * 预览标识 = 预览内容的 sha256(前 32 位十六进制)。
     *
     * <p>用途(方案 §3「打印时校验当前预览标识」):现场预览完到点打印之间,清单可能被人改了
     * (混料清单重新归档 / 组装 BOM 换版本 / 排产数量调整)⇒ 打印时服务端**重算**一遍再比,
     * 不一致就让人重新确认,避免打出一张与屏幕不一样的纸。
     *
     * <p>参与计算的只有**会印在纸上的东西**:工单行身份 + 清单类型 + 清单来源/单号/版本 +
     * 半成品 + 需求基数 + 每一行明细的全部值。不含时间戳/操作人(否则同一个预览每次都变)。
     */
    private static String signature(Line line, String kind, WorkOrderBomService.Bom bom,
                                    Map<String, Object> semi, double base,
                                    List<Map<String, Object>> rows) {
        StringBuilder sb = new StringBuilder();
        sb.append(line.id()).append('|').append(line.woNo()).append('|').append(line.lineNo())
                .append('|').append(line.productCode()).append('|').append(fmt(line.planQty()))
                .append('|').append(kind)
                .append('|').append(bom == null ? "" : bom.source())
                .append('|').append(bom == null ? "" : bom.docNo())
                .append('|').append(bom == null ? "" : bom.version())
                .append('|').append(semi == null ? "" : str(semi.get("编码")))
                .append('|').append(semi == null ? "" : str(semi.get("单件用量")))
                .append('|').append(fmt(base));
        for (Map<String, Object> r : rows) {
            sb.append('\n');
            for (Map.Entry<String, Object> e : r.entrySet()) {
                sb.append(e.getKey()).append('=').append(str(e.getValue())).append(';');
            }
        }
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(sb.toString().getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : d) hex.append(String.format("%02x", b));
            return hex.substring(0, 32);
        } catch (Exception e) {
            // 理论上不会发生(SHA-256 是 JDK 内置);真发生了也不能让预览挂掉,退回内容摘要
            return Integer.toHexString(sb.toString().hashCode());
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

    private static double round4(double v) {
        return BigDecimal.valueOf(v).setScale(4, RoundingMode.HALF_UP).doubleValue();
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
