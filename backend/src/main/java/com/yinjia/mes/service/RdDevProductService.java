package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.TreeMap;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 项目管理 ↔ 产品开发的关联视图(2026-10-16 用户口径)。
 *
 * <p>业务链:立项申请通过 → 判断产品值得开发 → 在「产品信息表」录要开发的产品数据 → 四个受控文件
 * (规格书/成型工艺清单/组装工艺清单/出货检验计划表)逐个开发 → 全部开发完毕。
 * 一个立项可以开发**多个**产品,产品编号各不相同(唯一性在 ButtonService 保存路径上拦)。
 *
 * <p>关联键 = **立项申请的「文档编号」**:
 * <ul>
 *   <li>RD_PLAN.文档编号 参照它;RD_PROGRESS 每行的 [项目编号]/[说明] 存的就是它(见 syncPlanToProgress);</li>
 *   <li>RD_PROD_INFO.立项文档编号(2026-10-16 加列)指回它;</li>
 *   <li>四个受控文件用 [产品编号] 关联到产品信息表。</li>
 * </ul>
 *
 * <p>本类只做**读**(概览视图 + 每个产品的四文件流程节点状态),供:
 * 项目进度查询列表上的「开发产品」按钮/状态、以及那个流程结构弹窗。
 * 「反审核」也纳入状态:弃审会让单据回到草稿(未完成),节点显示 ⚠已反审核待重走 ——
 * 依据是 yj_form_approval 里的 UNAUDIT 留痕(ButtonService.unaudit 写入)。
 */
@Service
public class RdDevProductService {

    private static final Logger log = LoggerFactory.getLogger(RdDevProductService.class);
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final ButtonService buttons;
    private final ProductBomApprovalService bomApprovals;

    /** 四个受控文件(顺序=开发顺序,与设计「文件汇总表」一致) */
    private static final String[][] DEV_FILES = {
            {"RD_SPEC_DOC", "规格书"},
            {"RD_MOLD_PROC", "成型工艺清单"},
            {"RD_ASM_PROC", "组装工艺清单"},
            {"RD_INSP_PLAN", "出货检验计划表"},
    };

    public RdDevProductService(JdbcTemplate jdbc, PanelRegistry registry, ButtonService buttons,
                               ProductBomApprovalService bomApprovals) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.buttons = buttons;
        this.bomApprovals = bomApprovals;
    }

    /**
     * 概览:项目进度查询列表与「开发产品」弹窗共用一份数据。
     * 返回 { plans: {文档编号: 状态}, products: [ {…, nodes:[…]} ] }。
     */
    private final InFlightRead<Map<String, Object>> reads = new InFlightRead<>();

    public Map<String, Object> overview() {
        return reads.load(this::readOverview);
    }

    private Map<String, Object> readOverview() {
        var facts = new RdProgressFacts(jdbc, buttons);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("plans", planStatusByDocNo(facts));
        out.put("products", productRows(facts));
        return out;
    }

    /** 项目实施计划:文档编号 → 单据状态(同一文档编号多张时取最新一张;供「计划归档才能开发产品」判定) */
    private Map<String, Object> planStatusByDocNo(RdProgressFacts facts) {
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> plans = jdbc.queryForList(
                "SELECT p.[文档编号] AS docNo, p.[单据编号] AS no FROM rd_plan p"
                        + " LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_PLAN' AND s.doc_no = p.[单据编号]"
                        + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'"
                        + " AND ISNULL(p.[文档编号],N'') <> N''"
                        + " ORDER BY p.id");
        for (Map<String, Object> p : plans) {
            String docNo = str(p.get("docNo"));
            String no = str(p.get("no"));
            if (docNo == null || no == null) continue;
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("单据编号", no);
            one.put("state", facts.status("RD_PLAN", no));
            out.put(docNo, one); // 后写覆盖:ORDER BY id 升序 ⇒ 留下最新一张
        }
        return out;
    }

    /** 全部产品信息表(未作废)+ 每个产品的四文件流程节点 */
    private List<Map<String, Object>> productRows(RdProgressFacts facts) {
        List<Map<String, Object>> rows = new ArrayList<>();
        // 老库可能还没有 立项文档编号 列(迁移未跑):缺列时退化为空串,不让整个接口 500
        boolean hasLink = hasColumn("rd_prod_info_head", "立项文档编号");
        String linkSel = hasLink ? "ISNULL([立项文档编号],N'')" : "N''";
        // 2026-11-11 用户口径(流程面板要显示每一步「谁在处理」):
        //   · 产品信息表 = **填写提交审批的人** ⇒ 制单人 asp_user1(→姓名)；
        //   · 规格书 = **产品信息表的二级负责人** ⇒ [审核人二级]，空了退 [责任人]（=产品负责人）；
        //   · 成型/组装/出货 = 产品信息表签核后**按文件分发**的负责人 ⇒ rd_dev_task.负责人；
        boolean hasL2 = hasColumn("rd_prod_info_head", "审核人二级");
        String l2Sel = hasL2 ? "ISNULL([审核人二级],N'')" : "N''";
        boolean hasDuty = hasColumn("rd_prod_info_head", "责任人");
        String dutySel = hasDuty ? "ISNULL([责任人],N'')" : "N''";
        List<Map<String, Object>> pis = jdbc.queryForList(
                "SELECT [单据编号] AS no, ISNULL([产品编号],N'') AS code, ISNULL([产品名称],N'') AS name,"
                        + " ISNULL([客户项目名称],N'') AS project, " + linkSel + " AS linkNo,"
                        + " h.asp_user1, h.asp_user2, ISNULL(h.asp_user1,N'') AS creator, " + l2Sel + " AS l2, " + dutySel + " AS duty"
                        + " FROM rd_prod_info_head h WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'RD_PROD_INFO'"
                        + " AND s.doc_no = h.[单据编号] AND ISNULL(s.canceled,'N') = 'Y')"
                        // 2026-11-17 用户口径「新增的产品信息应该放最上面，不要放下面」:
                        //   按 id 倒序 ⇒ 最新建的那张产品信息表排第一行(旧口径 ORDER BY h.id 升序,新单沉底)
                        + " ORDER BY h.id DESC");
        if (pis.isEmpty()) return rows;
        Map<String, ProductBomApprovalService.Progress> bomByDoc;
        try {
            bomByDoc = bomApprovals.progressByDoc();
        } catch (RuntimeException e) {
            log.warn("产品进度查询读取规格与BOM审批失败，保留整单和四份文件的进度", e);
            bomByDoc = Map.of();
        }
        var owners = devTaskOwners(facts);
        var codes = pis.stream().map(pi -> str(pi.get("code"))).filter(java.util.Objects::nonNull).distinct().toList();
        var rods = MoldRodCodes.forProducts(jdbc, codes);
        var files = new HashMap<String, Map<String, List<Map<String, Object>>>>();
        for (String[] f : DEV_FILES) files.put(f[0], readFiles(f[0], codes, rods));
        for (Map<String, Object> pi : pis) {
            String no = str(pi.get("no"));
            String code = str(pi.get("code"));
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("单据编号", no);
            one.put("产品编号", code == null ? "" : code);
            one.put("产品名称", str(pi.get("name")) == null ? "" : str(pi.get("name")));
            one.put("立项文档编号", str(pi.get("linkNo")) == null ? "" : str(pi.get("linkNo")));
            one.put("项目名称", str(pi.get("project")) == null ? "" : str(pi.get("project")));
            one.put("state", facts.status("RD_PROD_INFO", no));
            // 处理人（2026-11-11）：第一步=填写并提交审批的人；规格书=二级负责人
            String filler = facts.displayName(str(pi.get("creator")));
            String l2Owner = str(pi.get("l2"));
            if (l2Owner == null) l2Owner = str(pi.get("duty"));
            one.put("填写人", filler == null ? "" : filler);
            one.put("二级负责人", l2Owner == null ? "" : l2Owner);
            one.putAll(facts.approvalInfoOf("RD_PROD_INFO", no, pi));
            // 专项签认独立于整单审批，不计入下游四份文件的完成数。未读到时不能当作待审批。
            one.put("bomApproval", no == null ? null : bomByDoc.get(no));
            List<Map<String, Object>> nodes = new ArrayList<>();
            int done = 0;
            for (String[] f : DEV_FILES) {
                Map<String, Object> n = nodeOf(f[0], f[1], files.get(f[0]).get(code), facts);
                // 规格书：优先用产品信息表的二级负责人；成型/组装/出货：用分发给该文件的负责人
                String byTask = owners.get(f[0] + "|" + (code == null ? "" : code));
                String owner = "RD_SPEC_DOC".equals(f[0])
                        ? (l2Owner != null ? l2Owner : byTask)
                        : byTask;
                n.put("owner", owner == null ? "" : owner);
                if (Boolean.TRUE.equals(n.get("done"))) done++;
                nodes.add(n);
            }
            one.put("nodes", nodes);
            one.put("doneCount", done);
            one.put("allDone", done == DEV_FILES.length);
            rows.add(one);
        }
        return rows;
    }

    /**
     * 每个产品、每份文件**分发到的负责人**（rd_dev_task.负责人，账号→姓名）。
     * key = `面板码|原始产品编号`（rd_dev_task 存的就是产品信息表的原始编号，不走 -tb 变体）。
     */
    private Map<String, String> devTaskOwners(RdProgressFacts facts) {
        Map<String, String> out = new LinkedHashMap<>();
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT [产品编号] AS code, [目标面板] AS panel, [负责人] AS owner FROM rd_dev_task"
                            + " WHERE ISNULL(asp_cancel,'N') <> 'Y' AND ISNULL([负责人],N'') <> N''"
                            + " ORDER BY id");
            for (Map<String, Object> r : rows) {
                String code = str(r.get("code"));
                String panel = str(r.get("panel"));
                String owner = str(r.get("owner"));
                if (code == null || panel == null || owner == null) continue;
                out.put(panel + "|" + code, facts.displayName(owner));
            }
        } catch (Exception e) {
            // rd_dev_task 异常不该拦住整张流程图：处理人留空，其余照常
        }
        return out;
    }

    /** SQL Server 按原列的排序规则匹配，按头表 id 去重并合并跨批次的同一产品。 */
    private Map<String, List<Map<String, Object>>> readFiles(String panel, List<String> codes,
                                                            Map<String, List<String>> rods) {
        var result = new HashMap<String, List<Map<String, Object>>>();
        try {
            var def = registry.panel(panel);
            if (def == null || !hasColumn(def.headTable(), "产品编号")) return result;
            var matches = new HashMap<String, TreeMap<Long, Map<String, Object>>>();
            var args = new ArrayList<Object>();
            for (int i = 0; i < codes.size(); i++) {
                String code = codes.get(i);
                var forms = "RD_MOLD_PROC".equals(panel) ? rods.get(code) : DevTaskService.productCodeForms(code);
                for (String form : forms) {
                    args.add(i);
                    args.add(form);
                    if (args.size() == 1200) {
                        readPage(panel, def.headTable(), codes, args, matches);
                        args.clear();
                    }
                }
            }
            if (!args.isEmpty()) readPage(panel, def.headTable(), codes, args, matches);
            matches.forEach((code, rows) -> result.put(code, List.copyOf(rows.descendingMap().values())));
        } catch (RuntimeException e) {
            log.warn("进度查询读取文件失败 panel={}", panel, e);
        }
        return result;
    }

    private void readPage(String panel, String table, List<String> codes, List<Object> args,
                          Map<String, TreeMap<Long, Map<String, Object>>> matches) {
        String values = String.join(",", Collections.nCopies(args.size() / 2, "(?,?)"));
        String sql = "SELECT p.idx, h.id, h.[单据编号] AS no, h.asp_user1, h.asp_user2 FROM (VALUES " + values
                + ") p(idx, code) JOIN " + table + " h ON h.[产品编号] = p.code"
                + " LEFT JOIN yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.[单据编号]"
                + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(s.canceled,'N') <> 'Y'";
        args.add(panel);
        for (var row : jdbc.queryForList(sql, args.toArray())) {
            String code = codes.get(((Number) row.get("idx")).intValue());
            matches.computeIfAbsent(code, k -> new TreeMap<>()).put(((Number) row.get("id")).longValue(), row);
        }
    }

    private Map<String, Object> nodeOf(String panel, String label, List<Map<String, Object>> rows,
                                       RdProgressFacts facts) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("panel", panel);
        node.put("label", label);
        node.put("docNo", "");
        node.put("state", "未开始");
        node.put("done", false);
        node.put("reaudited", false);
        node.put("at", "");
        if (rows == null) return node;
        var docs = new ArrayList<Map<String, Object>>();
        for (var row : rows) {
            String no = str(row.get("no"));
            if (no == null) continue;
            String state = facts.status(panel, no);
            boolean done = "已归档".equals(state) || "已审核".equals(state) || "已生效".equals(state);
            var doc = new LinkedHashMap<String, Object>();
            doc.put("no", no);
            doc.put("state", state);
            doc.put("done", done);
            var info = facts.approvalInfoOf(panel, no, row);
            doc.putAll(info);
            if (docs.isEmpty()) {
                node.put("docNo", no);
                node.put("state", state);
                node.put("done", done);
                node.put("reaudited", !done && facts.hasUnaudit(panel, no));
                node.putAll(info);
            }
            docs.add(doc);
        }
        node.put("docs", docs);
        return node;
    }

    private boolean hasColumn(String table, String col) {
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, table, col);
            return n != null && n > 0;
        } catch (Exception e) {
            return false;
        }
    }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isEmpty() ? null : s;
    }
}
