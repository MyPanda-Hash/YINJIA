package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;

/**
 * 采购订单行的「已生单、未转ERP」占用(2026-12-12)。
 *
 * <p><b>为什么要有</b>:金蝶的采购订单行 {@code un_out_qty}(未入库)只扣**已经建进金蝶**的入库单
 * (含暂存单 —— 实测 {@code CGRK-20261207-03985} 状态 Z、库存 0,订单行已入库已经算上它),
 * <b>不扣 MES 里生成了但还没转ERP的采购入库单</b>。于是:
 * 金蝶还剩 5500,而 MES 手里还有两张 3000 的在途单 = 6000 ⇒ 两张都生得出来、第二张推上去必被拒
 * ({@code PI-2026-12-0082} 就是这么撞上「部分数据已经构建了关联关系」的)。
 *
 * <p><b>口径</b>:占用 = 采购入库单(未作废、未转ERP)按行合计的 {@code 实收数量},
 * 键 = {@code 采购订单号#行号}(行号去尾零)。**不落表** —— 单据作废/删除/转ERP 后自然消失,
 * 天然幂等,不需要回滚逻辑。
 *
 * <p><b>可用量</b> = 金蝶未入库 − 占用;{@code ≤ 0} ⇒ 这行不能再收(与「金蝶已收满」同样处理)。
 * 转ERP 之后该单从占用里消失、金蝶未入库同步也会减掉同一笔 ⇒ 不会重复扣。
 */
public final class OrderLinePending {

    private OrderLinePending() {}

    /** 一行的占用:总数量 + 涉及的采购入库单号(去重,按单号升序方便展示) */
    public record Occ(double qty, List<String> docs) {}

    private static final double EPS = 0.000001;

    /** 行键:单号#行号(行号 "2.0000" / "2" 归一成 "2") */
    public static String key(String poNo, Object lineNo) {
        if (poNo == null || lineNo == null) return null;
        String po = poNo.trim();
        String s = String.valueOf(lineNo).trim();
        if (po.isEmpty() || s.isEmpty()) return null;
        try {
            s = new BigDecimal(s).stripTrailingZeros().toPlainString();
        } catch (NumberFormatException ignore) {
            // 非数字行号原样当键(不会命中占用,等价于没有占用)
        }
        return po + "#" + s;
    }

    /**
     * 一次取多张采购订单的占用。查不到(缺列/旧库/异常)返回空表 —— 调用方按"无占用"处理,
     * 绝不因此让生单不可用。
     */
    public static Map<String, Occ> load(JdbcTemplate jdbc, Collection<String> poNos) {
        if (jdbc == null || poNos == null || poNos.isEmpty()) return Map.of();
        List<String> in = poNos.stream().filter(Objects::nonNull)
                .map(String::trim).filter(s -> !s.isEmpty()).distinct().toList();
        if (in.isEmpty()) return Map.of();
        String marks = String.join(",", Collections.nCopies(in.size(), "?"));
        String sql = "SELECT h.单据编号 doc, p.源单编号 po, p.源单行号 ln, p.实收数量 qty"
                + " FROM bl_purchase_in p"
                + " JOIN bd_purchase_in h ON h.单据编号 = p.单据编号"
                + " LEFT JOIN yj_doc_status s ON s.doc_no = h.单据编号"
                + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                // ⚠ 作废不写在单头(asp_cancel 仍 'N'),只写 yj_doc_status.canceled='Y'
                //   —— 少这一个条件,已作废的 PI-2026-11-0183 会被当成在途占用(2026-12-12 实测)
                + "   AND ISNULL(s.canceled,'N') <> 'Y'"
                + "   AND ISNULL(h.是否已转ERP,'') <> N'是'"
                + "   AND ISNULL(p.asp_cancel,'N') <> 'Y'"
                + "   AND p.源单编号 IN (" + marks + ")";
        Map<String, double[]> qty = new LinkedHashMap<>();
        Map<String, List<String>> docs = new LinkedHashMap<>();
        try {
            jdbc.query(sql, new RowCallbackHandler() {
                @Override
                public void processRow(ResultSet rs) throws SQLException {
                    String k = key(rs.getString("po"), rs.getString("ln"));
                    if (k == null) return;
                    double q;
                    try {
                        q = rs.getDouble("qty");
                    } catch (SQLException e) {
                        q = 0d;
                    }
                    qty.merge(k, new double[] { q }, (a, b) -> {
                        a[0] += b[0];
                        return a;
                    });
                    String doc = rs.getString("doc");
                    List<String> list = docs.computeIfAbsent(k, x -> new ArrayList<>());
                    if (doc != null && !list.contains(doc)) list.add(doc);
                }
            }, in.toArray());
        } catch (Exception e) {
            return Map.of();
        }
        Map<String, Occ> out = new LinkedHashMap<>();
        qty.forEach((k, v) -> {
            List<String> d = new ArrayList<>(docs.getOrDefault(k, List.of()));
            Collections.sort(d);
            out.put(k, new Occ(round4(v[0]), d));
        });
        // ②「送料暂收单」在途:客户是从采购订单生**暂收单**开始收货的,暂收单到入库单要等检验审核
        //   (实测 SL-2026-12-0070 12-05 生单 → PI-2026-12-0082 12-07 才生成)。只算入库单会漏掉这段,
        //   于是同一行能连着生好几张暂收单。规则:**该暂收行还没产生入库单**才计入(有了入库单改由①按
        //   未转ERP 的入库量占,避免同一批货算两遍);入库单被作废/释放后,暂收行自动重新计入。
        String rcvSql = "SELECT r.单据编号 doc, d.采购单号 po, d.采购订单行号 ln, d.数量 qty"
                + " FROM sl_recv_detail d"
                + " JOIN sl_recv r ON r.单据编号 = d.单据编号"
                + " LEFT JOIN yj_doc_status s ON s.doc_no = r.单据编号"
                + " WHERE ISNULL(r.asp_cancel,'N') <> 'Y'"
                + "   AND ISNULL(s.canceled,'N') <> 'Y'"
                + "   AND ISNULL(d.asp_cancel,'N') <> 'Y'"
                + "   AND d.采购单号 IN (" + marks + ")"
                + "   AND NOT EXISTS ("
                + "     SELECT 1 FROM form_flow_link f"
                + "     WHERE f.source_panel_code = 'QC_RECV' AND f.source_form_no = r.单据编号"
                + "       AND f.source_line_key = r.单据编号 + N'#' + CAST(d.id AS nvarchar(20))"
                + "       AND f.link_status = 'ACTIVE'"
                + "       AND (f.target_panel_code = 'PURCHASE_IN'"
                + "            OR (f.target_panel_code = 'QC_INSP' AND EXISTS ("
                + "                 SELECT 1 FROM form_flow_link g"
                + "                 WHERE g.source_panel_code = 'QC_INSP' AND g.source_form_no = f.target_form_no"
                + "                   AND g.target_panel_code = 'PURCHASE_IN' AND g.link_status = 'ACTIVE')))"
                + "   )";
        Map<String, double[]> qty2 = new LinkedHashMap<>();
        Map<String, List<String>> docs2 = new LinkedHashMap<>();
        try {
            jdbc.query(rcvSql, new RowCallbackHandler() {
                @Override
                public void processRow(ResultSet rs) throws SQLException {
                    String k = key(rs.getString("po"), rs.getString("ln"));
                    if (k == null) return;
                    double q;
                    try {
                        q = rs.getDouble("qty");
                    } catch (SQLException e) {
                        q = 0d;
                    }
                    qty2.merge(k, new double[] { q }, (a, b) -> {
                        a[0] += b[0];
                        return a;
                    });
                    String doc = rs.getString("doc");
                    List<String> list = docs2.computeIfAbsent(k, x -> new ArrayList<>());
                    if (doc != null && !list.contains(doc)) list.add(doc);
                }
            }, in.toArray());
        } catch (Exception e) {
            return out;   // 暂收这一段失败不影响「入库未转」的占用
        }
        qty2.forEach((k, v) -> {
            List<String> d = new ArrayList<>(docs2.getOrDefault(k, List.of()));
            Collections.sort(d);
            Occ old = out.get(k);
            if (old == null) {
                out.put(k, new Occ(round4(v[0]), d));
            } else {
                List<String> merged = new ArrayList<>(old.docs());
                for (String s : d) if (!merged.contains(s)) merged.add(s);
                Collections.sort(merged);
                out.put(k, new Occ(round4(old.qty() + v[0]), merged));
            }
        });
        return out;
    }

    /**
     * 把占用写进一条来源明细行(就地改 map):
     * {@code 在途占用数量 / 占用单据 / 占用单数 / 可用数量 / 占用满}。
     *
     * <p>没有金蝶未入库量的行(非采购订单链路)只给占用,不给可用量 —— 调用方据此不做判定。
     */
    public static void apply(Map<String, Object> item, Map<String, Occ> pending, String poNo) {
        if (item == null) return;
        Object line = item.get("行号");
        if (line == null) line = item.get("采购订单行号");
        String k = key(poNo, line);
        Occ o = k == null ? null : pending.get(k);
        double occ = o == null ? 0d : o.qty();
        item.put("在途占用数量", round4(occ));
        item.put("占用单据", o == null ? "" : String.join(",", o.docs()));
        item.put("占用单数", o == null ? 0 : o.docs().size());
        Double un = numOrNull(item.get("金蝶未入库数量"));
        if (un == null) {
            item.put("可用数量", null);
            item.put("占用满", false);
            return;
        }
        double avail = un - occ;
        item.put("可用数量", round4(avail));
        // 占用满 = 金蝶本来还欠(un>0)、但已经被在途单吃光 ⇒ 不能再收(区别于"金蝶已收满")
        item.put("占用满", un > EPS && avail <= EPS);
    }

    /**
     * 该行是否已「已完成」(打印侧同口径,与生单/选单的 {@code kdDone} 一致):
     * {@code 金蝶未入库数量 − 在途占用数量 ≤ 0}。取不到金蝶未入库量时返回 false(不猜)。
     *
     * <p>调用前应先 {@link #apply(Map, Map, String)} 把 {@code 可用数量} 写进 item。
     */
    public static boolean isDone(Map<String, Object> item) {
        if (item == null) return false;
        Double un = numOrNull(item.get("金蝶未入库数量"));
        if (un == null) return false;
        Object availObj = item.get("可用数量");
        double avail;
        if (availObj instanceof Number n) {
            avail = n.doubleValue();
        } else if (availObj != null && !String.valueOf(availObj).trim().isEmpty()) {
            try {
                avail = Double.parseDouble(String.valueOf(availObj).trim());
            } catch (NumberFormatException e) {
                avail = un;
            }
        } else {
            avail = un;
        }
        return avail <= EPS;
    }

    private static Double numOrNull(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        if (s.isEmpty()) return null;
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}
