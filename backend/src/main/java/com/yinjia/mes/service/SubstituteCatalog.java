package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;
import java.util.regex.Pattern;

/** 成型配方替代规则的两种商品参照。只读当前账套，参照与保存共用同一份判据。 */
record SubstituteCatalog(Set<String> materials, Set<String> rods) {
    private static final Pattern ROD = Pattern.compile("(?i)(?:-TB)?(?:\\*{1,2}|-)?TB$");
    private static final Set<String> RAW_ROOTS = Set.of("原材料", "原料", "自制材料", "功能料-颗粒", "功能料-粉末");
    private static final Set<String> WEIGHT = Set.of("KG", "G", "千克", "公斤", "克");

    static boolean isRod(String code) {
        return ROD.matcher(code.trim()).find();
    }

    static boolean barredMaterial(String code) {
        return isRod(code) || code.toUpperCase(Locale.ROOT).contains("**TB");
    }

    static String productKey(String code) {
        return ROD.matcher(code.trim()).replaceFirst("").trim().toUpperCase(Locale.ROOT);
    }

    static SubstituteCatalog load(JdbcTemplate jdbc) {
        var groups = jdbc.queryForList("""
                SELECT 编码,名称,上级编码 FROM dbo.bs_material_group
                WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0
                """);
        var inventory = jdbc.queryForList("""
                SELECT 存货编码,所属类别,商品类别编码,计量单位,
                       CASE WHEN EXISTS (SELECT 1 FROM dbo.rd_prod_info_head p
                           WHERE p.产品编号=i.存货编码 AND ISNULL(p.asp_cancel,'N')<>'Y')
                           THEN 1 ELSE 0 END AS 已登记产品,
                       COUNT(*) OVER (PARTITION BY 存货编码) AS 档案数
                FROM dbo.bs_inv i
                WHERE ISNULL(asp_cancel,N'N')<>N'Y' AND ISNULL(停用,0)=0 AND ISNULL(状态,N'')<>N'停用'
                """);
        var recipe = jdbc.queryForList("""
                SELECT DISTINCT 物料编号 FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N')<>'Y'
                """, String.class);
        return classify(groups, inventory, new HashSet<>(recipe));
    }

    private static String value(Map<String,Object> row, String key) {
        return Objects.toString(row.get(key), "").trim();
    }

    // 分类同步可能迟于商品。只对未分类的称重商品，用已知原料同系列编码或配方用料补证。
    // 如 YJ-ZX-005/007/008 分类为空，系列里的 YJ-ZX-001 至 004 已归「原材料 → 胶粉」。
    private static String series(String code) {
        int pos = code.lastIndexOf('-');
        return pos <= 0 ? "" : code.substring(0, pos).toUpperCase(Locale.ROOT);
    }

    static SubstituteCatalog classify(List<Map<String,Object>> groups, List<Map<String,Object>> inventory,
                                      Set<String> recipe) {
        var rawIds = new HashSet<String>();
        var rawNames = new HashSet<>(RAW_ROOTS);
        int size;
        do {
            size = rawIds.size();
            for (var group : groups) {
                String id = value(group,"编码"), name = value(group,"名称");
                if (!id.isEmpty() && (RAW_ROOTS.contains(name) || rawIds.contains(value(group,"上级编码")))) {
                    rawIds.add(id);
                    if (!name.isEmpty()) rawNames.add(name);
                }
            }
        } while (rawIds.size() != size);

        var rods = new LinkedHashSet<String>();
        var paired = new HashSet<String>();
        var raw = new LinkedHashSet<String>();
        var rawSeries = new HashSet<String>();
        var pending = new ArrayList<String>();
        for (var item : inventory) {
            String code = value(item,"存货编码");
            if (code.isEmpty() || !"1".equals(value(item,"档案数"))) continue;
            if (isRod(code)) {
                rods.add(code);
                paired.add(productKey(code));
            }
        }
        for (var item : inventory) {
            String code = value(item,"存货编码"), unit = value(item,"计量单位").toUpperCase(Locale.ROOT);
            if (code.isEmpty() || unit.isEmpty() || !"1".equals(value(item,"档案数"))
                    || barredMaterial(code) || "1".equals(value(item,"已登记产品"))
                    || paired.contains(productKey(code))) continue;
            String category = value(item,"所属类别"), id = value(item,"商品类别编码");
            if (category.contains("成品") || category.contains("炭棒") || category.equals("裸棒")) continue;
            if (id.isEmpty() ? rawNames.contains(category) : rawIds.contains(id)) {
                raw.add(code);
                if (WEIGHT.contains(unit) && !series(code).isEmpty()) rawSeries.add(series(code));
            } else if (recipe.contains(code) || (id.isEmpty() && category.isEmpty() && WEIGHT.contains(unit))) {
                pending.add(code);
            }
        }
        for (String code : pending) if (recipe.contains(code) || rawSeries.contains(series(code))) raw.add(code);
        return new SubstituteCatalog(raw, rods);
    }

    void applyTo(List<Map<String,Object>> fields) {
        for (var field : fields) {
            Object key = field.get("dataName");
            if ("原物料编号".equals(key) || "替代物料编号".equals(key))
                field.put("filter", Map.of("存货编码", materials));
            else if ("不可替代产品".equals(key))
                field.put("filter", Map.of("存货编码", rods));
        }
    }
}
