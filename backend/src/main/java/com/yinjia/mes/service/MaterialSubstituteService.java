package com.yinjia.mes.service;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 替代排除范围按工单产品和炭棒编码对应。候选只附加在原需求下，禁止反向或逐级推导。 */
@Service
public class MaterialSubstituteService {
    static final String PANEL = "MIX_SUBSTITUTE";
    private final JdbcTemplate jdbc;

    public MaterialSubstituteService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private static Set<String> codes(Collection<String> raw) {
        var result = new LinkedHashSet<String>();
        for (var code : raw) if (!text(code).isEmpty()) result.add(text(code));
        return result;
    }

    private static Set<String> products(Object raw) {
        return codes(Arrays.asList(text(raw).split("[,，、;；\\r\\n]+")));
    }

    static boolean allows(String product, Object include, Object exclude) {
        String code = text(product);
        String base = SubstituteCatalog.productKey(code);
        if (base.isEmpty() || products(exclude).stream().anyMatch(p -> base.equals(SubstituteCatalog.productKey(p)))) return false;
        // 旧白名单仍按完整编号匹配，避免意外扩大范围。
        return text(include).isEmpty() || products(include).stream().anyMatch(code::equalsIgnoreCase);
    }

    // 商品可能被停用、改单位或重复建档，显示、称量、发料均读取当前商品状态。
    private Map<String,Map<String,Object>> goods(Collection<String> codes) {
        var result = new HashMap<String,Map<String,Object>>();
        var keys = new ArrayList<>(codes);
        for (int from=0; from<keys.size(); from+=500) {
            var part = keys.subList(from, Math.min(from+500, keys.size()));
            var rows = jdbc.queryForList("""
                    SELECT 存货编码,存货名称,规格型号,计量单位 FROM dbo.bs_inv
                    WHERE ISNULL(asp_cancel,N'N')<>N'Y' AND ISNULL(停用,0)=0 AND ISNULL(状态,N'')<>N'停用'
                      AND 存货编码 IN (""" + marks(part.size()) + ")", part.toArray());
            for (var row : rows) {
                String code = text(row.get("存货编码"));
                result.put(code, result.containsKey(code) ? null : row);
            }
        }
        return result;
    }

    private static String marks(int n) {
        return String.join(",",Collections.nCopies(n,"?"));
    }

    private static boolean compatible(Map<String,Object> original, Map<String,Object> actual) {
        if (original == null || actual == null) return false;
        String unit = text(original.get("计量单位"));
        // 现有混料记录的物料编号/名称分别为 60 和 100 字。
        return !unit.isEmpty() && unit.equalsIgnoreCase(text(actual.get("计量单位")))
                && !SubstituteCatalog.barredMaterial(text(actual.get("存货编码")))
                && !SubstituteCatalog.barredMaterial(text(original.get("存货编码")))
                && text(actual.get("存货编码")).length() <= 60
                && text(actual.get("存货名称")).length() <= 100;
    }

    /** 只允许成对维护，同一方向的例外产品集中到一行；后端重新取名，杜绝手填名称串料。 */
    void prepare(List<Map<String,Object>> rows) {
        var refs = new LinkedHashSet<String>();
        for (var row : rows) {
            String from = text(row.get("原物料编号")), to = text(row.get("替代物料编号"));
            if (from.isEmpty() || to.isEmpty()) throw new IllegalArgumentException("请选择原物料和替代物料");
            if (from.equalsIgnoreCase(to)) throw new IllegalArgumentException("替代物料不能与原物料相同");
            refs.add(from);
            refs.add(to);
            for (String key : List.of("可替代产品","不可替代产品")) {
                var list = products(row.get(key));
                if (!text(row.get(key)).isEmpty() && list.isEmpty()) throw new IllegalArgumentException("请检查产品编码");
                refs.addAll(list);
                row.put(key,String.join(",",list));
            }
            row.put("原物料编号",from);
            row.put("替代物料编号",to);
            String enabled = text(row.get("是否启用替代规则"));
            row.put("是否启用替代规则", "true".equalsIgnoreCase(enabled) || "1".equals(enabled) || "是".equals(enabled));
        }
        if (rows.isEmpty()) return;
        var catalog = SubstituteCatalog.load(jdbc);
        var byCode = goods(refs);
        // 旧排除项可以保留或移除，只认相同 id 和同一物料对的库内原值，禁止借用其他行。
        var previous = new HashMap<String,Map<String,Object>>();
        if (rows.stream().anyMatch(row -> !text(row.get("id")).isEmpty())) {
            jdbc.queryForList("""
                    SELECT id,原物料编号,替代物料编号,不可替代产品,是否启用替代规则
                    FROM dbo.bs_mix_substitute WHERE asp_cancel='N'
                    """).forEach(r -> previous.put(text(r.get("id")), r));
        }
        for (var row : rows) {
            var original = byCode.get(row.get("原物料编号"));
            var actual = byCode.get(row.get("替代物料编号"));
            var old = previous.get(text(row.get("id")));
            if (old != null && (!row.get("原物料编号").equals(old.get("原物料编号"))
                    || !row.get("替代物料编号").equals(old.get("替代物料编号")))) old = null;
            checkScope(catalog, row, old);
            // 已有档案在商品停用后仍允许关闭，但不能借停用新建无效规则。
            if (old != null && Boolean.FALSE.equals(row.get("是否启用替代规则")) && !compatible(original, actual)) continue;
            if (original==null || actual==null) throw new IllegalArgumentException("请选择有效且编码唯一的商品");
            if (!compatible(original,actual))
                throw new IllegalArgumentException("替代料须与原料计量单位一致，编码不超过60字，名称不超过100字");
            for (String key : List.of("可替代产品","不可替代产品")) {
                for (String product : products(row.get(key))) {
                    if (byCode.get(product)==null && Boolean.TRUE.equals(row.get("是否启用替代规则")))
                        throw new IllegalArgumentException("请检查产品编码 " + product);
                }
            }
            row.put("原物料名",original.get("存货名称"));
            row.put("替代物料名",actual.get("存货名称"));
        }
    }

    static void checkScope(SubstituteCatalog catalog, Map<String,Object> row, Map<String,Object> old) {
        boolean enabled = Boolean.TRUE.equals(row.get("是否启用替代规则"));
        if (old == null || (enabled && !Boolean.TRUE.equals(old.get("是否启用替代规则")))) {
            if (!catalog.materials().contains(row.get("原物料编号")) || !catalog.materials().contains(row.get("替代物料编号")))
                throw new IllegalArgumentException("原物料和替代物料只能选择原料编号");
        }
        var retained = old == null ? Set.<String>of() : products(old.get("不可替代产品"));
        for (String code : products(row.get("不可替代产品"))) {
            if (!catalog.rods().contains(code) && !retained.contains(code))
                throw new IllegalArgumentException("不可替代产品只能选择以 TB 结尾的炭棒编号");
        }
    }

    public Map<String,List<Map<String,Object>>> options(String product, Collection<String> originals) {
        var result = new LinkedHashMap<String,List<Map<String,Object>>>();
        var required = codes(originals);
        if (text(product).isEmpty() || required.isEmpty()) return result;
        var eligible = new ArrayList<Map<String,Object>>();
        var refs = new LinkedHashSet<String>();
        var keys = new ArrayList<>(required);
        for (int from=0; from<keys.size(); from+=500) {
            var part = keys.subList(from, Math.min(from+500, keys.size()));
            var rows = jdbc.queryForList("""
                    SELECT id,原物料编号,替代物料编号,可替代产品,不可替代产品 FROM dbo.bs_mix_substitute WITH (REPEATABLEREAD)
                    WHERE asp_cancel=N'N' AND 是否启用替代规则=1 AND 原物料编号 IN ("""
                    + marks(part.size()) + ") ORDER BY id", part.toArray());
            for (var row : rows) {
                String source = text(row.get("原物料编号")), actual = text(row.get("替代物料编号"));
                if (!required.contains(source) || required.contains(actual)
                        || !allows(product,row.get("可替代产品"),row.get("不可替代产品"))) continue;
                eligible.add(row);
                refs.add(source);
                refs.add(actual);
            }
        }
        var byCode = goods(refs);
        for (var row : eligible) {
            String source = text(row.get("原物料编号")), actual = text(row.get("替代物料编号"));
            var item = byCode.get(actual);
            if (!compatible(byCode.get(source),item)) continue;
            result.computeIfAbsent(source,k -> new ArrayList<>()).add(Map.of(
                    "物料编号",actual,"物料名称",text(item.get("存货名称")),
                    "规格型号",text(item.get("规格型号")),"单位",text(item.get("计量单位")),
                    "规则ID",((Number)row.get("id")).longValue()));
        }
        return result;
    }

    /** 客户端只能指定目标原料，产品、候选与授权均由调用方依据工单在服务器复核。 */
    public Map<String,Object> resolve(String product, Collection<String> originals, String actual, String requestedOriginal) {
        var required = codes(originals);
        String code = text(actual), target = text(requestedOriginal);
        if (required.contains(code)) {
            if (!target.isEmpty() && !target.equals(code)) throw new IllegalArgumentException("清单内的原料不能替代其他行");
            return Map.of("原物料编号",code,"物料编号",code,"规则ID",0L);
        }
        Map<String,Object> hit = null;
        for (var entry : options(product,required).entrySet()) {
            if (!target.isEmpty() && !target.equals(entry.getKey())) continue;
            for (var candidate : entry.getValue()) {
                if (!code.equals(candidate.get("物料编号"))) continue;
                if (hit != null) throw new IllegalArgumentException("该物料可替代多项原料，请先选择对应的原料");
                hit = new LinkedHashMap<>(candidate);
                hit.put("原物料编号",entry.getKey());
            }
        }
        if (hit == null) throw new IllegalArgumentException("当前产品 " + text(product)
                + " 不允许使用物料 " + code + (target.isEmpty() ? "，请核对清单和替代规则" : " 替代 " + target));
        return hit;
    }
}
