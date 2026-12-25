package com.yinjia.mes.service;

import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.*;

/** 默认离线。--local 额外只读两套本机账，直接调用保存前校验，不调用持久化或发料。 */
public class SubstituteCatalogTest {
    private static int checks;
    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
        checks++;
    }

    private static void reject(Runnable validate, String expected) {
        try { validate.run(); throw new AssertionError("校验未拒绝 " + expected); }
        catch (IllegalArgumentException ex) { check(ex.getMessage().contains(expected), ex.getMessage()); }
    }

    private static Map<String,Object> item(String code, String category, String group) {
        return Map.of("存货编码",code,"所属类别",category,"商品类别编码",group,"计量单位","kg","档案数",1);
    }

    private static Map<String,Object> rule(String from, String to, String excluded) {
        return new HashMap<>(Map.of("原物料编号",from,"替代物料编号",to,"不可替代产品",excluded,"是否启用替代规则",true));
    }

    private static void offline() {
        List<Map<String,Object>> groups = List.of(
                Map.of("编码","003","名称","胶粉","上级编码","RAW"),
                Map.of("编码","RAW","名称","原材料"));
        var registered = new HashMap<>(item("YJ-ZX-012","",""));
        registered.put("已登记产品",1);
        var c = SubstituteCatalog.classify(groups, List.of(registered, item("B-01**TB-X","原材料",""),
                item("YJ-ZX-001","胶粉","003"), item("YJ-ZX-005","",""), item("YJ-ZX-007","",""),
                item("YJ-ZX-008","",""), item("YJ-ZX-009","成品",""), item("RAW1","",""),
                item("CP001","产成品",""), item("SP00001","",""), item("C-40-17","原材料",""),
                item("C-40-17**TB","成品",""), item("D-55-04*TB","",""), item("C-40-18-tb","半成品",""),
                item("YJ-TB-001","原材料","")), Set.of("RAW1","CP001"));
        check(c.materials().equals(Set.of("YJ-ZX-001","YJ-ZX-005","YJ-ZX-007","YJ-ZX-008","RAW1","YJ-TB-001")),
                "原料分类、未分类同系列或配方用料不符 " + c.materials());
        check(c.rods().equals(Set.of("C-40-17**TB","D-55-04*TB","C-40-18-tb")), "炭棒参照不符");
        var fields = new ArrayList<Map<String,Object>>();
        for (String key : List.of("原物料编号","替代物料编号","不可替代产品","可替代产品"))
            fields.add(new HashMap<>(Map.of("dataName",key)));
        c.applyTo(fields);
        check(fields.get(0).get("filter").equals(Map.of("存货编码",c.materials()))
                && fields.get(0).get("filter").equals(fields.get(1).get("filter")), "原料参照不一致");
        check(fields.get(2).get("filter").equals(Map.of("存货编码",c.rods()))
                && !fields.get(3).containsKey("filter"), "排除产品筛选越界");
        var valid = rule("YJ-ZX-001","YJ-ZX-005","C-40-17**TB,D-55-04*TB");
        MaterialSubstituteService.checkScope(c, valid, null);
        reject(() -> MaterialSubstituteService.checkScope(c, rule("CP001","YJ-ZX-005",""),null),"原料编号");
        reject(() -> MaterialSubstituteService.checkScope(c, rule("YJ-ZX-001","C-40-17**TB",""),null),"原料编号");
        var legacy = rule("YJ-ZX-001","YJ-ZX-005","C-40-17");
        reject(() -> MaterialSubstituteService.checkScope(c, legacy, null),"TB");
        var edit = rule("YJ-ZX-001","YJ-ZX-005","C-40-17,D-55-04*TB");
        MaterialSubstituteService.checkScope(c, edit, legacy);
        edit.put("不可替代产品","C-40-17,CP001");
        reject(() -> MaterialSubstituteService.checkScope(c, edit, legacy),"TB");
        for (String product : List.of("C-40-17","C-40-17-TB","c-40-17*tb","C-40-17**TB","C-40-17-tb**TB")) {
            check(!MaterialSubstituteService.allows(product, "", "C-40-17**TB"), "工单漏排除 " + product);
            check(!MaterialSubstituteService.allows("C-40-17**TB", "", product), "旧排除未生效 " + product);
        }
        check(MaterialSubstituteService.allows("C-40-170", "", "C-40-17**TB"), "排除范围串号");
        check(!MaterialSubstituteService.allows("C-40-17", "C-40-17**TB", ""), "旧白名单被放宽");
    }

    private static void local(boolean test) {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var cfg = Objects.requireNonNull(yaml.getObject());
        String prefix = test ? "yinjia.test-datasource." : "spring.datasource.";
        String name = test ? "HSDZ_MES_TEST" : "HSDZ_MES";
        String url = cfg.getProperty(prefix + "url");
        if (!url.startsWith("jdbc:sqlserver://localhost:1433;databaseName=" + name + ";"))
            throw new IllegalStateException("仅允许本机");
        var db = new JdbcTemplate(new DriverManagerDataSource(url + ";applicationIntent=ReadOnly",
                cfg.getProperty(prefix+"username"), cfg.getProperty(prefix+"password")));
        var c = SubstituteCatalog.load(db);
        check(c.materials().containsAll(List.of("YJ-ZX-001","YJ-ZX-002","YJ-ZX-005","YJ-ZX-007","YJ-ZX-008")), "截图用料缺失");
        check(Collections.disjoint(c.materials(),c.rods()), "原料和产品有交集");
        check(!c.materials().contains("SP00001") && !c.materials().contains("C-40-17"), "成品混入原料");
        check(c.rods().contains("D-55-04*TB") && c.rods().stream().allMatch(SubstituteCatalog::isRod), "TB 过滤不符");
        var service = new MaterialSubstituteService(db);
        var valid = rule("YJ-ZX-001","YJ-ZX-005","D-55-04*TB");
        service.prepare(List.of(valid));
        check(!Objects.toString(valid.get("替代物料名"),"").isBlank(),"名称未带入");
        reject(() -> service.prepare(List.of(rule("SP00001","YJ-ZX-005",""))), "原料编号");
        reject(() -> service.prepare(List.of(rule("YJ-ZX-001","YJ-ZX-005","YJ-ZX-002"))), "TB");
        System.out.printf("%s 原料 %d，TB 产品 %d%n",name,c.materials().size(),c.rods().size());
    }

    public static void main(String[] args) {
        offline();
        if (List.of(args).contains("--local")) { local(false); local(true); }
        System.out.println("[PASS] " + checks);
    }
}
