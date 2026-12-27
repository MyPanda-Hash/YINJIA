package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 生产按工单行逐料申请，仓库按申请逐轮发放。扫码暂存不再占一次工单需求。 */
@Service
public class WoPickDemandService {
    private final JdbcTemplate jdbc;
    private final WoPickProgressService progress;
    private final UnitQtyNormalizer units;

    public WoPickDemandService(JdbcTemplate jdbc, WoPickProgressService progress, UnitQtyNormalizer units) {
        this.jdbc = jdbc;
        this.progress = progress;
        this.units = units;
    }

    /** 与领料台账锁顺序固定为先工单行、后台账。必须在事务内调用。 */
    public void lockOrder(String wo, int line) {
        if (!lockOrderIfPresent(wo, line)) throw new IllegalStateException("工单行不存在，请刷新后重试");
    }

    /** 历史撤回切单遗留的请领允许清零和手工结单。申请、发料和退料仍要求工单存在。 */
    public boolean lockOrderIfPresent(String wo, int line) {
        var ids = jdbc.queryForList("""
                SELECT id FROM dbo.plang WITH (UPDLOCK, ROWLOCK)
                WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, Long.class, wo, line);
        if (ids.size() > 1) throw new IllegalStateException("工单行不唯一，请刷新后重试");
        return !ids.isEmpty();
    }

    // 按单号先筛有效组装出库单。退料按原出库单回溯，不能直接联出库明细，否则同料拆批会重复退回。
    private static final String MOVEMENTS = """
            WITH src AS (
                SELECT h.单据编号, CASE WHEN ISNULL(s.shr,N'')=N'' THEN 0 ELSE 1 END audited
                FROM dbo.bd_material_out h
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code=N'MATERIAL_OUT' AND s.doc_no=h.单据编号
                LEFT JOIN dbo.wo_pick_round r ON r.领料单号=h.单据编号 AND ISNULL(r.asp_cancel,'N')<>'Y'
                LEFT JOIN dbo.wo_pick_doc dr ON dr.id=r.台账id
                LEFT JOIN dbo.wo_pick_doc dl ON dl.领料单号=h.单据编号 AND ISNULL(dl.asp_cancel,'N')<>'Y'
                WHERE h.加工单号=? AND h.工单行号=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                  AND ISNULL(s.canceled,'N')<>'Y'
                  AND COALESCE(NULLIF(h.领料类型,N''), dr.领料类型, dl.领料类型, N'组装')=N'组装'
            ), flow AS (
                SELECT l.材料编码 code, src.audited stage, l.数量 qty
                FROM src JOIN dbo.bl_material_out l ON l.单据编号=src.单据编号
                WHERE ISNULL(l.asp_cancel,'N')<>'Y'
                UNION ALL
                SELECT a.物料编码, 2, a.退料数量
                FROM src JOIN dbo.wo_pick_return a ON a.领料单号=src.单据编号
                JOIN dbo.bd_material_ret t ON t.单据编号=a.退料单号
                JOIN dbo.yj_doc_status st ON st.panel_code=N'MATERIAL_RET' AND st.doc_no=t.单据编号
                WHERE src.audited=1 AND ISNULL(a.asp_cancel,'N')<>'Y' AND ISNULL(t.asp_cancel,'N')<>'Y'
                  AND ISNULL(st.canceled,'N')<>'Y' AND ISNULL(st.shr,N'')<>N''
            )
            SELECT code, SUM(CASE WHEN stage=0 THEN qty ELSE 0 END),
                         SUM(CASE WHEN stage=1 THEN qty ELSE 0 END),
                         SUM(CASE WHEN stage=2 THEN qty ELSE 0 END)
            FROM flow GROUP BY code
            """;

    public record Movement(BigDecimal draft, BigDecimal audited, BigDecimal returned) {
        static final Movement EMPTY = new Movement(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
        BigDecimal net() {
            return audited.subtract(returned).setScale(4, RoundingMode.HALF_UP).max(BigDecimal.ZERO);
        }
        BigDecimal free(BigDecimal limit, BigDecimal unissued) {
            return limit.subtract(unissued).subtract(draft).subtract(net()).setScale(4, RoundingMode.HALF_UP);
        }
    }

    public record AssemblyDemand(List<Map<String,Object>> rows, Map<String,Object> basis) {}

    /** 查询、锁内提交及重开共用同一工单行和报工口径，不读取客户端提供的前道数量。 */
    public AssemblyDemand assembly(Map<String,Object> wo, List<Map<String,Object>> bom) {
        var plan = decimal(wo.get("排产数量"));
        return assembly(text(wo.get("工单号")), ((Number)wo.get("工单行号")).intValue(), plan, bom, flowOf(wo,plan));
    }

    private List<ProcessFlow.Step> flowOf(Map<String,Object> wo, BigDecimal plan) {
        long id = ((Number)wo.get("行id")).longValue();
        return id > 0 ? ProcessFlow.steps(jdbc,text(wo.get("工单号")),id,plan.doubleValue(),
                text(wo.get("工艺路线"))) : List.of();
    }

    private record Allowance(double percent, BigDecimal base, Map<String,Object> basis) {}

    /** 仅影响生产请领。上道已审折成品只能抬高备料基数，比例在取大后只加一次。 */
    private Allowance allowance(BigDecimal planned, List<ProcessFlow.Step> flow,
                                java.util.function.Predicate<String> matches) {
        // 组装和装箱分开时取第一道的入口。没有对应工序或该工序排首道时按排产放宽。
        ProcessFlow.Step previous = null;
        for (int i = 0; i < flow.size(); i++) {
            if (!matches.test(flow.get(i).op())) continue;
            if (i > 0) previous = flow.get(i - 1);
            break;
        }
        double percent = ProductionSettingsService.overPercent(jdbc);
        var incoming = incomingQty(previous);
        var base = ProcessFlow.planLimit(planned.max(incoming), percent);
        var basis = Map.<String,Object>of("上道工序", previous == null ? "" : previous.op(),
                "上道已报工", previous == null ? 0d : previous.done(), "上道折成品", incoming,
                "按上道实绩", incoming.compareTo(planned) > 0, "允许超产比例", percent, "请领基数", base);
        return new Allowance(percent, base, basis);
    }

    /** 混料按对应的成品数调整整张配方，沿用成品单位精度。 */
    public Map<String,Object> mixBasis(Map<String,Object> wo) {
        return mixBasis(wo, flowOf(wo,decimal(wo.get("排产数量"))));
    }

    Map<String,Object> mixBasis(Map<String,Object> wo, List<ProcessFlow.Step> flow) {
        var planned = decimal(wo.get("排产数量"));
        var allowance = allowance(planned, flow, op -> op.contains("混料"));
        var result = new LinkedHashMap<>(allowance.basis());
        int digits = precision(wo);
        result.put("小数位数", digits);
        result.put("请领上限", allowance.base().setScale(digits, RoundingMode.DOWN).max(planned));
        return result;
    }

    AssemblyDemand assembly(String wo, int line, BigDecimal planned, List<Map<String,Object>> bom,
                            List<ProcessFlow.Step> flow) {
        var allowance = allowance(planned, flow, AsmInspEntry::isAsmOp);
        var base = allowance.base();
        var held = progress.reservations(wo, line);
        var movements = new TreeMap<String,Movement>(String.CASE_INSENSITIVE_ORDER);
        jdbc.query(MOVEMENTS, rs -> {
            movements.put(rs.getString(1).trim(), new Movement(decimal(rs.getBigDecimal(2)),
                    decimal(rs.getBigDecimal(3)), decimal(rs.getBigDecimal(4))));
        },wo,line);
        var rows = new ArrayList<Map<String,Object>>();
        for (var b : merge(bom)) {
            String code = text(b.get("物料编号"));
            boolean semi = code.toUpperCase(Locale.ROOT).contains("**TB");
            var unit = decimal(b.get("用量"));
            var need = semi ? BigDecimal.ZERO : unit.multiply(planned).setScale(4, RoundingMode.HALF_UP);
            // 先算可备料成品数，再乘合并单耗。计划内保留原需求的四位舍入。
            var actual = base.compareTo(planned) > 0 ? base.multiply(unit).setScale(4, RoundingMode.DOWN) : need;
            var limit = semi ? BigDecimal.ZERO : need.max(actual).setScale(precision(b), RoundingMode.DOWN);
            var movement = movements.getOrDefault(code, Movement.EMPTY);
            var pending = held.get(code);
            var unissued = pending == null ? BigDecimal.ZERO : pending.remainingQty();
            var free = semi ? BigDecimal.ZERO : movement.free(limit, unissued);
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("行序",rows.size()+1);
            row.put("物料编码",code);
            row.put("物料名称",b.get("物料名"));
            row.put("规格型号",b.get("物料规格"));
            row.put("计量单位",b.get("计量单位"));
            row.put("是否半成品",semi);
            row.put("单件用量",unit);
            row.put("总需求数量",need);
            row.put("允许超产比例",allowance.percent());
            row.put("请领上限",limit);
            row.put("待发数量",unissued);
            row.put("待审核数量",movement.draft());
            row.put("净已领数量",movement.net());
            row.put("已退数量",movement.returned());
            row.put("已扣减数量",limit.subtract(free));
            row.put("剩余数量",free.max(BigDecimal.ZERO));
            row.put("超额数量",free.negate().max(BigDecimal.ZERO));
            rows.add(row);
        }
        return new AssemblyDemand(rows, allowance.basis());
    }

    private static BigDecimal incomingQty(ProcessFlow.Step previous) {
        if (previous == null) return BigDecimal.ZERO;
        // 一切多沿用工序流转的整根、尾段和实际流入限制，普通工序直接按十进制换算。
        if (FormingPlan.cut(previous.op(), previous.rate()))
            return BigDecimal.valueOf(previous.doneBase()).setScale(4, RoundingMode.DOWN);
        return BigDecimal.valueOf(previous.done()).divide(BigDecimal.valueOf(previous.rate()), 4, RoundingMode.DOWN);
    }

    /** 同一编码可在 BOM 出现多处。统一单位后汇总单耗，禁止把一个输入量套用多次。 */
    public static Collection<Map<String,Object>> merge(List<Map<String,Object>> bom) {
        var byCode = new LinkedHashMap<String,Map<String,Object>>();
        for (var line : bom) {
            String code = text(line.get("物料编号")).toUpperCase(Locale.ROOT);
            var prev = byCode.putIfAbsent(code, new LinkedHashMap<>(line));
            if (prev == null) continue;
            if (!text(prev.get("计量单位")).equals(text(line.get("计量单位"))))
                throw new IllegalStateException("物料 " + code + " 的 BOM 计量单位不一致，请先核对");
            prev.put("用量",decimal(prev.get("用量")).add(decimal(line.get("用量"))));
        }
        return byCode.values();
    }

    public List<Map<String,Object>> select(List<Map<String,Object>> rows, Object input) {
        var choices = new HashMap<String,BigDecimal>();
        if (input instanceof List<?> list) for (Object item : list) {
            if (!(item instanceof Map<?,?> m)) throw new IllegalArgumentException("请领明细格式错误");
            String code = text(m.get("物料编码"));
            var qty = checkedQuantity(m.get("数量"));
            if (code.isEmpty() || choices.putIfAbsent(code,qty) != null)
                throw new IllegalArgumentException("物料编码为空或重复 " + code);
        }
        var selected = new ArrayList<Map<String,Object>>();
        for (var row : rows) {
            String code = text(row.get("物料编码"));
            var qty = choices.remove(code);
            if (qty == null || qty.signum() == 0) continue;
            if (Boolean.TRUE.equals(row.get("是否半成品"))) throw new IllegalStateException("半成品不需请领 " + code);
            if (text(row.get("计量单位")).isEmpty()) throw new IllegalStateException("请先补全物料计量单位 " + code);
            if (qty.compareTo(decimal(row.get("剩余数量"))) > 0) throw new IllegalStateException(
                    "物料 " + code + " 超出可请领数量，当前还可请领 " + row.get("剩余数量") + row.get("计量单位"));
            checkPrecision(qty,row);
            var b = new LinkedHashMap<String,Object>();
            b.put("物料编号",code);
            b.put("物料名",row.get("物料名称"));
            b.put("物料规格",row.get("规格型号"));
            b.put("计量单位",row.get("计量单位"));
            b.put("用量",row.get("单件用量"));
            b.put("需求数量",qty);
            b.put("需求说明","本批请领");
            selected.add(b);
        }
        if (!choices.isEmpty()) throw new IllegalStateException("物料不在当前工单 BOM 中 " + choices.keySet());
        if (selected.isEmpty()) throw new IllegalArgumentException("请至少填写一项请领数量");
        return selected;
    }

    /** 结单释放的未发量可能已用于另一张申请，重开时须再次占用。 */
    public static void checkOrder(List<Map<String,Object>> rows, Map<String,WoPickProgressService.Balance> balances,
                                  boolean reopen) {
        var capacities = new TreeMap<String,BigDecimal>(String.CASE_INSENSITIVE_ORDER);
        for (var row : rows) capacities.put(text(row.get("物料编码")),
                decimal(row.get("剩余数量")).subtract(decimal(row.get("超额数量"))));
        balances.forEach((code,b) -> {
            var remaining = b.remainingQty();
            if (code.toUpperCase(Locale.ROOT).contains("**TB") || remaining.signum() <= 0) return;
            // 其他批次超发后，仓库仍可按已开申请发料。重开才需要重新占额。
            if (!capacities.containsKey(code) || (reopen && capacities.get(code).compareTo(remaining) < 0))
                throw new IllegalStateException("物料 " + code + " 已超出工单可请领量或 BOM 已变更，请核对申请");
        });
    }

    public void checkIssue(Map<String,Object> item, double qty) {
        if (qty > 0) checkPrecision(BigDecimal.valueOf(qty),item);
    }

    private int precision(Map<String,Object> row) {
        return units.unitOf(row).isEmpty() ? UnitPrecision.MAX_DECIMALS : units.decimalsOf(row);
    }

    private void checkPrecision(BigDecimal qty, Map<String,Object> row) {
        if (qty.stripTrailingZeros().scale() > precision(row))
            throw new IllegalArgumentException("数量不符合计量单位精度，请核对 " + row.getOrDefault("物料编码",row.get("编码")));
    }

    public static double quantity(Object raw) {
        return checkedQuantity(raw).doubleValue();
    }

    static BigDecimal checkedQuantity(Object raw) {
        try {
            var q = new BigDecimal(text(raw));
            if (q.signum() >= 0 && q.stripTrailingZeros().scale() <= 4 && q.compareTo(BigDecimal.TEN.pow(14))<0)
                return q;
        } catch (NumberFormatException ignored) { }
        throw new IllegalArgumentException("数量必须为非负数，最多四位小数");
    }

    public static String revision(Object... fields) {
        try {
            byte[] bytes = Arrays.deepToString(fields).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    public static String issueVersion(WoPickDocService.PickDoc doc, List<Map<String,Object>> items) {
        return revision(doc.id(),doc.state(),doc.outNo(),doc.deptCode(),items);
    }

    public static void checkVersion(Map<String,Object> body, WoPickDocService.PickDoc doc, List<Map<String,Object>> items) {
        if (!issueVersion(doc,items).equals(body.get("revision")))
            throw new IllegalStateException("发料明细已变化或客户端版本过旧，请刷新后重试");
    }

    private static BigDecimal decimal(Object value) {
        if (value == null) return BigDecimal.ZERO;
        return value instanceof BigDecimal n ? n : new BigDecimal(value.toString());
    }
    private static String text(Object v) { return Objects.toString(v,"").trim(); }
}
