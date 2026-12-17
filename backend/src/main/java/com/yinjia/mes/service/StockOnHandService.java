package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 生单时按「金蝶现存量」口径回填采购入库单明细行的「现存量」。
 *
 * <p><b>口径(2026-12-15 用户拍板,方案 A)</b>:生单时**直接读本地 {@code kucun.yl}**,不再沿用上游
 * 采购订单行带下来的「制单快照」({@code bl_pu_order.现存量 = 金蝶 pur_order_detail.inv_qty},
 * 见 {@code deploy/金蝶采购订单现存量口径.md})。{@code kucun.yl} 由 {@code deploy/sync-stock.mjs}
 * 每 5 分钟用金蝶 {@code inv_inventory_ims} 覆盖,是金蝶现存量在本地的镜像(2026-11-10 起的唯一库存真源,
 * 见 {@code docs/development/金蝶库存同步-以金蝶为准.md})——因此这里不联网、不调金蝶接口,
 * 生单时也没有外部依赖与限频风险;代价是数值最多滞后一轮同步(≤5 分钟)。
 *
 * <p><b>取数口径(与前端「现存量提取」/ 采购入库单手动改物料后的刷新一致)</b>:
 * <ul>
 *   <li>按明细行「存货编码」(缺失时退回 物料编码 / 产品编码 / 材料编码)匹配 {@code kucun.wzdm};</li>
 *   <li>行上有仓库 ⇒ 只取该仓库的合计({@code ckdm});行上无仓库 ⇒ 全仓合计;</li>
 *   <li>**批号、仓位不参与**(同一物料同一仓库下各批号相加),与 {@code engine.js#fillCurrentStock} 同口径;</li>
 *   <li>结果四舍五入到 2 位小数(同前端 {@code Math.round(qty*100)/100})。</li>
 * </ul>
 *
 * <p><b>作用范围</b>:只在生成**采购入库单**时写一次(生单那一刻的快照),之后库存再变化不会自动回写;
 * 本值只是参考列,不参与任何库存数量校验(MES 不做库存数量拦截,见 AGENTS §2.4)。
 */
@Service
public class StockOnHandService {

    private static final Logger log = LoggerFactory.getLogger(StockOnHandService.class);

    /** 本服务只服务采购入库单生单(其它面板已有各自的取数链路) */
    private static final String TARGET_PANEL = "PURCHASE_IN";

    /** 明细行物料编码键(采购入库单叫「存货编码」;上游生单映射可能落到其它别名) */
    private static final List<String> CODE_KEYS = List.of("存货编码", "物料编码", "产品编码", "材料编码");

    /** 明细行仓库编码键(隐藏列,有的历史行/生单行带、有的不带) */
    private static final List<String> WH_CODE_KEYS = List.of("仓库编码");

    /** 明细行仓库名称键(参照写的是名称,如 恒亿仓;kucun.ckdm 是编码,需要按 bs_wh 翻) */
    private static final List<String> WH_NAME_KEYS = List.of("仓库", "仓库名称");

    private final JdbcTemplate jdbc;

    public StockOnHandService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 给生成出来的目标明细行回填「现存量」。
     *
     * @param targetPanel 目标面板编码;只有 {@code PURCHASE_IN} 生效
     * @param rows        即将保存的目标明细行(中文标签键,原地修改)
     */
    public void fillGeneratedOnHand(String targetPanel, List<Map<String, Object>> rows) {
        if (!TARGET_PANEL.equals(targetPanel) || rows == null || rows.isEmpty()) return;
        try {
            Set<String> codes = new HashSet<>();
            for (Map<String, Object> row : rows) {
                String code = materialCodeOf(row);
                if (!code.isEmpty()) codes.add(code);
            }
            if (codes.isEmpty()) return;

            Map<String, String> whCodeByName = warehouseCodesByName();
            Map<String, Double> totalByCode = new HashMap<>();
            Map<String, Double> totalByCodeWh = new HashMap<>();
            // kucun 是「物料×仓库×批号」粒度(本地镜像约两千行),整表读出来在内存里汇总:
            // 生单不频繁、量级小,省掉动态 IN 列表与逐行查库;asp_cancel='Y' 的行不参与(与查询口径一致)。
            List<Map<String, Object>> stockRows = jdbc.queryForList(
                    "SELECT LTRIM(RTRIM(wzdm)) AS code, LTRIM(RTRIM(ISNULL(ckdm, N''))) AS wh, ISNULL(yl, 0) AS qty"
                            + " FROM kucun WHERE ISNULL(asp_cancel, 'N') <> 'Y'");
            for (Map<String, Object> k : stockRows) {
                String code = str(k.get("code"));
                if (!codes.contains(code)) continue;
                String wh = str(k.get("wh"));
                double qty = num(k.get("qty"));
                totalByCode.merge(code, qty, Double::sum);
                totalByCodeWh.merge(code + "\u0001" + wh, qty, Double::sum);
            }

            int filled = 0;
            for (Map<String, Object> row : rows) {
                String code = materialCodeOf(row);
                if (code.isEmpty()) continue;
                String wh = warehouseCodeOf(row, whCodeByName);
                double qty = wh.isEmpty()
                        ? totalByCode.getOrDefault(code, 0d)
                        : totalByCodeWh.getOrDefault(code + "\u0001" + wh, 0d);
                row.put("现存量", Math.round(qty * 100d) / 100d);
                filled++;
            }
            if (filled > 0) {
                log.debug("[生单现存量] 采购入库单 {} 行按 kucun.yl 回填(物料+仓库合计,不分批号)", filled);
            }
        } catch (Exception e) {
            // 现存量只是参考列:查询失败绝不能阻断生单 —— 保留上游映射带来的旧值,留下可查日志
            log.warn("[生单现存量] 采购入库单按 kucun.yl 回填失败,保留上游原值: {}", e.getMessage(), e);
        }
    }

    /** 明细行的物料编码(按采购入库单习惯优先 存货编码) */
    private static String materialCodeOf(Map<String, Object> row) {
        if (row == null) return "";
        for (String key : CODE_KEYS) {
            String v = str(row.get(key));
            if (!v.isEmpty()) return v;
        }
        return "";
    }

    /**
     * 明细行的仓库编码:隐藏列「仓库编码」优先(与库存台账同键),没有/查不到时按名称从 bs_wh 翻;
     * 都取不到返回空串(= 全仓合计,与前端 fillCurrentStock 的「行上无仓库就合计全部仓库」一致)。
     */
    private static String warehouseCodeOf(Map<String, Object> row, Map<String, String> whCodeByName) {
        for (String key : WH_CODE_KEYS) {
            String v = str(row.get(key));
            if (!v.isEmpty()) return v;
        }
        for (String key : WH_NAME_KEYS) {
            String v = str(row.get(key));
            if (v.isEmpty()) continue;
            String code = whCodeByName.get(v);
            if (code != null && !code.isEmpty()) return code;
            return v; // 兜底:历史行有的仓库列里存的就是编码本身
        }
        return "";
    }

    /**
     * 仓库名称 → 仓库编码(bs_wh 全量;不按启用状态过滤 —— 已停用仓库的历史单据仍要能对上 kucun 的键)。
     * 名称两侧可能带空格(历史数据),统一先 TRIM。
     */
    private Map<String, String> warehouseCodesByName() {
        Map<String, String> out = new HashMap<>();
        for (Map<String, Object> w : jdbc.queryForList(
                "SELECT LTRIM(RTRIM(仓库编码)) AS code, LTRIM(RTRIM(仓库名称)) AS name FROM bs_wh")) {
            String name = str(w.get("name"));
            String code = str(w.get("code"));
            if (!name.isEmpty() && !code.isEmpty()) out.putIfAbsent(name, code);
        }
        return out;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static double num(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        if (o == null) return 0d;
        try {
            return Double.parseDouble(String.valueOf(o).trim());
        } catch (Exception e) {
            return 0d;
        }
    }
}
