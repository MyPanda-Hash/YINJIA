package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** 两种外部样品终审和生单共用的商品编码。所有写入均在调用方的单据事务内。 */
final class SampleProducts {
    private SampleProducts() {}

    record Product(String code, String spec, String name) {}

    /** 商品按规格建档，非开发申请上的行名则逐行带入，避免同规格异名被合并。 */
    record Plan(boolean nonDev, Map<String, Product> bySpec) {
        Product forLine(Map<?, ?> sample) {
            var product = bySpec.get(specification(sample));
            String name = nonDev ? text(sample.get("产品名称")) : "";
            return name.isEmpty() || name.equals(product.name())
                    ? product : new Product(product.code(), product.spec(), name);
        }
    }

    static String specification(Map<?, ?> sample) {
        String spec = text(sample.get("产品整体规格"));
        return spec.isEmpty() ? text(sample.get("炭棒规格")) : spec;
    }

    /** 先按完整规格去重和排序，最后才截到商品和出入库单的 200 字限制。 */
    static Plan plan(String panel, String no, List<?> items) {
        if (items.isEmpty()) throw new IllegalStateException("样品单没有明细，无法生单");
        boolean nonDev = "RD_SAMPLE_ND".equals(panel);
        var names = new TreeMap<String, String>();
        for (var item : items) {
            if (!(item instanceof Map<?, ?> sample)) throw new IllegalArgumentException("样品单没有明细，无法生单");
            // 同一规格共用一个商品。非开发样品有名称时沿用，同规格多种名称时不按行序猜选。
            names.merge(specification(sample), nonDev ? text(sample.get("产品名称")) : "",
                    (a, b) -> a.isEmpty() ? b : b.isEmpty() || a.equals(b) ? a : "样品");
        }
        var products = new TreeMap<String, Product>();
        int index = 1;
        for (var entry : names.entrySet()) {
            String code = names.size() == 1 ? no : no + String.format(Locale.ROOT, "-%02d", index++);
            String spec = entry.getKey();
            if (spec.length() > 200)
                spec = spec.substring(0, Character.isHighSurrogate(spec.charAt(198)) ? 198 : 199) + "…";
            String name = nonDev ? entry.getValue() : code;
            products.put(entry.getKey(), new Product(code, spec, name.isEmpty() ? "样品" : name));
        }
        return new Plan(nonDev, products);
    }

    /** 只从已通过审批的本单有效行取值。样品数量是自由文本，转单时才校验数量。 */
    static void onApproval(JdbcTemplate db, PanelRegistry.PanelDef def, String no, String operator) {
        if (!SampleStockHandler.PANELS.contains(def.code())) return;
        var name = def.byLabel("产品名称");
        var overall = def.byLabel("产品整体规格");
        var items = db.queryForList("SELECT [" + def.groupCol() + "] AS docNo, ["
                + def.byLabel("炭棒规格").col() + "] AS 炭棒规格"
                + (overall == null ? "" : ", [" + overall.col() + "] AS 产品整体规格")
                + (name == null ? "" : ", [" + name.col() + "] AS 产品名称")
                + " FROM " + def.lineTable()
                + " WHERE [" + def.groupCol() + "]=? AND ISNULL(asp_cancel,'N')<>'Y'", no);
        if (items.isEmpty()) throw new IllegalStateException("样品单没有明细，无法生单");
        String savedNo = text(items.getFirst().get("docNo"));
        ensure(db, def, savedNo, plan(def.code(), savedNo, items), operator);
    }

    /** 只按已审样品的单号和规格建档。纸面填写的产品编码保留在原单。 */
    static void ensure(JdbcTemplate db, PanelRegistry.PanelDef def, String no,
                       Plan products, String operator) {
        for (var product : products.bySpec().values()) {
            // 存货编码并非唯一索引。锁定编码范围，防止并发审批或历史单生单重复插入。
            var matches = db.queryForList("""
                    SELECT 规格型号,状态,停用,asp_cancel FROM dbo.bs_inv WITH (UPDLOCK,HOLDLOCK)
                    WHERE 存货编码=?
                    """, product.code());
            if (!matches.isEmpty()) {
                var existing = matches.getFirst();
                String model = text(existing.get("规格型号"));
                if (matches.size() != 1 || !"启用".equals(existing.get("状态"))
                        || Boolean.TRUE.equals(existing.get("停用")) || "Y".equals(existing.get("asp_cancel"))
                        || (!model.isEmpty() && !model.equals(product.spec())))
                    throw new IllegalStateException("样品编码 " + product.code() + " 对应的商品重复、不可用或规格不符，请核对商品档案");
                // 旧档案可能沿用“样品”或已人工更名。校验后复用编码，生单仍按已审申请取名。
                continue;
            }
            int inserted = db.update("""
                    INSERT INTO dbo.bs_inv (所属类别,存货编码,存货名称,规格型号,数据来源,备注,asp_user1,asp_time1)
                    VALUES (N'样品',?,?,?,N'手工',?,?,GETDATE())
                    """, product.code(), product.name(), product.spec(), def.name() + " " + no, operator);
            if (inserted != 1) throw new IllegalStateException("样品商品建档失败：" + product.code());
        }
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
