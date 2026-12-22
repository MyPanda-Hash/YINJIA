package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 全部已排产的毛需求。按 plang.id 计一次，成品排产数量不随工序、报工或请领变化。 */
@Service
public class ScheduledBomService {
    private final ScheduleBoardService board;
    private final WorkOrderBomService assembly;
    private final MixBomService mix;
    private final JdbcTemplate jdbc;

    public ScheduledBomService(ScheduleBoardService board, WorkOrderBomService assembly, MixBomService mix,
                               JdbcTemplate jdbc) {
        this.board = board;
        this.assembly = assembly;
        this.mix = mix;
        this.jdbc = jdbc;
    }

    public Map<String,Object> query(String login, Map<String,Object> filters) {
        if (login == null || login.isBlank()) throw new IllegalArgumentException("请先登录");
        Filter filter = new Filter(filters);
        // 筛选框只能进一步收窄范围，车间权限必须从当前登录人重新取。
        var scoped = board.today("all", "", board.workshopOf(login));
        var workshops = new TreeSet<String>();
        var lines = new TreeSet<String>();
        var statuses = new LinkedHashSet<String>();
        var orders = new LinkedHashMap<Long, Map<String,Object>>();
        var products = new LinkedHashMap<Long,String>();
        for (var row : scoped) {
            addOption(workshops, row.get("生产车间"));
            addOption(lines, row.get("生产线"));
            addOption(statuses, row.get("生产状态"));
            if (!filter.matches(row)) continue;
            long id = ((Number) row.get("行id")).longValue();
            if (orders.putIfAbsent(id, row) == null) products.put(id, text(row.get("产品编号")));
        }

        var boms = assembly.ofRows(products);
        var recipes = recipesFor(childCodes(boms.values()));
        Map<Long,Double> factors = recipes.isEmpty() ? Map.of() : mix.formingFactors(orders.keySet());
        var totals = new Totals();
        orders.forEach((id, row) -> totals.include(row, boms.get(id), recipes, factors.get(id)));
        return Map.of("汇总", totals.rows(), "异常", totals.issues, "工单行数", orders.size(),
                "车间列表", workshops, "产线列表", lines, "状态列表", statuses);
    }

    private static Set<String> childCodes(Collection<WorkOrderBomService.Bom> boms) {
        var codes = new LinkedHashSet<String>();
        for (var bom : boms) {
            for (var child : bom.lines()) codes.add(text(child.get("子件编码")));
        }
        return codes;
    }

    private Map<String,MixBomService.Doc> recipesFor(Set<String> children) {
        return mix.ofProducts(children.stream().filter(WoBomSheetService::isSemi).toList());
    }

    /** 每次展开按车间权限重取工单的 BOM，不接受客户端指定的任意存货编码。 */
    public Map<String,Map<String,Object>> currentStock(String login, long rowId, String orderNo) {
        if (login == null || login.isBlank()) throw new IllegalArgumentException("请先登录");
        String no = text(orderNo);
        if (rowId <= 0 || no.isEmpty()) throw new IllegalArgumentException("工单行已变更或作废，请重新查询");
        var order = board.today("all", no, board.workshopOf(login)).stream()
                .filter(r -> ((Number) r.get("行id")).longValue() == rowId && no.equals(text(r.get("加工单号"))))
                .findFirst().orElseThrow(() -> new IllegalArgumentException("工单行已变更或作废，请重新查询"));
        var boms = assembly.ofRows(Map.of(rowId, text(order.get("产品编号"))));
        var codes = childCodes(boms.values());
        for (var recipe : recipesFor(codes).values()) {
            for (var raw : recipe.lines()) codes.add(text(raw.get("物料编号")));
        }

        // 金蝶同步的现存量，按物料跨仓库、批次合计，包含负结存，不扣占用或工单需求。
        // 库存保持存货单位，与行需求折算的 kg 无关。档案取一行，避免重复档案放大数量。
        var stock = BomBatch.query(jdbc, codes, List::of, "(CAST(? AS nvarchar(4000)))", """
                SELECT q.requestKey,
                  ISNULL((SELECT SUM(k.yl) FROM dbo.kucun k
                          WHERE k.wzdm = q.requestKey AND ISNULL(k.asp_cancel,'N') <> 'Y'), 0) AS 当前库存,
                  ISNULL((SELECT TOP 1 i.计量单位 FROM dbo.bs_inv i
                          WHERE i.存货编码 = q.requestKey AND ISNULL(i.asp_cancel,'N') <> 'Y'
                          ORDER BY i.id), N'') AS 库存单位
                FROM (VALUES {keys}) q(requestKey)
                """);
        var result = new LinkedHashMap<String,Map<String,Object>>();
        stock.forEach((code, rows) -> result.put(code, rows.getFirst()));
        return result;
    }

    private static void addOption(Set<String> options, Object value) {
        if (!text(value).isEmpty()) options.add(text(value));
    }

    // 关键字与快速排产 scheduleFilter.js 同列、同分词规则，沿用从看板带来的筛选。
    private static final class Filter {
        private static final List<String> SEARCH = List.of("加工单号","工单行号","批次号","产品编号","品名","型号","生产线","排产班组","计划线");
        private final Map<String,Object> params;
        private final String[] tokens;
        private final String start;
        private final String end;

        Filter(Map<String,Object> params) {
            this.params = params;
            tokens = text(params.get("关键字")).toLowerCase(Locale.ROOT).split("(?U)\\s+");
            start = date(params.get("开始日期"));
            end = date(params.get("结束日期"));
            if (!end.isEmpty() && start.compareTo(end) > 0) throw new IllegalArgumentException("开始日期不能晚于结束日期");
        }

        boolean matches(Map<String,Object> row) {
            for (String key : List.of("生产车间", "生产线", "生产状态")) {
                String expected = text(params.get(key));
                if (!expected.isEmpty() && !expected.equals(text(row.get(key)))) return false;
            }
            String day = text(row.get("预开工日"));
            if (day.compareTo(start) < 0 || (!end.isEmpty() && (day.isEmpty() || day.compareTo(end) > 0))) return false;
            for (String token : tokens) {
                if (!token.isEmpty() && SEARCH.stream().noneMatch(key ->
                        text(row.get(key)).toLowerCase(Locale.ROOT).contains(token))) return false;
            }
            return true;
        }

        private static String date(Object value) {
            String date = text(value);
            try {
                return date.isEmpty() ? "" : LocalDate.parse(date).toString();
            } catch (DateTimeParseException e) {
                throw new IllegalArgumentException("日期格式无效");
            }
        }
    }

    private static final String ASM = "组装子件";
    private static final String MIX = "混料原料";
    private record Key(String kind, String code, String unit) {}

    private static class Totals {
        private final Map<Key,Group> groups = new LinkedHashMap<>();
        private final List<Map<String,Object>> issues = new ArrayList<>();

        void include(Map<String,Object> order, WorkOrderBomService.Bom bom, Map<String,MixBomService.Doc> recipes,
                     Double formingFactor) {
            var base = new LinkedHashMap<String,Object>();
            base.put("工单号", order.get("加工单号"));
            base.put("产品编码", order.get("产品编号"));
            base.put("产品名称", order.get("品名"));
            for (String field : List.of("行id","工单行号","批次号","排产数量","预开工日","生产车间","生产线","生产状态")) {
                base.put(field, order.get(field));
            }
            base.put("类别", ASM);
            BigDecimal planned = decimal(order.get("排产数量"));
            if (planned.signum() <= 0) {
                issue(base, "排产数量无效");
                return;
            }
            if (bom == null || bom.isEmpty()) {
                issue(base, "组装清单缺失或失效");
                return;
            }
            base.put("清单来源", bom.source());
            base.put("组装清单号", bom.docNo());
            base.put("组装版本", bom.version());
            for (var child : bom.lines()) {
                String code = text(child.get("子件编码"));
                var row = new LinkedHashMap<>(base);
                row.put("物料编码", code);
                row.put("物料名称", child.get("子件名称"));
                row.put("规格型号", child.get("子件规格"));
                row.put("损耗量", child.get("损耗量"));
                row.put("清单行序", child.get("行序"));
                var usage = decimal(child.get("标准用量"));
                if (!add(row, child.get("计量单位"), planned, usage)) continue;
                if (!WoBomSheetService.isSemi(code)) continue;

                var semi = new LinkedHashMap<>(base);
                semi.put("类别", MIX);
                semi.put("半成品编码", code);
                semi.put("半成品单耗", usage);
                semi.put("组装行序", child.get("行序"));
                var recipe = recipes.get(code);
                if (recipe == null || recipe.isEmpty()) {
                    issue(semi, "混料清单缺失或失效");
                    continue;
                }
                semi.put("混料清单号", recipe.docNo());
                semi.put("混料版本", recipe.version());
                // 先按工单行折算成型根数再展开原料，不能汇总后才取整。
                var mixBase = MixBomService.demandBase(planned, usage, recipe, formingFactor);
                for (var raw : recipe.lines()) {
                    var detail = new LinkedHashMap<>(semi);
                    detail.put("物料编码", raw.get("物料编号"));
                    detail.put("物料名称", raw.get("物料名称"));
                    detail.put("规格型号", raw.get("规格型号"));
                    detail.put("清单行序", raw.get("行序"));
                    // 清单异常只标记对应物料，其他工单与清单行仍按净用量展开。
                    if (raw.containsKey("允许误差百分比") && raw.get("允许误差百分比") == null) {
                        issue(detail, MixBomService.INVALID_TOLERANCE);
                        continue;
                    }
                    add(detail, raw.get("单位"), mixBase, decimal(raw.get("标准用量")));
                }
            }
        }

        private boolean add(Map<String,Object> row, Object rawUnit, BigDecimal base, BigDecimal usage) {
            String code = text(row.get("物料编码"));
            String unit = text(rawUnit);
            row.put("原单位", unit);
            row.put("单耗", usage);
            if (code.isEmpty()) return issue(row, "缺少物料编码");
            if (unit.isEmpty()) return issue(row, "缺少计量单位");
            if (usage.signum() <= 0) return issue(row, "单耗无效");

            // 保留原始单耗和单位。重量统一到 kg，件、套、米等不可互换的单位分行。
            BigDecimal amount = base.multiply(usage);
            switch (unit.toLowerCase(Locale.ROOT)) {
                case "kg", "kgs", "千克", "公斤" -> unit = "kg";
                case "g", "克" -> { unit = "kg"; amount = amount.movePointLeft(3); }
                case "mg", "毫克" -> { unit = "kg"; amount = amount.movePointLeft(6); }
                case "t", "吨" -> { unit = "kg"; amount = amount.movePointRight(3); }
            }
            row.put("单位", unit);
            row.put("行需求", amount);
            Key key = new Key(text(row.get("类别")), code.toUpperCase(Locale.ROOT), unit);
            groups.computeIfAbsent(key, ignored -> new Group()).add(row, amount);
            return true;
        }

        private boolean issue(Map<String,Object> row, String reason) {
            row.put("异常原因", reason);
            issues.add(row);
            return false;
        }

        List<Map<String,Object>> rows() {
            return groups.values().stream().map(Group::summary).toList();
        }
    }

    private static class Group {
        final List<Map<String,Object>> details = new ArrayList<>();
        final Set<Object> ids = new HashSet<>();
        BigDecimal total = BigDecimal.ZERO;

        void add(Map<String,Object> row, BigDecimal quantity) {
            details.add(row);
            ids.add(row.get("行id"));
            total = total.add(quantity);
        }

        Map<String,Object> summary() {
            var result = new LinkedHashMap<String,Object>();
            for (String key : List.of("类别","物料编码","物料名称","规格型号","单位")) {
                result.put(key, details.getFirst().get(key));
            }
            result.put("总计划用量", total);
            result.put("来源工单行数", ids.size());
            result.put("明细", details);
            return result;
        }
    }

    private static BigDecimal decimal(Object raw) {
        try {
            return new BigDecimal(text(raw));
        } catch (NumberFormatException e) {
            return BigDecimal.ZERO;
        }
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
