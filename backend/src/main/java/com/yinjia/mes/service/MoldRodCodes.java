package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 成型清单按 BOM 炭棒号存储。只允许唯一归属，历史写法不能抢占别的产品的炭棒。 */
public final class MoldRodCodes {
    private MoldRodCodes() {}

    private static final String BOM = """
            WITH rods AS (
                SELECT LTRIM(RTRIM(h.产品编号)) AS product, LTRIM(RTRIM(d.物料编号)) AS rod
                FROM rd_prod_info_head h JOIN rd_prod_info_detail d ON h.单据编号=d.单据编号
                WHERE ISNULL(d.asp_cancel,'N')<>'Y' AND ISNULL(h.asp_cancel,'N')<>'Y'
                  AND NULLIF(LTRIM(RTRIM(h.产品编号)),N'') IS NOT NULL
                  AND UPPER(LTRIM(RTRIM(d.物料编号))) LIKE N'%_TB'
            )
            """;

    /** 无 BOM 对应时走旧规则。多个产品共用同一炭棒时不推测责任人。 */
    static String sourceProduct(JdbcTemplate jdbc, String code) {
        String rod = code.strip();
        if (rod.length() > 2 && key(rod).endsWith("TB")) {
            var products = jdbc.queryForList(BOM + "SELECT DISTINCT TOP (2) product FROM rods WHERE rod=?",
                    String.class, rod);
            if (!products.isEmpty()) return products.size() == 1 ? products.getFirst() : "";
        }
        return DevTaskService.baseProductCode(rod);
    }

    public static List<String> forProduct(JdbcTemplate jdbc, String code) {
        return code == null ? List.of() : forProducts(jdbc, List.of(code)).get(code);
    }

    public static Map<String,List<String>> forProducts(JdbcTemplate jdbc, List<String> codes) {
        return resolve(jdbc, codes, true);
    }

    /** 工单已知具体产品，多个产品共用同一物料仍要检验。不能反过来推断分发权限。 */
    static Map<String,List<String>> forWorkOrders(JdbcTemplate jdbc, List<String> codes) {
        return resolve(jdbc, codes, false);
    }

    private static String key(String s) {
        return s.strip().toUpperCase(Locale.ROOT);
    }

    private static Map<String,List<String>> resolve(JdbcTemplate jdbc, List<String> codes, boolean uniqueOwner) {
        Map<String,List<String>> result = new LinkedHashMap<>();
        var products = codes.stream().filter(c -> c != null && !c.isBlank()).map(String::strip).distinct().toList();
        Map<String,Map<String,String>> found = new LinkedHashMap<>();
        var taken = new java.util.HashSet<String>();
        // 唯一归属必须跨所有产品统计。聚合后再筛本页，避免重复展开 BOM 自关联。
        // 工单保留一棒多产品的明细口径。两条路径每产品至多 3 个参数。
        for (int start = 0; start < products.size(); start += 600) {
            var page = products.subList(start, Math.min(start + 600, products.size()));
            var args = new ArrayList<>(page);
            String productsInPage = "product IN (" + marks(page) + ")";
            String filter = uniqueOwner
                    ? "MAX(CASE WHEN " + productsInPage + " THEN 1 ELSE 0 END)=1"
                    : "rod IN (SELECT rod FROM rods WHERE " + productsInPage + ")";
            var forms = page.stream().flatMap(c -> DevTaskService.productCodeForms(c).stream()).distinct().toList();
            if (!forms.isEmpty()) {
                filter += " OR rod IN (" + marks(forms) + ")";
                args.addAll(forms);
            }
            String sql = uniqueOwner ? BOM + "SELECT rod, CASE WHEN COUNT(DISTINCT product)=1 THEN MAX(product) END AS ownerCode "
                    + "FROM rods GROUP BY rod HAVING " + filter + " ORDER BY rod"
                    : BOM + "SELECT DISTINCT rod, product AS ownerCode FROM rods WHERE " + filter + " ORDER BY rod";
            for (var row : jdbc.queryForList(sql, args.toArray())) {
                String rod = (String) row.get("rod");
                taken.add(key(rod));
                if (row.get("ownerCode") instanceof String owner)
                    found.computeIfAbsent(key(owner), k -> new LinkedHashMap<>()).putIfAbsent(key(rod), rod);
            }
        }
        for (String code : codes) {
            if (code == null || code.isBlank()) {
                result.put(code, List.of());
                continue;
            }
            var values = new LinkedHashMap<>(found.getOrDefault(key(code), Map.of()));
            for (String form : DevTaskService.productCodeForms(code)) {
                if (!taken.contains(key(form))) values.putIfAbsent(key(form), form);
            }
            if (!uniqueOwner) values.putIfAbsent(key(code), code.strip());
            result.put(code, List.copyOf(values.values()));
        }
        return result;
    }

    static String marks(List<String> forms) {
        return String.join(",", Collections.nCopies(forms.size(), "?"));
    }

    /** 同一炭棒的新旧工艺按版本选择，不同炭棒的工艺不能互相替代。 */
    static boolean multipleRods(java.util.stream.Stream<String> codes) {
        return codes.map(MoldStandards::baseCode).map(MoldRodCodes::key)
                .filter(c -> !c.isEmpty()).distinct().limit(2).count() > 1;
    }

    static Object[] panelArgs(String panel, List<String> forms) {
        var args = new ArrayList<String>();
        args.add(panel);
        args.addAll(forms);
        return args.toArray();
    }
}
