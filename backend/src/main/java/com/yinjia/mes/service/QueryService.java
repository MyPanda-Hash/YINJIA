package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 查询服务:把 HSDZ_MES 真实表数据映射为 light-mes 行契约。
 * 行契约:{..表头字段(中文标签), 编号, 单据状态, 审核人, 审核时间, detail:{items:[...]}}
 * - doc 模式:按 yj_panel.group_col 分组,一张单一行,明细挂在 detail.items
 *   * 单表式(inh/outh/Porder/mate):头字段取首行(旧行表本身携带头信息)
 *   * 头行式(order_bt+order_bs):头查头表,行查行表
 * - archive 模式:整份档案合成一张"单单据",记录行在 detail.items
 */
@Service
public class QueryService {

    /**
     * 「只能看自己填写的单据」的面板（2026-11-06 用户口径）。
     *
     * 原话：「只能看自己的申请单，由填写人账号来进行限制，管理员可不受限制」。
     * 判据 = 表内 asp_user1（创建人登录账号；ButtonService.insertRow 在新增那一刻写入，
     *   此后任何保存只动 asp_user2，不会被改成「最后修改人」）。
     * 收口位置在**服务端 SQL**（queryDocs 的 WHERE + loadOneDoc 的单据归属校验），
     *   前端传什么条件都绕不过去（与供应商门户 enforceSupplierScope 同一思路）。
     * 管理员（yj_user.is_admin='Y'）恒放行。
     */
    private static final java.util.Set<String> OWN_DOCS_PANELS = java.util.Set.of(
            "RD_SAMPLE_EXT");  // 外部开发样品申请单

    /**
     * 「可见全部单据」的权限词组（2026-11-11 用户口径）。
     *
     * <p>原话:「刘磊账号需要看到全部外部开发样品单信息」。刘磊 = 文件负责人(1025)，**不是管理员**，
     * 而 {@link #OWN_DOCS_PANELS} 对非管理员强制 {@code asp_user1 = 当前账号}
     * ⇒ 生产实测外部样品单 11 张他一张都看不到。
     *
     * <p>勾了该词的角色不追加归属过滤；勾给谁由组织架构「角色与面板权限」决定（用户 R7 口径
     * 「做成面板权限，把个人角色的权限配置好」）。词在 {@code yj_role_panel.perms} 的 csv 里。
     */
    private static final String PERM_VIEW_ALL = "view_all";

    /** 当前登录人是否对某面板有 view_all 权（管理员恒有；词在 yj_role_panel.perms） */
    private boolean canViewAllOf(String panelCode) {
        if (panelCode == null || panelCode.isBlank()) return false;
        if (isAdminLogin()) return true;
        String u = currentLogin();
        if (u == null) return false;
        try {
            java.util.List<String> rows = jdbc.queryForList(
                    "SELECT ISNULL(rp.perms,'') FROM yj_user usr "
                            + "JOIN yj_role_panel rp ON rp.role_id = usr.role_id "
                            + "WHERE usr.username = ? AND rp.panel_code = ?",
                    String.class, u, panelCode);
            for (String perms : rows) {
                for (String p : perms.split(",")) {
                    if (PERM_VIEW_ALL.equals(p.trim())) return true;
                }
            }
        } catch (RuntimeException ignore) {
            // 表/列缺失时按"没有该权"处理（与 loadOneDoc 的容错口径一致）
        }
        return false;
    }

    /** 当前登录账号（无会话返回 null） */
    private String currentLogin() {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : null;
    }

    /** 当前登录人是否管理员（查 yj_user.is_admin；无会话/查不到按非管理员处理） */
    private boolean isAdminLogin() {
        String u = currentLogin();
        if (u == null) return false;
        try {
            java.util.List<String> r = jdbc.queryForList(
                    "SELECT CASE WHEN is_admin = 'Y' THEN 'Y' ELSE 'N' END FROM yj_user WHERE username = ?",
                    String.class, u);
            return !r.isEmpty() && "Y".equals(r.get(0));
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * 两级审批面板(2026-10-04;2026-11-04 起含出厂检验报告;2026-11-06 起含首件/制程检验单):纸面「审核」= 一级审批通过的人、
     * 「批准」= 超级管理员,两个值分别写进表内的 审核人 / 审批人 列 —— 与 ButtonService 同一份口径
     * (直接引用 {@code ButtonService.ADMIN_L2_PANELS}:二级固定超级管理员的那一族 = 全部质量单据)。
     * 见 {@link #loadDocs} 里对虚拟字段「审核人」覆盖的例外。
     */
    /**
     * 纸面「审核人/审核时间」是**表内真值列**、不能被 yj_doc_status 虚拟字段覆盖的面板:
     * ① 质量单据两级审批一族({@link ButtonService#ADMIN_L2_PANELS});
     * ② 2026-11-09 起改为**单级审批**的首件/制程检验单({@link ButtonService#SINGLE_LEVEL_INSP_PANELS};
     *   用户口径「和来料检验一样的审批形式」)—— 审批通过时仍写表内「审核人」,不能覆盖成账号名。
     */
    private static boolean isTwoLevelSignPanel(String panelCode) {
        return panelCode != null && (ButtonService.ADMIN_L2_PANELS.contains(panelCode)
                || ButtonService.SINGLE_LEVEL_INSP_PANELS.contains(panelCode)
                // 2026-11-17 组装工艺管控清单（1117问题 #6 追加）：新增的纸面「审核人」是**表内真值列**
                //   （yj_field label 审核人 → 物理列 备用3，审批通过时由 ButtonService.writeFieldByLabel
                //    写入**姓名**）。若走下面的默认覆盖，会被 yj_doc_status.shr 换成**账号**
                //    （实测界面显示 "admin"），既丢了姓名也把账号当人名。
                //   与质量单据同一处理：表内有值就用表内，为空才退回 shr 兜底。
                || "RD_ASM_PROC".equals(panelCode)
                // 2026-11-17 炭棒工艺管控清单同理（「具体问题点」行10 补的审核人格）
                || "RD_MOLD_PROC".equals(panelCode));
    }

    private final PanelRegistry registry;
    private final JdbcTemplate jdbc;

    /**
     * 样品进度跟踪（2026-11-18 用户口径，Excel #9）：
     * 「设置类似产品文件列表的进度展示，提取样品单编号、客户名称、下单日期、审核人、确认人，
     *   字段填充列标题；同时需要列标题加一项进度描述……销售填写申请单之后可到此列表查询样品进展，
     *   可以看到到几级审核了」。
     *
     * <p>只读一屏：一行 = 一张外部开发样品单。数据源 = 头表 + {@code yj_doc_status}（审批状态），
     * 节点文案由前端纯函数按 pending/approve_node/archived/canceled 推导（可单测，见
     * {@code core/progress/sampleFlow.js}）—— 这里只给原始标记，不在 SQL 里拼中文文案，
     * 免得以后改口径要动 jar。</p>
     */
    /**
     * 手填客户建档（2026-11-18 用户口径，Excel #10）：
     * 「客户名称需要改为预选择和可直接手动输入……同时写进客户档案（KHDA），后续能选到，
     *   但是弹窗要求填写客户编号和联系人，也可以选择不填编号和联系人，
     *   但是不填就不回填客户档案」。
     *
     * <p>写 `dm_kh`（KHDA 面板现读的遗留表，用户已确认写这张），并打标记方便日后与金蝶同步行区分。</p>
     *
     * <p><b>为什么运行时读列清单</b>：`dm_kh` 是遗留表，联系人/备注等列名不规整（`联系人*` 一堆子列 +
     * 大量 `备用N`）。硬写列名一旦该列不存在就是 207 整条失败 —— 这里按 INFORMATION_SCHEMA 实际列拼 INSERT，
     * 缺哪列跳哪列（同 AGENTS §5⑤.1 的批编译期列名教训）。</p>
     *
     * @return created / exists / no_code
     */
    public String upsertCustomer(String name, String code, String contact) {
        String mc = name == null ? "" : name.trim();
        String dm = code == null ? "" : code.trim();
        String lxr = contact == null ? "" : contact.trim();
        if (mc.isEmpty()) throw new IllegalArgumentException("客户名称不能为空");
        if (dm.isEmpty()) return "no_code";   // 用户口径：不填编号就不回填档案

        java.util.Set<String> cols = new java.util.HashSet<>(jdbc.queryForList(
                "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='dm_kh'", String.class));
        if (!cols.contains("mc") || !cols.contains("dm"))
            throw new IllegalStateException("客户档案表结构异常（缺 dm/mc 列）");

        Integer n = jdbc.queryForObject(
                "SELECT COUNT(1) FROM dm_kh WHERE RTRIM(ISNULL(mc,N''))=? OR RTRIM(ISNULL(dm,N''))=?",
                Integer.class, mc, dm);
        if (n != null && n > 0) return "exists";

        java.util.List<String> c = new java.util.ArrayList<>();
        java.util.List<Object> v = new java.util.ArrayList<>();
        if (cols.contains("comm")) { c.add("comm"); v.add("0"); }
        c.add("dm"); v.add(dm);
        c.add("mc"); v.add(mc);
        if (!lxr.isEmpty()) {
            if (cols.contains("联系人")) { c.add("联系人"); v.add(lxr); }
            else if (cols.contains("备用1")) { c.add("备用1"); v.add(lxr); }
        }
        // 标记：备注列优先，没有就退 备用2
        if (cols.contains("备注")) { c.add("备注"); v.add("MES手工新建"); }
        else if (cols.contains("备用2")) { c.add("备用2"); v.add("MES手工新建"); }
        if (cols.contains("asp_time1")) { c.add("asp_time1"); v.add(new java.sql.Timestamp(System.currentTimeMillis())); }
        String sql = "INSERT INTO dm_kh (" + String.join(",", c) + ") VALUES ("
                + String.join(",", java.util.Collections.nCopies(c.size(), "?")) + ")";
        jdbc.update(sql, v.toArray());
        return "created";
    }

    /**
     * 自制料制程记录查询（2026-11-19 用户口径）：按 材料名 + 批次起止 查，一行 = 一个子批次。
     * 返回列与 Excel《记录查询界面》一致：主批次 / 子批次 / 流程卡 / 配料表 / 异常情况描述 /
     * 录入人 / **录入日期**（用户补充要求显示这一列）。
     *
     * <p>2026-12-09（用户口径）：「增加填写数量子批次后面」「二维码格式为材料名#主批次#总数量」
     * ⇒ 每行多回 `数量`（该子批次填的数量）与 `总数量`（**整张单**所有子批次数量之和，
     * 用相关子查询汇总，不受本页筛选影响；二维码第三段取它）。
     *
     * <p>2026-12-04（用户口径）：「**正面图片就是对应流程卡，反面就是对应配料表，不用额外增加**」
     * ⇒ 手机「自制料制程拍照」给每一件拍的**正面**并列到「流程卡」这一格、**反面**并列到「配料表」这一格
     * （锚点 `正面照片-&lt;行id&gt;` / `反面照片-&lt;行id&gt;`；与电脑端上传的 `流程卡-&lt;行id&gt;` /
     * `配料表-&lt;行id&gt;` 取并集），**不再单开两列** —— 之前只画 流程卡/配料表 两列、手机又写另外两列，
     * 现场拍完回来看是"一片 —"，以为没存上。
     */
    public List<java.util.Map<String, Object>> selfmadeRows(String name, String batchFrom, String batchTo, String field, String keyword) {
        StringBuilder sql = new StringBuilder(
                "SELECT ISNULL(CAST(d.id AS varchar(20)), '') AS 明细id, ISNULL(d.[序号], N'') AS 序号, h.[单据编号], ISNULL(h.[材料名], N'') AS 材料名, ISNULL(h.[主批次], N'') AS 主批次, "
              + "ISNULL(d.[子批次], N'') AS 子批次, d.[数量] AS 数量, ISNULL(d.[流程卡], N'') AS 流程卡, "
              + "ISNULL(d.[配料表], N'') AS 配料表, ISNULL(d.[正面照片], N'') AS 正面照片, "
              + "ISNULL(d.[反面照片], N'') AS 反面照片, ISNULL(d.[异常情况描述], N'') AS 异常情况描述, "
              + "ISNULL(h.[录入人], N'') AS 录入人, ISNULL(CONVERT(varchar(10), h.[单据日期], 23), '') AS 录入日期, "
              // 删除确认按整单有效明细数判断，不能把筛选后的最后一行误当成整单。
              + "(SELECT COUNT(*) FROM rd_selfmade_detail x WHERE x.[单据编号]=h.[单据编号] AND ISNULL(x.asp_cancel,'N')<>'Y') AS 单据行数, "
              + "(SELECT SUM(ISNULL(x.[数量], 0)) FROM rd_selfmade_detail x "
              + " WHERE x.[单据编号] = h.[单据编号] AND ISNULL(x.asp_cancel, 'N') <> 'Y') AS 总数量 "
              + "FROM rd_selfmade_head h JOIN rd_selfmade_detail d ON d.[单据编号] = h.[单据编号] "
              + "WHERE ISNULL(h.asp_cancel, 'N') <> 'Y' AND ISNULL(d.asp_cancel, 'N') <> 'Y' "
              + SelfmadeRowService.ACTIVE_DOC);
        java.util.List<Object> args = new java.util.ArrayList<>();
        if (name != null && !name.isBlank()) { sql.append(" AND h.[材料名] LIKE ?"); args.add("%" + name.trim() + "%"); }
        // 2026-11-19 用户口径：「查询可以根据字段内容进行查询，字段加入主批次、材料名」
        //   字段白名单（列名写死、绝不拼外部输入）→ 该字段 LIKE 关键字；field 为空则忽略。
        if (keyword != null && !keyword.isBlank()) {
            String col = switch (field == null ? "" : field.trim()) {
                case "主批次" -> "h.[主批次]";
                case "材料名" -> "h.[材料名]";
                case "子批次" -> "d.[子批次]";
                case "异常情况描述" -> "d.[异常情况描述]";
                case "录入人" -> "h.[录入人]";
                case "单据日期" -> "CONVERT(varchar(10), h.[单据日期], 23)";
                default -> null;
            };
            if (col != null) { sql.append(" AND ISNULL(" + col + ", '') LIKE ?"); args.add("%" + keyword.trim() + "%"); }
        }
        if (batchFrom != null && !batchFrom.isBlank()) { sql.append(" AND ISNULL(h.[主批次],'') >= ?"); args.add(batchFrom.trim()); }
        if (batchTo != null && !batchTo.isBlank()) { sql.append(" AND ISNULL(h.[主批次],'') <= ?"); args.add(batchTo.trim()); }
        sql.append(" ORDER BY h.[主批次] DESC, h.[单据编号] DESC, TRY_CAST(d.[序号] AS int)");
        java.util.List<java.util.Map<String, Object>> rows = jdbc.query(sql.toString(), (rs, i) -> {
            java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("明细id", rs.getString("明细id"));
            row.put("单据行数", rs.getInt("单据行数"));
            row.put("序号", rs.getString("序号"));
            row.put("单据编号", rs.getString("单据编号"));
            row.put("材料名", rs.getString("材料名"));
            row.put("主批次", rs.getString("主批次"));
            row.put("子批次", rs.getString("子批次"));
            row.put("数量", rs.getBigDecimal("数量"));
            row.put("总数量", rs.getBigDecimal("总数量"));
            row.put("流程卡", rs.getString("流程卡"));
            row.put("配料表", rs.getString("配料表"));
            row.put("正面照片", rs.getString("正面照片"));
            row.put("反面照片", rs.getString("反面照片"));
            row.put("异常情况描述", rs.getString("异常情况描述"));
            row.put("录入人", rs.getString("录入人"));
            row.put("录入日期", rs.getString("录入日期"));
            return row;
        }, args.toArray());
        attachSelfmadeFiles(rows);
        return rows;
    }

    /**
     * 查询页的附件清单（2026-11-19 用户报障「流程卡/配料表只显示文件名文本、点击打不开」；
     * 2026-11-20 生产库复核后修正根因）：
     * <p>根因不是"附件没上传"，也不只是"锚点前缀写错" —— 是**单号变了**：
     * 自制料录入页保存时载荷只带「单据编号」、没带后端 save() 读取的「编号」，
     * 后端每次都当新建单 ⇒ 另开一张头表单号（如 ZL-…-0002），并把带 id 的明细行
     * **改挂到新单号**下；而附件仍留在上传当时的旧单号（如 ZL-…-0001）下。
     * 于是查询页拿本页单号去精确查附件，查空 ⇒ 显示「—」。
     * <p>实测：附件 field_key 的数字段 = **明细行 id**（不是序号；0005 的 8..11 与
     * 序号 1..4 对不上），所以「字段名-序号」不能替代行 id。
     * <p>解析策略（每行按顺序，任一级命中即返回；全程一次批量查询、无 N+1）：
     * <ol>
     *   <li>① 字段名-明细行id：先本单，再**跨单**（明细行 id 全局唯一，换号后旧附件仍能命中）；</li>
     *   <li>② 字段名-序号（本单）：用户口径里的旧锚点形态，兼容 序号 与 id 相同的历史数据；</li>
     *   <li>③ 该单按 file_name 与列里存的文件名逐一匹配（列里可能是多文件、逗号/分号/冒号分隔）；</li>
     *   <li>④ 同一单该字段名只有一组时直接取这组（仅单行单）。</li>
     * </ol>
     * <p>返回元素与 {@code /attachment/list} 同构：id / fileName / fileSize / contentType /
     * uploader / uploadTime —— 可直接作为 FileAttachCell 的 attachments 入参。
     */
    private void attachSelfmadeFiles(java.util.List<java.util.Map<String, Object>> rows) {
        if (rows.isEmpty()) return;
        java.util.LinkedHashSet<String> docNos = new java.util.LinkedHashSet<>();
        for (java.util.Map<String, Object> row : rows) {
            String no = strOf(row.get("单据编号"));
            if (no.isEmpty()) continue;
            docNos.add(no);
        }
        if (docNos.isEmpty()) return;
        String in = String.join(",", java.util.Collections.nCopies(docNos.size(), "?"));
        // 候选池 = 本页单据的附件 + 本页明细行 id 锚点跨单命中的附件（EXISTS 按 d.id 匹配，
        // 不把每行 id 当参数传，避免明细行多时超 SQL Server 2100 参数上限）。
        // 2026-11-20 生产库实测：附件在 0001/0004、明细行已挪到 0002/0005，靠后半段才能命中。
        java.util.List<java.util.Map<String, Object>> files = jdbc.queryForList(
                "SELECT a.id, a.doc_no AS docNo, a.field_key AS fieldKey, a.file_name AS fileName, "
              + "a.file_size AS fileSize, a.content_type AS contentType, a.asp_user1 AS uploader, "
              + "CONVERT(varchar(19), a.asp_time1, 120) AS uploadTime "
              + "FROM yj_attachment a WHERE a.panel_code = N'RD_SELFMADE' AND ("
              + "a.doc_no IN (" + in + ") OR EXISTS (SELECT 1 FROM rd_selfmade_detail d "
              + "WHERE d.[单据编号] IN (" + in + ") AND a.field_key IN ("
              + "N'流程卡-' + CAST(d.id AS varchar(20)), N'配料表-' + CAST(d.id AS varchar(20)), "
              + "N'正面照片-' + CAST(d.id AS varchar(20)), N'反面照片-' + CAST(d.id AS varchar(20))))) "
              + "ORDER BY a.id", duplicateArgs(docNos));
        for (java.util.Map<String, Object> row : rows) {
            String no = strOf(row.get("单据编号"));
            // 「字段名本身」这级兜底只对**单行单**开放：多行单的旧数据整单挂在同一个键下，
            // 逐行复制会把同一份文件贴到每一行（错行比空着更糟）。
            boolean singleRow = Integer.valueOf(1).equals(row.get("单据行数"));
            // 用户口径（2026-12-04）：「**正面图片就是对应流程卡，反面就是对应配料表，不用额外增加**」
            // ⇒ 手机「自制料制程拍照」拍的两面**并进这两格**，不再单开「正面照片/反面照片」列：
            //    流程卡 = 电脑端上传的 流程卡-<行id>  ∪ 手机拍的 正面照片-<行id>
            //    配料表 = 电脑端上传的 配料表-<行id>  ∪ 手机拍的 反面照片-<行id>
            // 两边都有的行两处都列（同一份文件按附件 id 去重，不会重复出现）。
            row.put("流程卡附件", mergeSelfmadeFiles(
                    pickSelfmadeFiles(files, "流程卡", no, row.get("明细id"), row.get("序号"),
                            row.get("流程卡"), singleRow),
                    pickSelfmadeFiles(files, "正面照片", no, row.get("明细id"), row.get("序号"),
                            row.get("正面照片"), singleRow)));
            row.put("配料表附件", mergeSelfmadeFiles(
                    pickSelfmadeFiles(files, "配料表", no, row.get("明细id"), row.get("序号"),
                            row.get("配料表"), singleRow),
                    pickSelfmadeFiles(files, "反面照片", no, row.get("明细id"), row.get("序号"),
                            row.get("反面照片"), singleRow)));
        }
    }

    /** 两批附件按 id 并集（前者在前）；用于「电脑端上传」与「手机拍的那一面」合成同一格。 */
    private java.util.List<java.util.Map<String, Object>> mergeSelfmadeFiles(
            java.util.List<java.util.Map<String, Object>> primary,
            java.util.List<java.util.Map<String, Object>> extra) {
        if (extra.isEmpty()) return primary;
        if (primary.isEmpty()) return extra;
        java.util.LinkedHashMap<Object, java.util.Map<String, Object>> byId = new java.util.LinkedHashMap<>();
        for (java.util.Map<String, Object> f : primary) byId.put(f.get("id"), f);
        for (java.util.Map<String, Object> f : extra) byId.putIfAbsent(f.get("id"), f);
        return new java.util.ArrayList<>(byId.values());
    }

    /** 同一批单号再排一遍（SQL 里 doc_no 与 EXISTS 子查询各要一份），保持参数顺序与占位符一致。 */
    private static Object[] duplicateArgs(java.util.Collection<String> values) {
        java.util.List<Object> args = new java.util.ArrayList<>(values.size() * 2);
        args.addAll(values);
        args.addAll(values);
        return args.toArray();
    }

    /**
     * 单行附件匹配：① 字段-明细行id（本单 → 跨单）→ ② 字段-序号（本单）→
     * ③ 列内文件名（本单）→ ④ 字段名本身（仅单行单）。
     */
    private java.util.List<java.util.Map<String, Object>> pickSelfmadeFiles(
            java.util.List<java.util.Map<String, Object>> files, String baseKey, String docNo, Object rowId,
            Object seq, Object columnText, boolean singleRow) {
        if (files.isEmpty()) return java.util.List.of();
        String id = strOf(rowId);
        if (!id.isEmpty()) {
            String anchor = baseKey + "-" + id;
            // ①-a 本单；①-b 跨单：保存换号后附件仍挂在旧单号下，明细行 id 全局唯一所以不会串行
            java.util.List<java.util.Map<String, Object>> hit = selfmadeHitByAnchor(files, anchor, docNo, true);
            if (hit.isEmpty()) hit = selfmadeHitByAnchor(files, anchor, docNo, false);
            if (!hit.isEmpty()) return selfmadeFilePayload(hit);
        }
        String seqText = strOf(seq).trim();
        if (!seqText.isEmpty()) {
            java.util.List<java.util.Map<String, Object>> hit =
                    selfmadeHitByAnchor(files, baseKey + "-" + seqText, docNo, true);
            if (!hit.isEmpty()) return selfmadeFilePayload(hit);
        }
        java.util.Set<String> names = selfmadeFileNames(columnText);
        if (!names.isEmpty()) {
            // ③ 只在本单按文件名匹配：文件名（1.jpg / 2.jpg）跨单会重名，跨单贴错比空着更糟；
            //    换号后的旧附件已由 ①-b 按明细行 id 精确命中，不需要再拿文件名跨单猜。
            java.util.List<java.util.Map<String, Object>> hit = selfmadeHitByNames(files, names, docNo, true);
            if (!hit.isEmpty()) return selfmadeFilePayload(hit);
        }
        // ④ 字段名本身：只在单行单兜底（多行单分不清是哪一行的，宁可空着也不贴错）
        if (!singleRow) return java.util.List.of();
        java.util.List<java.util.Map<String, Object>> hit = files.stream()
                .filter(f -> docNo.equals(strOf(f.get("docNo"))))
                .filter(f -> baseKey.equals(String.valueOf(f.get("fieldKey"))))
                .toList();
        return hit.isEmpty() ? java.util.List.of() : selfmadeFilePayload(hit);
    }

    /** 按锚点取附件；sameDocOnly=true 只认本单，false 允许跨单（明细行 id 全局唯一）。 */
    private java.util.List<java.util.Map<String, Object>> selfmadeHitByAnchor(
            java.util.List<java.util.Map<String, Object>> files, String anchor, String docNo, boolean sameDocOnly) {
        return files.stream()
                .filter(f -> anchor.equals(strOf(f.get("fieldKey"))))
                .filter(f -> !sameDocOnly || docNo.equals(strOf(f.get("docNo"))))
                .toList();
    }

    /** 按列内文件名取附件；本单专用（跨单重名风险，见 ③ 的注释）。 */
    private java.util.List<java.util.Map<String, Object>> selfmadeHitByNames(
            java.util.List<java.util.Map<String, Object>> files, java.util.Set<String> names, String docNo,
            boolean sameDocOnly) {
        return files.stream()
                .filter(f -> names.contains(strOf(f.get("fileName"))))
                .filter(f -> !sameDocOnly || docNo.equals(strOf(f.get("docNo"))))
                .toList();
    }

    /** 明细列里的文件名串（上传后由 AttachmentService 同步为「、」拼接）→ 去重后的文件名集合。 */
    private static java.util.Set<String> selfmadeFileNames(Object columnText) {
        String text = columnText == null ? "" : String.valueOf(columnText).trim();
        if (text.isEmpty()) return java.util.Set.of();
        java.util.LinkedHashSet<String> names = new java.util.LinkedHashSet<>();
        for (String part : text.split("[、,，;；:：\\n\\r]+")) {
            String name = part.trim();
            if (!name.isEmpty()) names.add(name);
        }
        return names;
    }

    /** 只回传前端要的字段（与 /attachment/list 同构），不把 doc_no/stored_name 等内部列抛出去。 */
    private static java.util.List<java.util.Map<String, Object>> selfmadeFilePayload(
            java.util.List<java.util.Map<String, Object>> files) {
        java.util.List<java.util.Map<String, Object>> out = new java.util.ArrayList<>(files.size());
        for (java.util.Map<String, Object> f : files) {
            java.util.Map<String, Object> item = new java.util.LinkedHashMap<>();
            item.put("id", f.get("id"));
            item.put("fileName", f.get("fileName"));
            item.put("fileSize", f.get("fileSize"));
            item.put("contentType", f.get("contentType"));
            item.put("uploader", f.get("uploader"));
            item.put("uploadTime", f.get("uploadTime"));
            out.add(item);
        }
        return out;
    }

    /** 样品进度跟踪认的两个外部样品面板（2026-11-20 用户口径：「追踪外部的两个样品面板」） */
    public static final String SAMPLE_FLOW_PANEL_EXT = "RD_SAMPLE_EXT";
    public static final String SAMPLE_FLOW_PANEL_ND = "RD_SAMPLE_ND";

    /**
     * 面板码归一（接口 {@code GET /px/sampleFlow?panel=}）：
     * 只认 {@link #SAMPLE_FLOW_PANEL_ND}，其余一律落回 {@link #SAMPLE_FLOW_PANEL_EXT}
     * —— 不传（旧调用/旧前端）与脏值都保持原有行为，不会把页面打死。
     */
    public static String normalizeSampleFlowPanel(String panel) {
        String p = panel == null ? "" : panel.trim();
        return SAMPLE_FLOW_PANEL_ND.equalsIgnoreCase(p) ? SAMPLE_FLOW_PANEL_ND : SAMPLE_FLOW_PANEL_EXT;
    }

    /** 兼容旧调用：不传面板 = 外部-开发样品单（原行为一字不变） */
    public List<java.util.Map<String, Object>> sampleFlowRows() {
        return sampleFlowRows(SAMPLE_FLOW_PANEL_EXT);
    }

    /**
     * 样品进度跟踪 · 双外部面板（2026-11-20 用户口径：
     * 「样品追踪应该是追踪外部的两个样品面板，现在只是一个，加上在这个界面可以切换分别追踪这两个外部的单据」）。
     *
     * <p>两种面板返回**同一套行契约**（前端只有一份渲染/筛选逻辑）：
     * 单据编号 / 客户名称 / 单据日期 / 审核人 / 确认人 / 进度描述 /
     * pending / approve_node / archived / canceled / signed。差异只在数据源与单级审批的映射：</p>
     * <ul>
     *   <li>{@link #SAMPLE_FLOW_PANEL_EXT} 外部-开发样品单：头表 {@code rd_sample_ext_head}，
     *       两级审批（提交 → 一级审核 → 二级确认 → 已审核）。**本单不在 DOC_ARCHIVE_PANELS**，
     *       二级通过后 {@code pending='N' + shr 有值 + archived 通常仍为 'N'} 是常态（只有修改保存
     *       等闭环才置 archived）⇒ 由 {@code signed} 表达「已审核」（2026-11-20 报障：此前节点推导
     *       只认 archived，整批已审单显示草稿）；</li>
     *   <li>{@link #SAMPLE_FLOW_PANEL_ND} 外部-非开发样品单：头表 {@code rd_sample_nondev_head}，
     *       **一级审批**（ButtonService.SAMPLE_SIGN_COLUMNS 把「确认」槽位指向「审核」列）。
     *       ① 确认人恒空（纸面/审批流都没有这一格）；
     *       ② approve_node 按一级口径收口（≥2 也只算 1），前端不会出现「待二级确认」；
     *       ③ 本单不在 DOC_ARCHIVE_PANELS，通过后是「已审核」而非归档 ⇒ 用
     *          {@code pending='N' 且 shr 非空} 映射成契约里的 archived 完成标记，
     *          signed 同口径下发（两面板契约一致，前端按同一套顺序判节点）。</li>
     * </ul>
     *
     * <p>签名真源是 {@code yj_doc_status.shr}，不是头表「审核/确认」落款：弃审
     * （ButtonService.unaudit）只清 shr/archived，不清样品单纸面落款，拿纸面判断会把弃审单误判成已审核。</p>
     *
     * <p>Controller 校验可读范围，这里再校验目标面板的可见、修改权限及单据归属。</p>
     */
    public List<java.util.Map<String, Object>> sampleFlowRows(String panel) {
        String code = normalizeSampleFlowPanel(panel);
        boolean nonDev = SAMPLE_FLOW_PANEL_ND.equals(code);
        // 可见范围必须与目标单据列表（queryDocs）同口径 —— 否则进度页列出来的单，
        // 点进去在列表里找不到：用户报障「点单号/点行不会跳到对应的样品单」的根因。
        //   ① 作废单：queryDocs 里 `s.canceled='Y'` 无条件排除；
        //   ② 本人归属：RD_SAMPLE_EXT 在 OWN_DOCS_PANELS，非管理员且无 view_all 只看 asp_user1=当前账号
        //      （RD_SAMPLE_ND 不在该集合，列表本身全量）。
        String me = currentLogin();
        SampleProgressOwner viewer = sampleProgressViewer(code, me);
        java.util.List<Object> args = new java.util.ArrayList<>();
        args.add(code);
        String scopeCond = sampleProgressScope(code, me, args);
        // 只聚合当前单的有效明细，尺寸供检索，不把一单多行拆成多张单。
        String detail = nonDev ? "rd_sample_nondev_detail" : "rd_sample_ext_detail";
        String extra = SampleProgressOwner.COLUMNS + ", "
                + "(SELECT ISNULL(d.[产品整体规格], N'') + NCHAR(10) + ISNULL(d.[炭棒规格], N'') + NCHAR(10) "
                + "FROM " + detail + " d WHERE d.[单据编号] = h.[单据编号] AND ISNULL(d.asp_cancel,'N') <> 'Y' "
                + "FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)') AS 尺寸要求, ";
        String sql = nonDev
                ? "SELECT h.[单据编号], "
                    + extra
                    + "ISNULL(h.[客户名称], N'') AS 客户名称, "
                    + "ISNULL(CONVERT(varchar(10), h.[单据日期], 23), '') AS 单据日期, "
                    + "ISNULL(h.[审核], N'') AS 审核人, "
                    // 非开发样品单纸面只有「申请 / 审核」两格 ⇒ 确认人恒空（列仍下发，契约统一）
                    + "CAST(N'' AS nvarchar(200)) AS 确认人, "
                    + "ISNULL(h.[进度描述], N'') AS 进度描述, "
                    + "ISNULL(s.pending, 'N') AS pending, "
                    // 一级审批：节点只可能是 1；脏数据里的 2 也收口成 1（不产生"待二级"）
                    + "CASE WHEN ISNULL(s.approve_node, 0) >= 2 THEN 1 ELSE ISNULL(s.approve_node, 0) END AS approve_node, "
                    // 单级通过 ⇒ pending='N' + shr 有值（「已审核」）；契约里用 archived 表达"完成"
                    + "CASE WHEN ISNULL(s.pending, 'N') = 'N' AND s.shr IS NOT NULL THEN 'Y' ELSE 'N' END AS archived, "
                    // 已签：pending 已结束且审批人已落库（shr 有值）⇒ 前端「已审核」中间态。
                    // archived 是本单的完成标记映射，signed 保留原始签名事实，两面板契约一致。
                    + "CASE WHEN ISNULL(s.pending, 'N') = 'N' AND s.shr IS NOT NULL THEN 'Y' ELSE 'N' END AS [signed], "
                    + "ISNULL(s.canceled, 'N') AS canceled "
                    + "FROM rd_sample_nondev_head h "
                    + "LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SAMPLE_ND' AND s.doc_no = h.[单据编号] "
                    + SampleProgressOwner.TRAIL
                    + "WHERE ISNULL(h.asp_cancel, 'N') <> 'Y' "
                    + scopeCond
                    + " AND ISNULL(s.canceled, 'N') <> 'Y' "
                    + "ORDER BY h.[单据日期] DESC, h.[单据编号] DESC"
                : "SELECT h.[单据编号], "
                    + extra
                    + "ISNULL(h.[客户名称], N'') AS 客户名称, "
                    + "ISNULL(CONVERT(varchar(10), h.[单据日期], 23), '') AS 单据日期, "
                    + "ISNULL(h.[审核], N'') AS 审核人, "
                    + "ISNULL(h.[确认], N'') AS 确认人, "
                    + "ISNULL(h.[进度描述], N'') AS 进度描述, "
                    + "ISNULL(s.pending, 'N') AS pending, "
                    + "ISNULL(s.approve_node, 0) AS approve_node, "
                    + "ISNULL(s.archived, 'N') AS archived, "
                    // 已签：pending 已结束且 shr 有值（二级/一级审批通过），但 EXT 不是归档面板
                    // ⇒ archived 恒 'N'。下发该事实让前端显示「已审核」而不是「草稿」。
                    + "CASE WHEN ISNULL(s.pending, 'N') = 'N' AND s.shr IS NOT NULL THEN 'Y' ELSE 'N' END AS [signed], "
                    + "ISNULL(s.canceled, 'N') AS canceled "
                    + "FROM rd_sample_ext_head h "
                    + "LEFT JOIN yj_doc_status s ON s.panel_code = 'RD_SAMPLE_EXT' AND s.doc_no = h.[单据编号] "
                    + SampleProgressOwner.TRAIL
                    + "WHERE ISNULL(h.asp_cancel, 'N') <> 'Y' "
                    + scopeCond
                    + " AND ISNULL(s.canceled, 'N') <> 'Y' "
                    + "ORDER BY h.[单据日期] DESC, h.[单据编号] DESC";
        return jdbc.query(sql, (rs, i) -> {
            java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("单据编号", rs.getString("单据编号"));
            row.put("客户名称", rs.getString("客户名称"));
            row.put("单据日期", rs.getString("单据日期"));
            row.put("审核人", rs.getString("审核人"));
            row.put("确认人", rs.getString("确认人"));
            row.put("进度描述", rs.getString("进度描述"));
            row.put("尺寸要求", rs.getString("尺寸要求"));
            row.put("pending", rs.getString("pending"));
            row.put("approve_node", rs.getInt("approve_node"));
            row.put("archived", rs.getString("archived"));
            row.put("signed", rs.getString("signed"));
            row.put("canceled", rs.getString("canceled"));
            // 按详情页的优先级处理修改/删除申请，避免旧归档标记遮住正在走的审批。
            String status = sampleProgressStatus(code, rs);
            row.put("单据状态", status);
            row.put("可编辑进度", viewer.canEdit(rs, status));
            return row;
        }, args.toArray());
    }

    static String sampleProgressStatus(String code, java.sql.ResultSet rs) throws java.sql.SQLException {
        Map<String, Object> status = new HashMap<>();
        for (String key : List.of("modify_state", "deleting", "stopped", "shr", "effective", "erp_close_state", "approve_node"))
            status.put(key, rs.getObject(key));
        status.put("pending", rs.getString("owner_pending"));
        status.put("archived", rs.getString("raw_archive"));
        return docStatus(code, status);
    }

    String sampleProgressScope(String code, String me, List<Object> args) {
        if (!OWN_DOCS_PANELS.contains(code) || isAdminLogin() || canViewAllOf(code)) return "";
        if (me == null || me.isBlank()) return " AND 1 = 0 ";
        args.add(me);
        return " AND ISNULL(RTRIM(h.asp_user1),'') = ? ";
    }

    @org.springframework.beans.factory.annotation.Autowired
    private PanelPermissionService samplePermissions;

    // 进度页要求目标面板本身可见，不能借同模块或参照读取权限编辑。modify 不扩大行范围。
    SampleProgressOwner sampleProgressViewer(String code, String me) {
        if (me != null && me.equals(currentLogin())) {
            if (samplePermissions.isAdmin(me)) return new SampleProgressOwner(me, true);
            var words = samplePermissions.permsOf(me).getOrDefault(code, Set.of());
            if (words.contains("view")) return new SampleProgressOwner(me, words.contains("modify"));
        }
        throw new org.springframework.security.access.AccessDeniedException("没有查看该面板的权限");
    }

    private final TranslationService translations;
    private final GenerationStatusService generation;

    public QueryService(PanelRegistry registry, JdbcTemplate jdbc, TranslationService translations,
                        GenerationStatusService generation) {
        this.registry = registry;
        this.jdbc = jdbc;
        this.translations = translations;
        this.generation = generation;
    }

    /**
     * 自带左栏「分仓库」列表的面板 —— **只有它**认 {@code condition._whCodes}。
     *
     * <p>闸门理由(2026-10-15):库存状况表/台账/收发式汇总都有「仓库编码」列,一旦收到残留的
     * {@code _whCodes}(前端切面板没清干净、或别的客户端乱传),就会被静默过滤成 0 行 ——
     * 用户报的「库存明细的查询会影响到库存状况表」正是这类跨面板串味。前端同时改成"请求时派生",
     * 这里是服务端的第二道防线。
     */
    private static final List<String> WH_DOCK_PANELS = List.of("STOCK_DETAIL");
    /**
     * 左栏「单据状态页签」的取数控制键 —— **只有 {@link #STATUS_TAB_PANELS} 里的面板**认它。
     *
     * <p>用户口径(2026-11-10)：「出货功能检验中在左侧的列表中增加对应的页签实现已审核的完成单据和
     * 未完成的分开显示,增加在当前列表处的部分,不要修改其他页面的这个组件」。
     *
     * <p>值:{@code all}(不传/空 等价)= 不过滤 / {@code done} = 已完成 / {@code todo} = 未完成。
     * 前端只负责把当前页签原样放进 condition,过滤必须在**服务端**做 —— 左栏单据列表是后端分页
     * (50 条/页、合计 400+ 单),前端手里只有当前页那一屏;在页面上再筛一遍只会把"排到第 2 页的
     * 已完成单"全部漏掉,「共 N 条」也跟着变来变去。
     */
    public static final String STATUS_TAB_KEY = "_statusTab";

    /**
     * 左栏「日期范围」过滤的取数控制键(2026-12-07 用户口径):
     * 「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来,现在先固定下来为今年
     * 2026-1-1到现在。」
     *
     * <p>值 = `yyyy-MM-dd`;缺省/空 = 该端不设边界。过滤在**服务端**做(左栏是后端分页,
     * 前端只筛当前页等于骗人),翻成 {@code t.[单据日期] >= ?} / {@code t.[单据日期] < DATEADD(day,1,?)}。
     *
     * <p>与 {@link #STATUS_TAB_KEY} 同一套闸门思路:只对登记在 {@link #DATE_RANGE_PANELS} 的面板认,
     * 其余面板收到残留键**静默忽略**(防跨面板串味 —— 前端切面板没清干净时不能把别的列表筛空)。
     */
    public static final String DATE_FROM_KEY = "_dateFrom";
    public static final String DATE_TO_KEY = "_dateTo";

    /**
     * 认日期范围控制键的面板。供应商采购打印 + **采购/销售订单本身**(2026-12-07):
     * 前者是用户要的左栏过滤;后两者是「合单送货单/合单生单」选单窗的日期筛选 ——
     * 选单窗走的是同一个 {@link #queryDocs}(sourcePanel=PU_ORDER/SO_ORDER),不登记的话
     * 选单窗里的日期选择器会被静默忽略(2026-12-07 之前用 开始日期/结束日期 作键,doc 模式本来就不认)。
     */
    private static final java.util.Set<String> DATE_RANGE_PANELS =
            java.util.Set.of("PU_ORDER", "SO_ORDER", "SUPPLIER_PU_ORDER",
                    "QC_FIRST_INSP", "QC_LINE_PATROL"); // 手机质检按单据日期查看当天记录

    /**
     * 认 {@link #STATUS_TAB_KEY} 的面板 —— 工序检验单三张(未完成/已完成/全部)+ 检验数据记录
     * QC_INSP_REC(待处理/全部,2026-12-16;前端文案「待处理」= todo = 未提交与待审批,同一套 NOT done 判据)。
     *
     * <p>为什么要有这道闸门:前端切换面板时若没把页签清干净(或别的客户端乱传),别的面板收到残留的
     * {@code _statusTab=done} 就会被静默筛掉一半数据,而界面上看不出任何提示 —— 与
     * {@link #WH_DOCK_PANELS} 那次「库存明细的查询影响到库存状况表」(2026-10-15)是同一类跨面板串味,
     * 这里是服务端的第二道防线。转发一个不认识的面板号不该把面板打死,所以闸门外一律**静默忽略**。
     *
     * <p>以后别的面板也要这个页签:把面板号加进这个集合即可(前端自己决定要不要画页签),
     * SQL 一行都不用动。
     */
    private static final java.util.Set<String> STATUS_TAB_PANELS =
            java.util.Set.of("QC_PROC_INSP", "QC_ASM_INSP", "QC_FIRST_INSP", "QC_INSP_REC", "QC_SELF_INSP_REC");

    /**
     * 左栏页签「未完成」在**订单类面板**上的另一套口径(2026-12-04 用户口径)。
     *
     * <p>用户原话:「采购订单和销售订单要做成已完成和已审核的过滤。因为他们是拉取的已审核的数据。」
     * 追问确认:页签只要两段 —— <b>未完成 / 全部</b>,已完成塞进「全部」;草稿也不在默认页签里
     * (「默认看不见,只在全部里」)。
     *
     * <p>为什么不复用 {@link #STATUS_TAB_PANELS} 那套 done/todo:那套的 done 把「已审核」也算完成
     * (shr 非空 ⇒ done,因为出货检验单的"完成"就等于审完)。套到订单上会变成
     * <b>未完成 = 只剩草稿</b> —— 与订单的真实语义相反(订单的"完成"是金蝶把单关掉
     * {@code erp_close_state='S'},与审核是两件事)。
     *
     * <p>故订单口径单列一档:<b>未完成 = 已审核 且 金蝶未关单</b>
     * ({@code shr} 非空、{@code erp_close_state} 既不是 'S'(已完成)也不是 'H'(手工作中止),
     * 且不是作废/中止/删除申请中)。草稿、已完成、已中止这些**只在「全部」页签**里出现。
     *
     * <p>副本面板(供应商采购打印)的状态行记在源面板名下,与 loadStatus 同一折算。
     */
    private static final java.util.Set<String> ORDER_TODO_PANELS =
            java.util.Set.of("PU_ORDER", "SO_ORDER", "SUPPLIER_PU_ORDER");

    /**
     * 需要后端派生只读字段「检测周期」的面板 —— 出货检验单 **QC_PROC_INSP** 与
     * 出货检验表观 **QC_ASM_INSP**(2026-11-12 起表观单也按图2 纸面出,抬头第 1 行同款要这一格)。
     *
     * <p>用户口径(2026-11-11 图2《出货检验功能记录表》抬头第 1 行):「检测周期:首次填写表单时间-末次提交审核时间」;
     * 设计契约见 {@code docs/design/出货检验功能记录表-表样改造.md} §二 字段清单 / §四 后端:
     * 「虚拟字段,QueryService 下发,yj_field 不建」—— 所以只在这里算、**不落库**,任何面板元数据都不用动。
     *
     * <p>2026-11-12:QC_ASM_INSP(出货检验表观,原「组装成品检验单」)落成同款图2 矩阵纸面
     * (明细同样一行 = 检验项目 × 内部批次),所以它也要「检测周期」⇒ 一并纳入本闸门。
     * ⚠ 首次保存时间**不能写死表名**:见 {@link #loadFirstSaveTimes},表名取当前面板元数据的
     *   {@code head_table}。写死 {@code qc_proc_insp_head} 会让表观单拿到**别的单**的首次保存时间
     *   (两面板单号前缀不同,看似"查不到",实质是查错表)。
     *
     * <p>加闸门(而不是所有面板都算)的理由与 {@link #STATUS_TAB_PANELS} 同一类:这张单要多一次
     * 「按单号分组取 MIN(asp_time1)」的批量查询,只给真要显示的面板付这份代价。
     */
    private static final java.util.Set<String> DOC_CYCLE_PANELS = java.util.Set.of("QC_PROC_INSP", "QC_ASM_INSP");

    /**
     * 纸面右上「时间」要显示**提交审批时间戳**的面板(2026-11-23 用户口径:
     * 「时间取填写提交日期」;追问确认取提交审批时间戳，含时分)。
     *
     * <p>为什么要派生而不是直接用单据日期:不合格品处理单(制程) QC_BHC 的「单据日期」是业务日期，
     * 从不合格报告/出货检验单带出来时会是来源单的旧日期(实测:09-10 的旧单在 11 月打开右上仍显示 09-10)，
     * 用户要看的是"这张单什么时候填写/提交的"。故:
     * <ul>
     *   <li>已提交/已审核 ⇒ {@code yj_doc_status.pending_at}(提交审批时刻，含时分);</li>
     *   <li>历史单 pending_at 为空但已审核 ⇒ {@code shsj}(审核时刻);</li>
     *   <li>草稿 ⇒ 头表 {@code asp_time1}(首次填写/保存时刻，批量一次查);</li>
     *   <li>三者都没有 ⇒ 空串(纸面留空，不编造)。</li>
     * </ul>
     * 只读派生、**不落库**、不进 yj_field(属后端合成行键，与「检测周期」「发起人」同类)。
     */
    private static final java.util.Set<String> DOC_SUBMIT_TIME_PANELS = java.util.Set.of("QC_BHC", "QC_BHCP");

    /**
     * 供应商门户的数据范围控制键(2026-10-25 用户口径「供应商打印面版的前端要与采购订单一致。
     * 只是显示和权限不一样」)。
     *
     * <p>供应商端**直接复用采购订单面板**(同一个 PanelxList、同一套版式与打印),它把登录态里绑定的
     * 供应商编码放进 {@code condition["__supplierScope"]};本类在**服务端**把它翻译成
     * {@code [供应商编码] LIKE 值} 并 AND 进 WHERE —— 与「查询」弹窗里选供应商完全同一口径
     * (供应商编码在本系统按**名称**存,金蝶口径,故用 LIKE 与 appendDocFilters 的字段条件一致)。
     *
     * <ul>
     *   <li>键以双下划线开头 = 控制键,不是字段标签 ⇒ 通用字段循环(appendDocFilters)不会误吃;这里显式剔除;</li>
     *   <li>**只在单据模式生效**;面板里没有「供应商编码」列 ⇒ 直接 403(宁可报错,也不当成"没有过滤"放全量);</li>
     *   <li>值来自登录态由前端带上来,但真正的隔离还有两层:SupplierPortalGuardFilter(供应商会话除门户接口
     *       外一律 403)+ 门户接口自身按服务端认定的 supplier_code 过滤。这里这一层是在"允许的
     *       /px/queryFormDataList"上再加一道数据范围,防止把整表拉走。</li>
     * </ul>
     */
    public static final String SUPPLIER_SCOPE_KEY = "__supplierScope";

    /**
     * 供应商会话可用的**唯一**面板接口(2026-10-25 用户口径「供应商打印面版的前端要与采购订单一致。
     * 只是显示和权限不一样」)。
     *
     * <p>供应商端直接渲染采购订单面板(PanelxList),它必须能取数;而供应商会话在
     * {@code SupplierPortalGuardFilter} 里被默认拒绝(其余 /api 一律 403)。所以这里把
     * 「查询列表」这一条**定向放行**,代价是:范围过滤必须在服务端完成,不能依赖前端。
     * 故 {@link #queryFormDataList} 在**供应商会话**下会**忽略**前端传来的条件,强制
     * {@code 供应商编码 = 登录账号绑定的供应商}(见 {@link #enforceSupplierScope})。
     *
     * <p>只放行这一条:getPanelConfig(元数据)、getFormDescriptor(单据详情)、callButton(动作)、
     * deleteForms 等一律仍被过滤器挡住 —— 供应商拿不到编辑态需要的接口,写不了也看不到别人的单。
     */
    public static final String PANEL_LIST_PATH = "/api/px/queryFormDataList";

    /**
     * 供应商会话可用的**面板元数据**接口(2026-10-25 同上口径)。
     *
     * <p>采购订单面板的**工具栏按钮组**(「打印」组里是 打印采购订单/预览/导出/打印材料码)、
     * 明细页签、表头字段都来自这一条配置接口 —— 不放行,供应商端就只剩一颗「查询」,
     * 与采购订单长得不一样(而这正是用户要的一致)。它是**只读元数据**,不含业务数据;
     * 业务数据的范围过滤仍由 {@link #enforceSupplierScope} 在列表接口上强制。
     */
    public static final String PANEL_CONFIG_PATH = "/api/px/getPanelConfig";

    /**
     * 供应商会话可用的**单张单据详情**接口(2026-10-25 用户口径「只有打印按钮和查询」)。
     *
     * <p>纸质单打印(print-formats)与明细预览都走这一条取「头 + 明细行」。不放行 ⇒ 点「打印」
     * 拿不到数据(实测:下拉里有 打印采购订单,点了没纸)。它是**只读**取数,但会返回完整单据内容,
     * 所以必须在服务端限定范围:{@link #loadOneDoc} 不走列表过滤,故由
     * {@link #supplierMayReadDoc} 逐单核对「这张单的供应商编码 = 当前会话的供应商编码」,不符即 403。
     */
    public static final String FORM_DESCRIPTOR_PATH = "/api/px/getFormDescriptor";

    /** 供应商会话读取单张单据前的归属核对(见 {@link #FORM_DESCRIPTOR_PATH}) */
    public boolean supplierMayReadDoc(String panelCode, String docNo) {
        String code = sessionSupplierCode();
        if (code == null) return true;                 // 内部账号:不限制
        if (code.isEmpty()) return false;              // 供应商账号已停用
        if (!SUPPLIER_PANEL_CODE.equals(panelCode)) return false;
        if (docNo == null || docNo.isBlank()) return false;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM bd_pu_order WHERE [单据编号] = ? AND ISNULL([供应商编码],N'') = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, docNo.trim(), code);
            return n != null && n > 0;
        } catch (RuntimeException e) {
            return false;                              // 查不到就拒绝(默认拒绝)
        }
    }

    /**
     * 按**材料码打印单号**(`bd_pu_label.单据编号`,如 MQ-2026-10-0024)反查它属于哪张采购订单。
     *
     * <p>用途:重打 / 作废接口收的是打印单号,供应商会话要据此核对归属
     * (见 PxController.requireMaterialLabelAccessByLabelDoc)。查不到或已作废 → 空串。
     */
    public String supplierOrderOfLabelDoc(String labelDocNo) {
        String no = labelDocNo == null ? "" : labelDocNo.trim();
        if (no.isEmpty()) return "";
        try {
            String orderNo = jdbc.queryForObject(
                    "SELECT TOP 1 ISNULL([采购订单号],N'') FROM bd_pu_label"
                            + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    String.class, no);
            return orderNo == null ? "" : orderNo.trim();
        } catch (RuntimeException e) {
            return "";                                  // 查不到就拒绝(默认拒绝)
        }
    }

    /**
     * 当前登录人若是供应商会话,返回其绑定供应商编码(否则 null)。
     * 抽成静态方法是为了让过滤器与 QueryService 用**同一个判据**(都在 yj_supplier_account 上),
     * 不在 QueryService 里再注入一份 SupplierPortalService 造成循环依赖风险。
     *
     * <p>返回值三态:
     * <ul>
     *   <li>{@code null} = 不是供应商账号(内部账号);</li>
     *   <li>{@code ""} = 是供应商账号但**已停用**;</li>
     *   <li>其它 = 该账号绑定的供应商编码。</li>
     * </ul>
     * 2026-10-29 改为 public:材料码打印的权限闸门(PxController.requireMaterialLabelAccess)也要用它区分
     * 「内部账号按面板权 / 供应商账号按逐单归属」。
     */
    public String sessionSupplierCode() {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        String user = auth != null && auth.getName() != null && !auth.getName().isBlank() ? auth.getName() : null;
        if (user == null) return null;
        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT supplier_code, enabled FROM yj_supplier_account WHERE username = ?", user);
            if (rows.isEmpty()) return null;
            if (!"1".equals(String.valueOf(rows.get(0).get("enabled")))) return "";
            Object code = rows.get(0).get("supplier_code");
            return code == null ? null : String.valueOf(code).trim();
        } catch (RuntimeException e) {
            return null;   // 表未建/库抖动:按"不是供应商"处理(与 SupplierPortalService 同口径)
        }
    }

    /**
     * 供应商会话的范围收口(服务端权威,不信前端):
     * ① 只允许 PU_ORDER 面板(供应商端就是采购订单页;别的面板一律拒绝);
     * ② 条件里的「供应商编码」**无条件覆盖**成登录态认定的编码 —— 前端不传、传错、传空都无效;
     * ③ 前提是该面板确实有「供应商编码」字段,否则等价于"没有范围"⇒ 直接拒绝(宁可报错也不漏数据)。
     */
    private Map<String, Object> enforceSupplierScope(String panelCode, Map<String, Object> condition, String code) {
        if (!SUPPLIER_PANEL_CODE.equals(panelCode)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "供应商账号只能查询「供应商采购打印」面板:" + panelCode);
        }
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        if (def.byLabel("供应商编码") == null) {
            throw new org.springframework.security.access.AccessDeniedException("采购订单面板缺少「供应商编码」字段,无法限定范围");
        }
        Map<String, Object> merged = condition == null ? new LinkedHashMap<>() : new LinkedHashMap<>(condition);
        merged.remove(SUPPLIER_SCOPE_KEY);
        merged.put("供应商编码", code);   // 覆盖式写入:前端任何同名条件都被丢弃
        return merged;
    }

    /**
     * 供应商端唯一允许的面板(2026-10-25 用户口径「是多做一个和采购订单一样的供应商面版,
     * 只有打印按钮和查询(查询必须只能查供应商关联的数据)按钮的」)。
     *
     * <p>它是 PU_ORDER 的**元数据副本**(同一张 bd_pu_order/bl_pu_order,字段逐列复制,
     * 见 tools/migrate-supplier-po-panel-20261025.sql),工具栏只有「查询 + 打印」。
     * 供应商会话**只能**查这一张;查别的一律拒绝(见 {@link #enforceSupplierScope})。
     */
    public static final String SUPPLIER_PANEL_CODE = "SUPPLIER_PU_ORDER";

    public Map<String, Object> queryFormDataList(String panelCode, String keyword,
                                                 Map<String, Object> condition, int pageNo, int pageSize) {
        return queryFormDataList(panelCode, keyword, condition, pageNo, pageSize, null);
    }

    /**
     * @param advFilters 查询弹窗「高级筛选」条件行 [{field=字段标签, op, value}];仅平表模式(报表)生效,
     *                   逐条 AND 并入 WHERE —— 全表过滤,分页 totalSize 与导出口径一致。
     *                   单据/档案模式忽略该参数(它们本来就在 Java 侧按行过滤)。
     */
    public Map<String, Object> queryFormDataList(String panelCode, String keyword,
                                                 Map<String, Object> condition, int pageNo, int pageSize,
                                                 List<Map<String, Object>> advFilters) {
        return queryFormDataList(panelCode, keyword, condition, pageNo, pageSize, advFilters, false);
    }

    /**
     * @param countOnly 只要「共 N 条」不要行。前端「参照字段行数」判定(≤20 弹窗 / &gt;20 下拉,
     *                  {@code engine.refRowCount})只需要 totalSize,却会走完整取数 —— 对
     *                  **档案模式**(如商品档案 INV:3,874 行 × 75 列 = 4.1 MB,且档案模式按契约
     *                  忽略 pageSize 全量返回)这一条就把 4 MB 白拉一遍。库存报表三张
     *                  (库存状况表/库存台账/收发存汇总表)的「存货」参照全指 INV ⇒ 每次打开
     *                  都白拉一次,并行负载下实测 28~36 s &gt; 前端 axios 15 s 线(2026-10-15)。
     *                  置 true 时:照常算 totalSize,直接返回空 list,不执行取数 SQL。
     */
    public Map<String, Object> queryFormDataList(String panelCode, String keyword,
                                                 Map<String, Object> condition, int pageNo, int pageSize,
                                                 List<Map<String, Object>> advFilters, boolean countOnly) {
        return queryFormDataList(panelCode, keyword, condition, pageNo, pageSize, advFilters, countOnly, null);
    }

    /** 列表排序方式常量:{@code time}(缺省,单据日期倒序)/ {@code pending}(未处理优先,见 {@link #queryDocs}) */
    public static final String SORT_TIME = "time";
    public static final String SORT_PENDING = "pending";

    /**
     * @param sortMode 列表排序方式(2026-12-03 用户口径):{@code null}/空/{@code time} = 老口径
     *                 (单据日期 DESC → asp_time1 DESC → 单号 DESC),{@code pending} = **未处理优先**
     *                 (未处理=不是已审核 或 未转ERP,组内仍按老口径排)。只对**带 是否已转ERP 列**的
     *                 单据面板生效 —— 见 {@link #queryDocs} 的口径注释。
     */
    public Map<String, Object> queryFormDataList(String panelCode, String keyword,
                                                 Map<String, Object> condition, int pageNo, int pageSize,
                                                 List<Map<String, Object>> advFilters, boolean countOnly,
                                                 String sortMode) {
        PanelRegistry.PanelDef def = registry.panel(panelCode);
        // 供应商会话的范围收口(2026-10-25):优先级最高 —— 登录态认定的供应商编码**覆盖**前端一切条件,
        // 见 {@link #enforceSupplierScope}。这样即便把本条接口放行给供应商,也拉不到别人的单。
        String sessionSupplier = sessionSupplierCode();
        if (sessionSupplier != null) {
            if (sessionSupplier.isEmpty()) {
                throw new org.springframework.security.access.AccessDeniedException("供应商账号已停用,请联系采购部");
            }
            condition = enforceSupplierScope(panelCode, condition, sessionSupplier);
        }
        // 供应商范围控制键(2026-10-25):先摘出来,再按需折成「供应商编码 LIKE 值」——
        // 见 {@link #SUPPLIER_SCOPE_KEY} 的长注释。放最前是因为后面三种模式都要用它。
        String supplierScope = "";
        if (condition != null && condition.get(SUPPLIER_SCOPE_KEY) != null) {
            supplierScope = String.valueOf(condition.get(SUPPLIER_SCOPE_KEY)).trim();
            if (!supplierScope.isEmpty()) {
                condition = new LinkedHashMap<>(condition);
                condition.remove(SUPPLIER_SCOPE_KEY);
                condition.put("供应商编码", supplierScope);   // 与弹窗选供应商同一口径(按名称 LIKE)
            } else {
                condition = new LinkedHashMap<>(condition);
                condition.remove(SUPPLIER_SCOPE_KEY);
            }
        }
        Map<String, String> l2c = def.labelToCol();
        if ("flat".equals(def.mode())) {
            return queryFlat(def, keyword, condition, l2c, pageNo, pageSize, advFilters, countOnly);
        }
        return def.isDoc() ? queryDocs(def, keyword, condition, l2c, pageNo, pageSize, advFilters, countOnly, sortMode)
                : queryArchive(def, keyword, condition, l2c, pageNo, pageSize, countOnly);
    }

    // ============ 平表模式(报表/库存状况,一行一记录直接返回) ============

    private Map<String, Object> queryFlat(PanelRegistry.PanelDef def, String keyword,
                                          Map<String, Object> condition, Map<String, String> l2c,
                                          int pageNo, int pageSize, List<Map<String, Object>> advFilters,
                                          boolean countOnly) {
        boolean ledger = "STOCK_LEDGER".equals(def.code()); // 台账:正序 + 首期初行/末期末行(T+ 三段式)
        // 服务端每页条数上限(2026-10-15):库存报表三张是「整表重算型」视图,单页行数直接决定
        // 响应体与前端渲染量;面板配置(page_size=50)就是期望值,任何客户端要更多都夹回该值。
        pageSize = Math.min(Math.max(pageSize, 1), flatPageCap(def));
        String hint = recompileOnRead(def.lineTable()) ? " OPTION (RECOMPILE)" : "";
        String cols = selectCols(def, def.fields(), null);
        StringBuilder where = new StringBuilder("WHERE ").append(cancelFilter(def.lineTable()));
        List<Object> args = new ArrayList<>();
        // 台账/库存状况(级联面板)的 仓库/存货 条件:一律交给 appendDirectFilters 的「编码优先、退化名称」
        // 口径(见其长注释)。**这里不再把名称位当编码比** —— 2026-10-20 事故就是这里写死了
        // `RTRIM(t.[仓库编码]) = 仓库值`,而弹窗里放的是名称 ⇒ 台账查询恒 0 行明细(只剩期初/期末两行)。
        appendDirectFilters(def, def.lineTable(), where, args, keyword, condition, l2c, "t");
        // 只汇总已经挂接到自制采购目录的报告。历史制程保留在报告的历史页签。
        if ("QC_SELF_INSP_REC_DETAIL".equals(def.code())) where.append(" AND t.[检验单号] IS NOT NULL");
        // 状态闸门(2026-11-11,声明见 PanelDef.statusGate / yj_panel.config):
        //   面板可声明「列表默认只返回 某字段=某值 的行」,前端那个「含…」复选框
        //   会在 condition 里带 `_statusScope='all'` 才放开。
        //   ⚠ 闸门必须在**服务端**这一层加:否则查询弹窗/高级筛选/关键字/翻页/导出
        //     都能把被闸住的行捞回来(用户口径「查询也是一样,没勾选之前查询不出来」)。
        //   ⚠ 字段标签必须已登记(否则拼出「列名无效」直接 500)—— 没登记就不闸,只打一条 warn。
        PanelRegistry.PanelDef.StatusGate gate = def.statusGate();
        if (gate != null) {
            String gateCol = l2c.get(gate.field());
            if (gateCol == null) {
                org.slf4j.LoggerFactory.getLogger(QueryService.class)
                        .warn("[statusGate] 面板 {} 声明的闸门字段「{}」未在 yj_field 登记,闸门不生效", def.code(), gate.field());
            } else if (!"all".equalsIgnoreCase(strOf(condition == null ? null : condition.get("_statusScope")))) {
                where.append(" AND t.[").append(gateCol).append("] = ?");
                args.add(gate.value());
            }
        }
        appendAdvFilters(advFilters, where, args, l2c, "t");

        Integer total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + def.lineTable() + " t " + where + hint, Integer.class, args.toArray());

        // 台账三段式:首行=期初结存(仅期初组有值),末行=期末结存(仅期末组有值)。
        // 期初=查询段起点前的累计;期末=期初+段内净额。依赖弹窗必填的 仓库/存货/日期段。
        // 两行合成行也算进 totalSize(分页页码才对得上),故在 countOnly 分支之前先判。
        int totalOut = total == null ? 0 : total;
        boolean ledgerSynthetic = ledger && condition != null
                && !strOf(condition.get("仓库")).isBlank() && !strOf(condition.get("存货")).isBlank()
                && !strOf(condition.get("开始日期")).isBlank() && !strOf(condition.get("结束日期")).isBlank();
        if (ledgerSynthetic) totalOut += 2;

        // 只要「共 N 条」:到此为止(argv 见方法注释),不再执行取数 SQL
        if (countOnly) {
            Map<String, Object> counted = new HashMap<>();
            counted.put("totalSize", totalOut);
            counted.put("list", List.of());
            return counted;
        }

        // 报表「数量列」的**整段合计**(2026-11-18 用户口径「报工数量下面要有一个合计数量」)。
        // 为什么必须在服务端算:报表列表是后端分页(50 行/页),前端 el-table 的 show-summary
        //   只拿到**当前页**的行 ⇒ 按日期段汇总时页脚只有第 1 页的 50 行,数字是错的。
        // 口径:只合计 dataType=「数值」的列(报工数量 / 完成数量 —— 报工、完工明细两张报表的数量列),
        //   其它 小数/整数 列维持原来的本页合计不动:范围最小,也不给 20+ 张报表都加一条 SUM
        //   (库存台账/收发存/状况三张是整表重算视图,pageCap=50,绝不能在这里再扫一遍)。
        Map<String, Object> reportSums = reportQuantitySums(def, where, args, l2c);

        // 列表默认排序(2026-10-14 用户口径「应该最新的单据日期在最上面」):
        //   有日期列且该列确实存在 ⇒ 「日期 DESC, id DESC」(同一天按录入先后倒排);
        //   否则退回 id DESC(原行为);台账(ledger)保持 id ASC。
        // ⚠ 必须确认列真实存在:面板的 date_col 未必落在列表用的这张表上(单据面板的日期在头表),
        //   盲写会直接 SQL 报「列名无效」把列表打挂 ⇒ 先查 sys.columns。
        String orderBy = "t.id " + (ledger ? "ASC" : "DESC");
        if (!ledger && def.dateCol() != null && !def.dateCol().isBlank()) {
            Integer has = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, "dbo." + def.lineTable(), def.dateCol());
            if (has != null && has > 0) orderBy = "t.[" + def.dateCol() + "] DESC, t.id DESC";
        }

        String sql = "SELECT t.id AS __id, " + cols + " FROM " + def.lineTable() + " t " + where
                + " ORDER BY " + orderBy + " OFFSET ? ROWS FETCH NEXT ? ROWS ONLY" + hint;
        args.add((pageNo - 1) * pageSize);
        args.add(pageSize);
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args.toArray());
        List<Map<String, Object>> list = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = rowToLabels(def, r, true);
            if (ledger) { // 明细行不重复显示期初列(期初只在首行汇总呈现,T+ 同款)
                m.put("期初数量", null); m.put("期初平均单价", null); m.put("期初金额", null);
            }
            list.add(m);
        }

        // 台账三段式合成行(见上方 ledgerSynthetic 判定):期初=查询段起点前的累计,期末=期初+段内净额。
        // 依赖弹窗必填的 仓库/存货/日期段。
        if (ledgerSynthetic) {
            // 仓库/存货的匹配值:与明细同一口径(有编码用编码,没编码才用名称;名称位放的是编码也认)。
            // 2026-10-20 前这里写死 `RTRIM(仓库编码)=condition['仓库']`,而弹窗里放名称 ⇒
            // 期初/期末也按"名称=编码"算成 0(于是用户看到「只有两行且数都是 0」)。
            String whV = ledgerKey(condition, "仓库");
            String itemV = ledgerKey(condition, "存货");
            boolean byCodeWh = ledgerKeyIsCode(def, condition, "仓库");
            boolean byCodeItem = ledgerKeyIsCode(def, condition, "存货");
            String whCond = byCodeWh ? "RTRIM(仓库编码)=?" : "RTRIM(仓库)=?";
            String itemCond = byCodeItem ? "RTRIM(存货编码)=?" : "RTRIM(存货)=?";
            String ds = strOf(condition.get("开始日期"));
            String de = strOf(condition.get("结束日期"));
            // 期初 = 段起点前累计(视图中限 单据日期<=de 的行,取 <ds 部分;用视图暴露的收入/发出列)
            Map<String, Object> opening = jdbc.queryForMap(
                    "SELECT ISNULL(SUM(CASE WHEN 单据日期 < ? THEN 收入数量 - 发出数量 ELSE 0 END),0) AS q,"
                            + " ISNULL(SUM(CASE WHEN 单据日期 < ? THEN 收入金额 - 发出金额 ELSE 0 END),0) AS a"
                            + " FROM v_stock_ledger WHERE " + whCond + " AND " + itemCond + " AND 单据日期 <= ?" + hint,
                    ds, ds, whV, itemV, de);
            double oq = numD(opening.get("q")), oa = numD(opening.get("a"));
            Map<String, Object> netm = jdbc.queryForMap(
                    "SELECT ISNULL(SUM(收入数量 - 发出数量),0) AS q, ISNULL(SUM(收入金额 - 发出金额),0) AS a"
                            + " FROM v_stock_ledger WHERE " + whCond + " AND " + itemCond
                            + " AND 单据日期 >= ? AND 单据日期 <= ?" + hint,
                    whV, itemV, ds, de);
            double cq = oq + numD(netm.get("q")), ca = oa + numD(netm.get("a"));
            int lastPage = (int) Math.ceil(totalOut / (double) pageSize);
            if (pageNo == 1) list.add(0, ledgerRow("期初结存", oq, oa, null, null));
            if (pageNo == lastPage) list.add(ledgerRow("期末结存", null, null, cq, ca));
        }

        Map<String, Object> out = new HashMap<>();
        out.put("totalSize", totalOut);
        out.put("list", list);
        // 整段合计(见上方 reportQuantitySums):没有数量列的面板为 null ⇒ 前端落回本页合计老口径
        out.put("sums", reportSums);
        return out;
    }

    /**
     * 报表「数量列」的整段合计(2026-11-18,报工记录「报工数量下面要有一个合计数量」)。
     *
     * <p>口径与触发面:
     * <ul>
     *   <li>只合计 {@code yj_field.data_type='数值'} 的列 —— 全库仅 6 个数值字段,落在报表里的
     *       就是报工记录「报工数量」与完工明细「完成数量」;小数/整数列不在此列(维持本页合计);</li>
     *   <li>WHERE 与列表**同一条**(日期段/关键字/高级筛选/状态闸门都一样)⇒ 分页、翻页、导出
     *       看到的合计是同一个数,不是"每页各算各的";</li>
     *   <li>{@code TRY_CAST(... AS decimal(38,6))}:脏值变 NULL(不把整张列表打成 500),
     *       decimal 收口顺带抹掉 float 累加的二进制尾差;</li>
     *   <li>任何异常(列不存在/类型不对)只记 WARN 并返回 null —— 合计是附加信息,
     *       **绝不能因为它让报表打不开**(与 {@code appendAdvFilters} 的防呆口径一致)。</li>
     * </ul>
     *
     * @return 列 label → 合计值;面板没有可解析的数值列 ⇒ {@code null}(前端落回本页合计)
     */
    private Map<String, Object> reportQuantitySums(PanelRegistry.PanelDef def, StringBuilder where,
                                                   List<Object> args, Map<String, String> l2c) {
        List<String> labels = new ArrayList<>();
        List<String> cols = new ArrayList<>();
        for (PanelRegistry.FieldDef f : def.fields()) {
            if (!"数值".equals(f.dataType())) continue;
            // label ≠ 物理列名(2026-11-18 的日期段 bug 同源):必须走 l2c 映射,解析不到就不算
            String col = l2c.get(f.label());
            if (col == null || col.isBlank()) continue;
            labels.add(f.label());
            cols.add(col);
        }
        if (labels.isEmpty()) return null;
        StringBuilder sql = new StringBuilder("SELECT ");
        for (int i = 0; i < cols.size(); i++) {
            if (i > 0) sql.append(", ");
            sql.append("SUM(TRY_CAST(t.[").append(cols.get(i)).append("] AS decimal(38,6))) AS v").append(i);
        }
        sql.append(" FROM ").append(def.lineTable()).append(" t ").append(where);
        try {
            Map<String, Object> row = jdbc.queryForMap(sql.toString(), args.toArray());
            Map<String, Object> sums = new LinkedHashMap<>();
            for (int i = 0; i < labels.size(); i++) sums.put(labels.get(i), row.get("v" + i));
            return sums;
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(QueryService.class)
                    .warn("[reportSums] 面板 {} 数量合计计算失败(本次返回 null,页脚落回本页合计):{}",
                            def.code(), e.getMessage());
            return null;
        }
    }

    /** 台账合成行用的匹配值(编码优先;没编码才用名称位) */
    private String ledgerKey(Map<String, Object> condition, String dim) {
        String code = strOf(condition.get("仓库".equals(dim) ? "_whCode" : "_itemCode"));
        if (!code.isEmpty()) return code;
        return strOf(condition.get(dim));
    }

    /** 台账合成行的匹配值是不是编码(决定 WHERE 里比编码列还是名称列) */
    private boolean ledgerKeyIsCode(PanelRegistry.PanelDef def, Map<String, Object> condition, String dim) {
        String code = strOf(condition.get("仓库".equals(dim) ? "_whCode" : "_itemCode"));
        if (!code.isEmpty()) return true;
        String name = strOf(condition.get(dim));
        if (name.isEmpty()) return true;
        String col = def.labelToCol().get(dim);
        String codeCol = "仓库".equals(dim) ? "仓库编码" : "存货编码";
        return col == null || looksLikeCodeOf(col, name, "v_stock_ledger", codeCol).test();
    }

    /**
     * 取数是否要带 OPTION (RECOMPILE) —— 库存报表 4 张「报表式平表」专属(2026-09-22)。
     *
     * <p>为什么必须加:这 4 张表的取数参与表全是**无索引堆表**(已由
     * tools/migrate-stock-report-perf.sql 补索引与统计信息),兼容级别 100 下基数估算
     * 极易退化;坏计划一旦进计划缓存就**永不重优化**。实测同一条 SQL、同一份数据:
     * 缓存计划 65,021 ms vs OPTION (RECOMPILE) 42 ms,差 600 倍 —— 前端 axios 15 s 超时
     * 就是这么来的。视图**不能带 hint**,故只能在取数 SQL 上补。
     *
     * <p>代价可忽略:这几张报表最大 247 行,单次编译约 ms 级;调用方对 4 张表之外的
     * 面板不产生任何影响(单据/档案模式走 queryDocs/queryArchive,与此无关)。
     */
    private static boolean recompileOnRead(String lineTable) {
        switch (lineTable == null ? "" : lineTable) {
            case "v_stock_balance":  // STOCK_BALANCE 库存状况表
            case "v_stock_ledger":   // STOCK_LEDGER  库存台账
            case "v_stock_summary":  // STOCK_SUMMARY 收发存汇总表
            case "kucun":            // STOCK_STATUS  库存状况
                return true;
            default:
                return false;
        }
    }

    /**
     * 平表(报表)每页条数上限(2026-10-15)。
     *
     * <p>库存报表三张(库存状况表/库存台账/收发存汇总表)的取数是「整表重算型」视图:
     * {@code v_stock_balance} 等视图的 {@code id} 是 {@code ROW_NUMBER() OVER(...)},
     * 计数与分页两条 SQL 都要把整份视图物化一遍 ⇒ **单页要多少行,直接决定这次请求的
     * 计算量与响应体大小**。面板在 {@code yj_panel.page_size} 里已经声明期望值(50),
     * 这里把它变成服务端硬上限:任何客户端(旧版前端、桌面小部件、手工调接口)要更多都夹回来,
     * 保证「一页 50 条」这条口径不依赖调用方自觉。
     *
     * <p>范围刻意收窄到这三张报表面板:它们唯一的调用方(列表页)本来就用
     * {@code yj_panel.page_size}=50,夹取不改变任何现有行为;其它平表(明细表/统计表/
     * STOCK_STATUS 桌面小部件等)一律不受影响(给一个 1000 行的纯防呆上限)。
     */
    private static int flatPageCap(PanelRegistry.PanelDef def) {
        String code = def.code() == null ? "" : def.code();
        switch (code) {
            case "STOCK_BALANCE":
            case "STOCK_LEDGER":
            case "STOCK_SUMMARY":
                Integer configured = def.pageSize();
                return configured != null && configured > 0 ? configured : 50;
            default:
                return 1000;
        }
    }

    /** 台账合成行:期初行只填期初组,期末行只填期末组;单价=金额/数量(数量0→0) */    private Map<String, Object> ledgerRow(String type, Double oq, Double oa, Double cq, Double ca) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("单据类型", type);
        if (oq != null) {
            m.put("期初数量", oq);
            m.put("期初平均单价", oq != 0 && oa != null ? oa / oq : 0);
            m.put("期初金额", oa);
        }
        if (cq != null) {
            m.put("期末数量", cq);
            m.put("期末平均单价", cq != 0 && ca != null ? ca / cq : 0);
            m.put("期末金额", ca);
        }
        return m;
    }

    private double numD(Object v) { return v == null ? 0 : ((Number) v).doubleValue(); }
    private String strOf(Object v) { return v == null ? "" : String.valueOf(v).trim(); }

    // ============ 档案模式(单单据) ============
    // 档案保存语义 = 全量明细 upsert(缺席行=已删除),因此查询必须返回全量行,
    // 否则截断会造成"未加载的行被误删"。上限内全量返回;超出上限时 ButtonService.saveArchive
    // 的同值护栏会拒绝保存(2026-09-16:商品 bs_inv 已 3850 行,旧上限 2000 已被击穿)。

    /** 档案全量加载/保存护栏共用上限(行) */
    public static final int ARCH_LOAD_CAP = 50_000;

    private Map<String, Object> queryArchive(PanelRegistry.PanelDef def, String keyword,
                                             Map<String, Object> condition, Map<String, String> l2c,
                                             int pageNo, int pageSize, boolean countOnly) {
        // 派生列「面板名称」(2026-10-18,仅数据建模·字段管理):yj_field 里没有这一列,
        // 名称是 panel_code 的关联显示名 ⇒ 按 codeCol 关联 yj_panel 带出(判定见 PanelConfigService.derivedPanelName)
        String panelNameField = derivedPanelNameLabel(def);
        String cols = selectCols(def, def.fields(), panelNameField);
        String from = def.lineTable() + " t";
        if (panelNameField != null) {
            from += " LEFT JOIN yj_panel pn ON pn.panel_code = t.[" + def.codeCol() + "]";
        }
        StringBuilder where = new StringBuilder("WHERE ").append(cancelFilter(def.lineTable()));
        List<Object> args = new ArrayList<>();
        appendDirectFilters(def, def.lineTable(), where, args, keyword, condition, l2c, "t");

        Integer total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM " + from + " " + where, Integer.class, args.toArray());

        // 只要「共 N 条」:档案模式本就全量返回(见方法上方注释),对参照取数(如商品档案 INV
        // 3,874 行 × 75 列 = 4.1 MB)白拉一遍是最贵的一处,countOnly 时到此为止。
        if (countOnly) {
            Map<String, Object> counted = new HashMap<>();
            counted.put("totalSize", total == null ? 0 : total);
            counted.put("list", List.of());
            return counted;
        }

        // 列表默认排序(2026-11-20,yj_panel.config 的 listOrder):档案面板可声明「按某列升/降序」——
        //   现役唯一消费者 SAMPLE_REG(内部检测目录:按「序号」升序,与 Excel 目录同序);
        //   未声明 ⇒ 沿原来的 id DESC(新录入的在最上面),其它档案面板行为一字不变。
        // ⚠ 列名来自配置,必须两段校验:① 先按「字段标签→物理列」映射(l2c);② 再确认该列真在
        //   line_table 上(与上面 dateCol 同一判据)——否则拼出的 SQL 直接「列名无效」把列表打挂。
        //   同序值再按 id ASC 兜底,保证行序稳定(翻页/参照取数不会飘)。
        String orderBy = "t.id DESC";
        String[] listOrder = def.listOrder();
        if (listOrder != null) {
            String orderCol = l2c.getOrDefault(listOrder[0], listOrder[0]);
            Integer hasOrderCol = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, "dbo." + def.lineTable(), orderCol);
            if (hasOrderCol != null && hasOrderCol > 0) {
                orderBy = "t.[" + orderCol + "] " + listOrder[1] + ", t.id ASC";
            } else {
                org.slf4j.LoggerFactory.getLogger(QueryService.class)
                        .warn("[listOrder] 面板 {} 声明的排序列「{}」不在表 {} 上,回落 id DESC",
                                def.code(), orderCol, def.lineTable());
            }
        }

        // 全量返回(上限 ARCH_LOAD_CAP):保存语义为"缺席行=已删除",必须保证明细完整
        String sql = "SELECT t.id AS __id, " + cols
                + (panelNameField != null ? ", pn.panel_name AS [" + panelNameField + "]" : "")
                + " FROM " + from + " " + where
                + " ORDER BY " + orderBy + " OFFSET 0 ROWS FETCH NEXT " + ARCH_LOAD_CAP + " ROWS ONLY";
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args.toArray());

        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> r : rows) items.add(rowToLabels(def, r, true));

        // 单单据契约:一张虚拟单承载整份档案,记录在 detail.<tabKey>(light-mes §八)
        Map<String, Object> doc = new LinkedHashMap<>();
        // 档案虚拟单据的"编号"=面板名:按请求 locale 下发译名(显示层,数据层仍中文面板名)
        String localeKey = TranslationService.localeKey(org.springframework.context.i18n.LocaleContextHolder.getLocale());
        String docName = "zh".equals(localeKey) ? def.name()
                : translations.scope(localeKey, "panel").getOrDefault(def.name(), def.name());
        doc.put("编号", docName);
        doc.put("状态", "启用");
        doc.put("单据状态", "启用");
        doc.put("detail", Map.of(def.tabKey(), items));

        Map<String, Object> out = new HashMap<>();
        out.put("totalSize", total == null ? 0 : total);
        out.put("list", List.of(doc));
        return out;
    }

    // ============ 单据模式 ============

    private Map<String, Object> queryDocs(PanelRegistry.PanelDef def, String keyword,
                                          Map<String, Object> condition, Map<String, String> l2c,
                                          int pageNo, int pageSize, List<Map<String, Object>> advFilters,
                                          boolean countOnly, String sortMode) {
        boolean split = def.hasHeadTable();
        String docTable = split ? def.headTable() : def.lineTable();
        String g = def.groupCol();
        List<PanelRegistry.FieldDef> docCols = split ? def.fieldsAt("header") : def.fields();

        StringBuilder where = new StringBuilder("WHERE ").append(cancelFilter(def.lineTable()));
        List<Object> args = new ArrayList<>();
        // 高级筛选(2026-09-24 用户要求,对齐旧系统 列表查询):单据面板同样服务端逐条 AND 过滤——
        // 全表过滤(分页 totalSize 与导出一致),不再只做前端当前页过滤。
        // 头行单据只认头表字段:行级字段(物料编码/产品名称…)在头表不存在的会被剔除,避免无效列报错。
        appendAdvFiltersForDocs(def, advFilters, where, args, l2c, split);
        Map<?, ?> preview = null;
        if (def.code().startsWith("RD_") && condition != null) {
            if (condition.get("_rdPreview") instanceof Map<?, ?> request) preview = request;
            String exactNo = strOf(condition.get("_exactDocNo"));
            if (!exactNo.isBlank()) {
                where.append(" AND t.[").append(g).append("] = ?");
                args.add(exactNo);
            }
        }
        // 文件面板「查询单据」自定义条件:_docNo=编号模糊(单据编号/文档编号),_archFrom/_archTo=首次归档时间区间(含端点)
        Object qDocNo = condition == null ? null : condition.get("_docNo");
        Object qFrom = condition == null ? null : condition.get("_archFrom");
        Object qTo = condition == null ? null : condition.get("_archTo");
        Map<String, Object> fieldCond = condition;
        if (qDocNo != null || qFrom != null || qTo != null) {
            fieldCond = new HashMap<>(condition);
            fieldCond.remove("_docNo");
            fieldCond.remove("_archFrom");
            fieldCond.remove("_archTo");
        }
        appendDocFilters(def, where, args, keyword, fieldCond, l2c, split, docCols, docTable, g);
        // 两个来料检验入口共用单据，按供方分栏后再分页。无范围的内部查询可按单号追溯。
        if (("QC_INSP".equals(def.code()) || "QC_RECV".equals(def.code()))
                && condition != null && condition.containsKey("_inspectionScope")) {
            boolean self = "self".equals(condition.get("_inspectionScope"));
            where.append(" AND UPPER(LTRIM(RTRIM(ISNULL(t.[供应商代码],N'')))) ").append(self ? "= ?" : "<> ?");
            args.add(SelfPurchase.CODE);
        }
        if ("RD_PROD_INFO".equals(def.code()) && condition != null && condition.containsKey("_devFilePanel")) {
            DevProductFilter.append(where, args, def.byLabel("产品编号").col(),
                    String.valueOf(condition.get("_devFilePanel")), currentLogin(), isAdminLogin());
        }
        // 左栏「全部/已完成/未完成」页签(2026-11-10,只对出货检验单 QC_PROC_INSP 生效,见
        // appendStatusTabFilter)。**必须跟在其它条件之后、COUNT 之前**:列表是后端分页,
        // totalSize 与分页 SQL 都要带上同一段 WHERE,否则「共 N 条」和页签内的实际行数对不上。
        // 传原始 condition(fieldCond 只是剔掉了 _docNo/_archFrom/_archTo 的副本);
        // _statusTab 以下划线开头,appendDocFilters 里因 l2c 查不到列名自然跳过,不会被当成字段名。
        if ("QC_SELF_INSP_REC".equals(def.code())) {
            // 旧制程单保留原单号供追溯，不进入采购待办与全部。过滤必须在计数和翻页之前。
            boolean history = condition != null && "legacy".equals(condition.get(STATUS_TAB_KEY));
            where.append(history ? " AND ISNULL(t.[来源单号],N'') NOT LIKE N'IJ-%'"
                                 : " AND t.[来源单号] LIKE N'IJ-%'");
        }
        appendStatusTabFilter(def, condition, where, args, g);
        // 左栏「日期范围」(2026-12-07,供应商采购打印):与页签同一位置、同一套闸门 ——
        // 必须在 COUNT 之前,否则「共 N 条」与页内的行数对不上。
        appendDateRangeFilter(def, condition, where, args, docTable);
        String noKw = qDocNo == null ? "" : String.valueOf(qDocNo).trim();
        if (!noKw.isEmpty()) {
            where.append(" AND (t.[").append(g).append("] LIKE ?");
            args.add("%" + noKw + "%");
            boolean hasDocNoCol = split && docCols.stream().anyMatch(f -> "文档编号".equals(f.label()));
            if (hasDocNoCol) {
                where.append(" OR t.[文档编号] LIKE ?");
                args.add("%" + noKw + "%");
            }
            where.append(")");
        }
        String archFrom = qFrom == null ? "" : String.valueOf(qFrom).trim();
        String archTo = qTo == null ? "" : String.valueOf(qTo).trim();
        // 单据状态记账面板(2026-10-25):副本面板(如供应商采购打印)的状态行记在源面板名下,
        // 不折算就会查不到自己的作废/删除/归档痕迹 —— 已删除的单据还会照旧出现。详见 PanelAliases。
        String statusPanel = com.yinjia.mes.panel.PanelAliases.statusSource(def.code());
        PanelListScope.filterArchived(condition, statusPanel, g, where, args);
        if (!archFrom.isEmpty() || !archTo.isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ? AND s.doc_no = t.[")
                    .append(g).append("] AND s.archived_at IS NOT NULL");
            args.add(statusPanel);
            if (!archFrom.isEmpty()) {
                where.append(" AND s.archived_at >= ?");
                args.add(archFrom);
            }
            if (!archTo.isEmpty()) {
                where.append(" AND s.archived_at < DATEADD(day, 1, ?)");
                args.add(archTo);
            }
            where.append(")");
        }

        // CAST 统一为 nvarchar:date 类型的组列(如 bd_manu_order.合同号)与 doc_no 比较时不会隐式转换失败
        where.append(" AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ? AND s.doc_no = CAST(t.[")
                .append(g).append("] AS nvarchar(100)) AND s.canceled = 'Y')");
        args.add(statusPanel);

        // 单据可见范围（2026-11-06 用户口径）：样品申请单只看自己填写的；管理员不受限。
        // 与供应商门户同口径：范围由服务端强制追加，前端条件改不动它。
        if (OWN_DOCS_PANELS.contains(def.code())) {
            String me = currentLogin();
            if (me == null) {
                where.append(" AND 1 = 0");
            } else if (!isAdminLogin() && !canViewAllOf(def.code())) {
                // view_all(2026-11-11)先于归属判定:勾了的角色看全部(刘磊口径),没勾仍只看自己
                where.append(" AND ISNULL(RTRIM(t.[asp_user1]),'') = ?");
                args.add(me);
            }
        }

        String wanted = condition == null ? "" : strOf(condition.get("_generationStatus"));
        boolean filterGeneration = GenerationStatusService.supports(def.code()) && GenerationStatusService.STATES.contains(wanted);
        if (filterGeneration) where.append(" AND t.[").append(g).append("] IS NOT NULL");
        Integer total = filterGeneration || preview != null ? null : jdbc.queryForObject(
                "SELECT COUNT(DISTINCT t.[" + g + "]) FROM " + docTable + " t " + where,
                Integer.class, args.toArray());

        // 只要「共 N 条」(参照取数只要行数):不再跑分页单号查询与头/行两次取数
        if (countOnly && !filterGeneration && preview == null) {
            Map<String, Object> counted = new HashMap<>();
            counted.put("totalSize", total == null ? 0 : total);
            counted.put("list", List.of());
            return counted;
        }

        // 默认排序:创建时间(asp_time1)倒序 = 最新单据在第一页 / 左栏「单据选择」顶部(2026-09-20 起全面板统一)。
        // 旧写法按组列(单据编号)字符串降序,只在单号零填充时才等价于"最新在上":一旦混入外部系统单号
        // (金蝶星辰同步的 SO_ORDER/PU_ORDER,如 ZXL25041701 与 ZXL-20260914-02)或历史前缀单
        // (如 TCGRK-* 与 PI-* 混排,'T' > 'P')就会把老单顶到第一页、新单挤到第二页。
        // GROUP BY 后 ORDER BY 只能引用分组列或聚合:
        //   MAX(asp_time1) DESC → 取组内最新时间(=该单创建时间);asp_time1 全空的单据排最后;
        //   单据编号 DESC 兜底 → 同一秒并列时排序稳定,保证 OFFSET/FETCH 分页不重不漏。
        // 默认排序(2026-10-14 用户口径「应该最新的单据日期在最上面」):
        //   **单据日期 DESC** → 次 asp_time1 DESC(同日按录入时间)→ 组列 DESC 兜底(分页稳定)。
        //   旧写法只按 MAX(asp_time1) DESC(=同步/创建时间),金蝶同步进来的单据按**拉取顺序**排,
        //   于是最老的单据反而排在第一页(实测:SO_ORDER 首行 2026-09-01)。
        //   ⚠ 日期列必须先确认在该表上存在,否则盲写会把列表打挂(报「列名无效」)。
        String dateCol = def.dateCol();
        boolean hasDate = false;
        if (dateCol != null && !dateCol.isBlank()) {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, "dbo." + docTable, dateCol);
            hasDate = n != null && n > 0;
        }
        String orderBy = (hasDate ? "MAX(t.[" + dateCol + "]) DESC, " : "")
                + "MAX(t.asp_time1) DESC, t.[" + g + "] DESC";

        // ── 「未处理优先」排序(2026-12-03 用户口径)────────────────────────────────
        // 用户口径原话:「不是已审核或未转erp这两个标志都算,二级审核这些不管。」
        //   ⇒ **未处理 = 不是「已审核」 或 不是「已转ERP」**;两者同时成立(已审核 且 已转ERP)才算
        //     处理完、沉到下面;审批中/待二级审批/修改中这些中间态**不单独分类**,只要还没审核就按未处理。
        //   ⇒ 排序 = 未处理组在前、已处理组在后,组内仍走上面的老口径(单据日期 DESC …)。
        //
        // 判据来源(两个都是库里的真标志,不看派生文本):
        //   · 已审核 = yj_doc_status.shr 有值(与 {@link #docStatus} 同口径:shr != null ⇒ 已审核);
        //   · 已转ERP = 单据头表上的 是否已转ERP = N'是'(转ERP 成功回写、弃审清回否)。
        //
        // 两个约束(踩坑预防):
        //   ① yj_doc_status 不在单据表里 ⇒ 必须 LEFT JOIN(别写成子查询:GROUP BY 后 ORDER BY 只能
        //      引用分组列/聚合,子查询引用不到);JOIN 参数**插在 args 第 0 位**(它在 WHERE 之前)。
        //      别名用 ds,不能叫 s —— WHERE 里那个 NOT EXISTS 子查询自己声明了 s,重名会互相遮蔽。
        //   ② 只有**单据头表真的有 是否已转ERP 列**的面板才认这个排序(即参与转ERP链的单据:
        //      采购入库/销售出库/产成品入库/材料出库/其他出入库/暂收退料/采购订单/退料/调拨/盘点)。
        //      不合格品处理单、各类检验单没有这一列 ⇒ 不下发这个下拉,后端收到也不认(零行为变化)。
        //   ③ 例外(2026-12-07 用户口径「送料暂收单没有时间和未处理的选项」):送料暂收单 QC_RECV 是仓储
        //      收货单,前端与采购入库单同款,但**暂收不转ERP** ⇒ 表上没有 是否已转ERP 列,被判据②挡掉。
        //      这类面板登记在 {@link PanelPendingSort}:没有 ERP 这一维 ⇒ **未处理 = 未审核**,
        //      ORDER BY 里那个 CASE 也相应少一段(不许去引用不存在的列,否则整句 SQL 报「列名无效」)。
        boolean erpFlagCol = tableHasColumn(docTable, "是否已转ERP");
        boolean pendingFirst = SORT_PENDING.equalsIgnoreCase(sortMode == null ? "" : sortMode.trim())
                && (erpFlagCol || PanelPendingSort.extra(def.code()));
        String docJoin = "";
        if (pendingFirst) {
            String statusPanelCode = com.yinjia.mes.panel.PanelAliases.statusSource(def.code());
            docJoin = " LEFT JOIN yj_doc_status ds ON ds.panel_code = ? "
                    + "AND ds.doc_no = CAST(t.[" + g + "] AS nvarchar(100)) ";
            args.add(0, statusPanelCode);
            // 1 = 未处理(排前),0 = 已处理;MAX 只把组里那一个值取出来(GROUP BY 后必须聚合)。
            // erpFlagCol 为假的面板(PanelPendingSort 登记项)只有"未审核"一档:已审核即算处理完。
            String pendingCase = erpFlagCol
                    ? "MAX(CASE WHEN ISNULL(RTRIM(ds.shr), '') = N'' THEN 1"
                      + " WHEN ISNULL(t.[是否已转ERP], N'否') = N'是' THEN 0 ELSE 1 END) DESC, "
                    : "MAX(CASE WHEN ISNULL(RTRIM(ds.shr), '') = N'' THEN 1 ELSE 0 END) DESC, ";
            orderBy = pendingCase + orderBy;
            org.slf4j.LoggerFactory.getLogger(QueryService.class)
                    .debug("[sort] 面板 {} 未处理优先({} 在前)", def.code(),
                            erpFlagCol ? "未审核 或 未转ERP" : "未审核");
        }

        if (preview != null) {
            String login = currentLogin();
            var result = RdPreviewPage.query(jdbc, def, preview, login, realNameOf(login),
                    docTable, docJoin, where, args, orderBy, pageNo, pageSize, countOnly);
            if (result.numbers().isEmpty()) return result.response(List.of());
            var rows = loadDocs(def, result.numbers());
            if (ProductBomApprovalService.PANEL.equals(def.code()))
                ProductBomApprovalService.fillPreviewStates(jdbc, rows);
            return result.response(rows);
        }
        String pageSql = "SELECT t.[" + g + "] AS __no FROM " + docTable + " t " + docJoin + where
                + " GROUP BY t.[" + g + "]"
                + " ORDER BY " + orderBy;
        if (filterGeneration) {
            // 所有权限、作废、日期、搜索和排序条件均已生效。仅取候选单号，按生单状态筛完再分页。
            List<String> candidates = jdbc.query(pageSql, (rs, i) -> rs.getString(1), args.toArray());
            var page = GenerationStatusPage.select(candidates, wanted, pageNo, countOnly ? 0 : pageSize,
                    batch -> generation.statuses(def.code(), batch));
            return Map.of("totalSize", page.total(), "list", page.statuses().isEmpty()
                    ? List.of() : loadDocs(def, page.numbers(), page.statuses()));
        }
        pageSql += " OFFSET ? ROWS FETCH NEXT ? ROWS ONLY";
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add((pageNo - 1) * pageSize);
        pageArgs.add(pageSize);
        List<String> docNos = jdbc.query(pageSql, (rs, i) -> rs.getString(1), pageArgs.toArray());

        Map<String, Object> out = new HashMap<>();
        out.put("totalSize", total == null ? 0 : total);
        out.put("list", docNos.isEmpty() ? List.of() : loadDocs(def, docNos));
        return out;
    }

    /** 取一批单号的完整单据(头+明细),保持入参顺序 */
    public List<Map<String, Object>> loadDocs(PanelRegistry.PanelDef def, List<String> docNos) {
        if (docNos.isEmpty()) return List.of();
        return loadDocs(def, docNos, generation.statuses(def.code(), docNos));
    }

    private List<Map<String, Object>> loadDocs(PanelRegistry.PanelDef def, List<String> docNos,
                                                Map<String, String> generationStatuses) {
        boolean split = def.hasHeadTable();
        String g = def.groupCol();
        String in = String.join(",", docNos.stream().map(n -> "?").toList());

        var editVersions = DocEditService.revisions(jdbc, def.code(), docNos, in);
        // 明细行(行表):单表式选全部字段列,头行式选明细列
        List<PanelRegistry.FieldDef> lineCols = split ? def.fieldsAt("detail") : def.fields();
        String lineSql = "SELECT t.id AS __id, t.[" + g + "] AS __no, " + selectCols(def, lineCols, null)
                + " FROM " + def.lineTable() + " t WHERE t.[" + g + "] IN (" + in + ")"
                + " AND " + cancelFilter(def.lineTable()) + " ORDER BY t.[" + g + "], "
                + SpecDetailOrder.orderBy(def.code(), "t.");
        List<Map<String, Object>> lineRows = jdbc.queryForList(lineSql, docNos.toArray());

        Map<String, List<Map<String, Object>>> byDoc = new LinkedHashMap<>();
        for (String no : docNos) byDoc.put(no, new ArrayList<>());
        for (Map<String, Object> r : lineRows) {
            byDoc.computeIfAbsent(String.valueOf(r.get("__no")), k -> new ArrayList<>())
                    .add(rowToLabels(def, r, true));
        }
        if (QcCatalogService.CATALOG_PANEL.equals(def.code()) || QcCatalogService.SELF_CATALOG_PANEL.equals(def.code())) {
            InspectionCatalogRows.fillApprovals(jdbc, def.code(), byDoc.values().stream().flatMap(List::stream).toList());
        }

        // 头表(头行式)
        Map<String, Map<String, Object>> headRows = new HashMap<>();
        if (split) {
            String headSql = "SELECT t.id AS __id, t.[" + g + "] AS __no, "
                    + selectCols(def, def.fieldsAt("header"), null)
                    + " FROM " + def.headTable() + " t WHERE t.[" + g + "] IN (" + in + ")";
            for (Map<String, Object> r : jdbc.queryForList(headSql, docNos.toArray())) {
                headRows.put(String.valueOf(r.get("__no")), r);
            }
            if ("RD_SPEC_DOC".equals(def.code())) SpecCover.fillLoadedHeads(jdbc, headRows);
        }

        Map<String, Map<String, Object>> status = loadStatus(def.code(), docNos);

        // 「检测周期」的左端(首次填写/保存时间):**一次批量查**全部单号(与 loadStatus 同款),
        // 不要放进下面的单号循环里逐单查 —— 那会变成一页 50 次查询的 N+1。
        boolean needFirstSave = DOC_CYCLE_PANELS.contains(def.code())
                || DOC_SUBMIT_TIME_PANELS.contains(def.code());
        Map<String, java.sql.Timestamp> firstSave = needFirstSave
                ? loadFirstSaveTimes(def, docNos)
                : Map.of();

        List<Map<String, Object>> docs = new ArrayList<>();
        Map<String, String> planReviewerNames = new HashMap<>();
        for (String no : byDoc.keySet()) {
            List<Map<String, Object>> items = byDoc.get(no);
            Map<String, Object> doc = new LinkedHashMap<>();
            Map<String, Object> headRow = headRows.get(no);
            if (headRow != null) {
                doc.putAll(rowToLabels(def, headRow, false));
            } else if (!items.isEmpty()) {
                Map<String, Object> first = items.get(0);
                for (PanelRegistry.FieldDef f : def.fieldsAt("header")) {
                    if (first.containsKey(f.label())) doc.putIfAbsent(f.label(), first.get(f.label()));
                }
            }
            doc.put("编号", no);
            Map<String, Object> st = status.get(no);
            String statusText = docStatus(def.code(), st);
            doc.put("单据状态", statusText);
            if ("RD_SPEC_DOC".equals(def.code()) && st != null && "Y".equals(st.get("pending"))) {
                // 对已在途的旧单同样生效，查询不回写历史数据。
                doc.put("审核日期", null);
                doc.put("批准日期", null);
            }
            if (generationStatuses.containsKey(no)) doc.put("生单状态", generationStatuses.get(no));
            if (DocEditService.applies(def.code()))
                doc.put("__editRevision", editVersions.getOrDefault(no, 0L));
            doc.put("saved", st != null ? st.get("saved") : null);
            // 「二级审核人」= yj_doc_status.l2_approver（一级审批通过时选定的人）。
            // 2026-11-06 外部开发样品申请单接入两级审批后，前端靠这一格判断「我是不是本单的确认人」
            // （PanelxList.l2ApproverNow）：没有它，非管理员的确认人在「待二级审批」节点看不到按钮。
            doc.put("二级审核人", st == null ? null : st.get("l2_approver"));
            // 「检测周期」派生只读字段(2026-11-11,出货检验单 QC_PROC_INSP /
            //   2026-11-12 起同款表观单 QC_ASM_INSP 的图2 表头第 1 行):
            //   首次填写表单时间(= 头表 asp_time1 的 MIN,即这套单第一次落库/保存的时刻)
            //   ~ 末次提交/审核时间(= yj_doc_status.pending_at 提交时间 / shsj 审核时间中**有值的较晚者**)。
            //   草稿只有首次保存时间 ⇒ 单端显示;两端都没有 ⇒ null(前端留空格子)。
            //   两端按**时间先后**排版(B 案,原因见 docCycleText:存量单是批量导入,asp_time1 晚于历史审核时间,
            //   照字面会排出倒置区间;新单 first<last,排版前后完全一致)。
            //   口径来源:用户 2026-11-11 图2 表头注「检测周期:首次填写表单时间-末次提交审核时间」;
            //   2026-11-13 用户修正「审批通过后才确定第二个日期」⇒ 右端只认审核时间 shsj,
            //   提交审批后不再固定(弃审后自动退回单端)。契约见
            //   docs/design/出货检验功能记录表-表样改造.md §二「(派生)检测周期 / 后端派生只读」。
            //   ⚠ 只读派生、**不落库**:yj_field 里不建这一行(不是字段,是后端合成的行键,与「发起人」同类)。
            if (DOC_CYCLE_PANELS.contains(def.code())) {
                doc.put("检测周期", docCycleText(firstSave.get(no), st));
            }
            doc.put("detail", Map.of("items", items));
            // 「发起人」= 提交审批的人(2026-10-29 用户口径「发起人应该是提交审批的人的账号名,
            // 以提交审批的为准,草稿的可以覆盖」)。
            //   权威源 = yj_doc_status.pending_by(提交审批时写入,提交人自己会变就跟着变);
            //   草稿还没提交过 ⇒ 没有 pending_by,退回表内「制单人/申请人」(新建草稿也有值),
            //   一旦提交审批就按 pending_by 覆盖 —— 正是用户说的「以提交审批的为准,草稿的可以覆盖」。
            //   行契约里另给「提交人」只是它的账号版;汇总表要显示**姓名**,故这里一并把名字解出来。
            String submitter = st == null ? "" : blankSafe(st.get("pending_by"));
            if (submitter.isEmpty()) submitter = blankSafe(doc.get("制单人"));
            if (submitter.isEmpty()) submitter = blankSafe(doc.get("申请人"));
            if (!submitter.isEmpty()) {
                doc.put("发起人", realNameOf(submitter));
                doc.put("发起人账号", submitter);
            }
            if ("审批中".equals(statusText) || "待二级审批".equals(statusText) || "待批准".equals(statusText)) {
                // 列表和详情使用相同的在途版本，避免审批人旧页面处理了撤回后重新提交的内容。
                doc.put("审批版本", PendingApproval.version(st));
            }
            if ("审批中".equals(statusText) || "待批准".equals(statusText)) {
                doc.put("审批状态", statusText);
                doc.put("提交人", st.get("pending_by"));
                doc.put("提交时间", auditTimeText(st.get("pending_at")));
            } else if (st != null && st.get("shr") != null) {
                // 质量单据一族(2026-10-04 起两级审批;2026-11-04 起含出厂检验报告 QC_OQC_REPORT)例外:
                // 它的「审核人/审核时间」是**表内真值** ——
                // 一级审批通过时写纸面「审核」格(一级审核人),「批准」另落 审批人。
                // 本虚拟字段覆盖会把两者都换成 yj_doc_status.shr(最终审批人 = 超级管理员**账号**),
                // 既抹掉一级审核人、又把账号名当人名显示(实测界面「审核」格变成 "admin")。
                // 故这些面板跳过覆盖;存量单(两级口径上线前审的)表内为空时才退回 shr 兜底。
                if (isTwoLevelSignPanel(def.code())) {
                    Object cellAuditor = doc.get("审核人");
                    if (cellAuditor == null || String.valueOf(cellAuditor).isBlank()) {
                        doc.put("审核人", st.get("shr"));
                        doc.put("审核时间", auditTimeText(st.get("shsj")));
                    }
                } else {
                    doc.put("审核人", st.get("shr"));
                    doc.put("审核时间", auditTimeText(st.get("shsj")));
                }
                doc.put("审批状态", "已通过");
            }
            // X烧结仅显示最终审核签名，草稿、审批中、弃审和作废均不沿用旧签名。
            if ("RD_X_SINTER".equals(def.code())) {
                String signer = st != null && ("已审核".equals(statusText) || "已归档".equals(statusText))
                        ? blankSafe(st.get("shr")) : "";
                doc.put("审核人", signer.isEmpty() ? "" : planReviewerNames.computeIfAbsent(signer, this::realNameOf));
            }
            // 计划表已审核时沿用上面的真实审批人，历史账号按页去重转姓名，查不到保留原值。
            if ("RD_INSP_PLAN".equals(def.code())) {
                String reviewer = blankSafe(doc.get("审核人"));
                if (!reviewer.isEmpty()) doc.put("审核人", planReviewerNames.computeIfAbsent(reviewer, this::realNameOf));
            }
            // 纸面右上「时间」= 提交审批时间戳(含时分;草稿回退首次填写时间) —— 见 DOC_SUBMIT_TIME_PANELS。
            // ⚠ 放在状态分支**之后**:上面「审批中」分支会写一次 auditTimeText(pending_at)(带秒),
            //   这里是本面板的唯一口径(精确到分),两处都写会让纸面格式随单据状态漂移。
            if (DOC_SUBMIT_TIME_PANELS.contains(def.code())) {
                doc.put("提交时间", submitTimeText(st, firstSave.get(no)));
            }
            if ("QC_INSP".equals(def.code())) doc.put("自制采购", SelfPurchase.isSelf(doc.get("供应商代码")));
            docs.add(doc);
        }
        if ("QC_SELF_INSP_REC".equals(def.code())) SelfPurchase.fillReportSources(jdbc, docs);
        return docs;
    }

    /**
     * 取一张「档案型」面板的虚拟单据（getFormDescriptor 用）。
     *
     * <p>背景（2026-11-17 生产实测）：`PROD_MOLD`（生产模具表，`mode='archive'`）点「新增/编辑」报
     * HTTP 500 —— SQL 里出现 `t.[null] AS __no`。根因是 archive 面板在 yj_panel 里
     * **`group_col = NULL`**（维护表本来就没有单据号、没有单据头，见
     * tools/migrate-prod-mold-panel-20261030.sql 的注释），而 `loadOneDoc → loadDocs` 无条件
     * 拼 `t.[group_col]`，NULL 就拼成了 `t.[null]`。</p>
     *
     * <p>archive 的**列表**走的是另一条路（{@link #queryArchive}：全量行平铺 + 一张虚拟单承载），
     * 所以列表一直正常、只有表单描述符挂。这里补上同样口径的单表单路径：
     * 虚拟单 = `{编号: 面板名, 状态: 启用, detail: {tabKey: [全部行]}}`，
     * 与 queryArchive 返回的形状**逐字一致**，前端不需要为表单另写一套渲染。</p>
     *
     * @param docNo 档案面板无真实单号，调用方传什么都会被忽略（整份档案只有一张虚拟单）
     */
    public Map<String, Object> loadOneArchiveDoc(PanelRegistry.PanelDef def, String docNo) {
        String cols = selectCols(def, def.fields(), derivedPanelNameLabel(def));
        String sql = "SELECT t.id AS __id, " + cols + " FROM " + def.lineTable() + " t"
                + " WHERE " + cancelFilter(def.lineTable())
                + " ORDER BY t.id DESC OFFSET 0 ROWS FETCH NEXT " + ARCH_LOAD_CAP + " ROWS ONLY";
        List<Map<String, Object>> rows = jdbc.queryForList(sql);
        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> r : rows) items.add(rowToLabels(def, r, true));

        String localeKey = TranslationService.localeKey(org.springframework.context.i18n.LocaleContextHolder.getLocale());
        String docName = "zh".equals(localeKey) ? def.name()
                : translations.scope(localeKey, "panel").getOrDefault(def.name(), def.name());

        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("编号", docName);
        doc.put("状态", "启用");
        doc.put("单据状态", "启用");
        doc.put("detail", Map.of(def.tabKey(), items));
        return doc;
    }

    /** 取一张单据(getFormDescriptor 用) */
    public Map<String, Object> loadOneDoc(PanelRegistry.PanelDef def, String docNo) {
        // 只看自己的单据（2026-11-06）：列表已按 asp_user1 过滤，这里再拦「知道单号直接取」的旁路。
        if (OWN_DOCS_PANELS.contains(def.code()) && docNo != null && !docNo.isBlank()
                && !isAdminLogin() && !canViewAllOf(def.code())) {
            String me = currentLogin();
            String owner = null;
            try {
                java.util.List<String> rows = jdbc.queryForList(
                        "SELECT ISNULL(RTRIM(asp_user1),'') FROM " + def.headTable()
                                + " WHERE " + def.groupCol() + " = ?", String.class, docNo);
                if (!rows.isEmpty()) owner = rows.get(0);
            } catch (RuntimeException ignore) {
                // 表/列缺失时不阻断（与 writeBackSignCell 同一容错口径），列表侧仍有一道过滤
            }
            if (me == null || owner == null || !AccountIdentity.same(owner, me)) {
                throw new org.springframework.security.access.AccessDeniedException("只能查看本人填写的申请单：" + docNo);
            }
        }
        // 独立表单直接送审，先取版本再读明细。两次读取之间发生变更时只会要求重新核对。
        String patrolVersion = MoldInspectionOrders.PATROL.equals(def.code()) ? PatrolDay.version(jdbc, docNo) : null;
        List<Map<String, Object>> docs = loadDocs(def, List.of(docNo));
        if (docs.isEmpty()) throw new IllegalArgumentException("表单数据不存在：" + docNo);
        if (patrolVersion != null) docs.get(0).put("巡线版本", patrolVersion);
        return docs.get(0);
    }

    private Map<String, Map<String, Object>> loadStatus(String panelCode, List<String> docNos) {
        String in = String.join(",", docNos.stream().map(n -> "?").toList());
        // 副本面板(供应商采购打印)的状态行记在源面板(采购订单)名下,见 PanelAliases:
        // 不折算 ⇒ 列表里每张单都查不到状态,「单据状态」恒为「草稿」、审核人/审核时间全空。
        final String statusPanelCode = com.yinjia.mes.panel.PanelAliases.statusSource(panelCode);
        List<Object> args = new ArrayList<>(List.of(statusPanelCode));
        args.addAll(docNos);
        Map<String, Map<String, Object>> out = new HashMap<>();
        jdbc.query("SELECT doc_no, shr, shsj, canceled, stopped, pending, pending_by, pending_at, archived, deleting, modify_state, modify_req_by, saved, approve_node, l2_approver, effective, erp_close_state FROM yj_doc_status"
                + " WHERE panel_code = ? AND doc_no IN (" + in + ")", rs -> {
            Map<String, Object> m = new HashMap<>();
            m.put("shr", rs.getString("shr"));
            m.put("shsj", rs.getTimestamp("shsj"));
            m.put("canceled", rs.getString("canceled"));
            m.put("stopped", rs.getString("stopped"));
            m.put("erp_close_state", rs.getString("erp_close_state"));
            m.put("pending", rs.getString("pending"));
            m.put("pending_by", rs.getString("pending_by"));
            m.put("modify_req_by", rs.getString("modify_req_by"));
            m.put("pending_at", rs.getTimestamp("pending_at"));
            m.put("archived", rs.getString("archived"));
            m.put("deleting", rs.getString("deleting"));
            m.put("modify_state", rs.getString("modify_state"));
                m.put("saved", rs.getString("saved"));
            m.put("approve_node", rs.getObject("approve_node"));
            m.put("l2_approver", rs.getString("l2_approver"));
            m.put("effective", rs.getString("effective"));
            out.put(rs.getString("doc_no"), m);
        }, args.toArray());
        // 产品变更申请单:会签中判据 = 还有 PENDING 签名(yj_form_approval,照 RD_PLAN 终止状态的补法)
        if ("RD_CHANGE".equals(panelCode)) {
            jdbc.query("SELECT DISTINCT form_no FROM yj_form_approval WHERE panel_code = 'RD_CHANGE' AND action = 'SIGNOFF'"
                    + " AND result = 'PENDING' AND form_no IN (" + in + ")", rs -> {
                Map<String, Object> m = out.get(rs.getString("form_no"));
                if (m != null) m.put("signoff_pending", "Y");
            }, docNos.toArray());
        }
        // 项目实施计划:补终止审批状态(yj_plan_term,一单一行;RTRIM 防 char(2) 尾空格)
        if ("RD_PLAN".equals(panelCode)) {
            jdbc.query("SELECT doc_no, RTRIM(state) AS term_state FROM yj_plan_term WHERE panel_code='RD_PLAN' AND doc_no IN (" + in + ")",
                    rs -> {
                        Map<String, Object> m = out.get(rs.getString("doc_no"));
                        if (m != null) m.put("term_state", rs.getString("term_state"));
                    }, docNos.toArray());
        }
        return out;
    }

    /**
     * 首次填写/保存时间 —— 「检测周期」的左端,**一次批量查**所有单号(按 group_col 取 {@code MIN(asp_time1)})。
     *
     * <p>为什么单独查:loadDocs 只 select yj_field 里登记过的列,{@code asp_time1} 是审计列、不一定在字段集合里;
     * 它放在 {@link #loadStatus} 同一个位置(**进入单号循环之前**)= 一页 50 单只多 1 条 SQL,
     * 与「发起人」取数同一条纪律(绝不逐单查 → N+1)。
     *
     * <p>头行式取头表(一单一行,MIN 与单值等价,写成 MIN 是为了与单表式面板同一句 SQL);
     * 没有头表的形态用行表兜底。
     *
     * <p>🔴 <b>表名必须取当前面板的元数据({@code def.headTable()}),绝不写死任何一张表</b>
     * (2026-11-12 本闸门纳入了第二个面板 QC_ASM_INSP 时再次确认):出货检验单 QC_PROC_INSP →
     * {@code qc_proc_insp_head}、出货检验表观 QC_ASM_INSP → {@code qc_asm_insp_head},两面板单号
     * 前缀/表都不同。若有人图省事写成 {@code FROM qc_proc_insp_head},表观单就查了**别人的表**:
     * 单号对不上 ⇒ 全部落在 catch 里只留空格子,而列表接口不报错 —— 界面表现为「检测周期永远空」,
     * 从 SQL 日志看不出是代码写死造成的。
     *
     * <p>取不到(表/列缺失、历史脏数据)只记日志、不阻断:派生字段缺失应当留空格子,
     * 不能把整张列表打挂 —— 与 {@link #realNameOf} 的容错口径一致。
     */
    private Map<String, java.sql.Timestamp> loadFirstSaveTimes(PanelRegistry.PanelDef def, List<String> docNos) {
        Map<String, java.sql.Timestamp> out = new HashMap<>();
        // 表名只认面板元数据(见方法注释 🔴):头行式取 head_table,单表式退回 line_table。
        // ⚠ 不要改成写死 qc_proc_insp_head / qc_asm_insp_head —— 这里同时服务两个出货检验面板。
        String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
        String g = def.groupCol();
        if (table == null || table.isBlank() || g == null || g.isBlank()) return out;
        String in = String.join(",", docNos.stream().map(n -> "?").toList());
        try {
            jdbc.query("SELECT t.[" + g + "] AS __no, MIN(t.asp_time1) AS __first FROM " + table
                    + " t WHERE t.[" + g + "] IN (" + in + ") GROUP BY t.[" + g + "]", rs -> {
                out.put(rs.getString("__no"), rs.getTimestamp("__first"));
            }, docNos.toArray());
        } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(QueryService.class)
                    .warn("[检测周期] 面板 {} 取首次保存时间失败(该列留空): {}", def.code(), e.getMessage());
        }
        return out;
    }

    /** 纸面「时间」格式:yyyy-MM-dd HH:mm */
    private static final java.time.format.DateTimeFormatter SUBMIT_TS =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /**
     * 纸面「时间」= 提交审批时间戳(含时分;2026-11-23 用户口径)。
     * 优先级见 {@link #DOC_SUBMIT_TIME_PANELS}:pending_at(提交) → shsj(审核) → 首次填写时间。
     */
    private String submitTimeText(Map<String, Object> st, java.sql.Timestamp firstSave) {
        java.sql.Timestamp ts = st == null ? null : (java.sql.Timestamp) st.get("pending_at");
        if (ts == null && st != null) ts = (java.sql.Timestamp) st.get("shsj");
        if (ts == null) ts = firstSave;
        if (ts == null) return "";
        return new java.sql.Timestamp(ts.getTime()).toLocalDateTime().format(SUBMIT_TS);
    }

    /**
     * 「检测周期」文本 = 首次填写表单时间 ~ 末次提交/审核时间(格式 {@code yyyy-MM-dd HH:mm})。
     *
     * <p><b>用户口径</b>(2026-11-11 图2《出货检验功能记录表》抬头第 1 行):
     * 「检测周期:首次填写表单时间-末次提交审核时间」;**2026-11-13 用户修正**:
     * 「需要在审批通过后才确定下来这个检测周期的第二个日期,当前提交审批后日期就被固定下来了,
     *   可能存在弃审的情况,所以要求审批通过后这个数据才保存下来」。取数:
     * <ul>
     *   <li>首次填写 = 首次保存(头表 {@code asp_time1} 的 MIN,见 {@link #loadFirstSaveTimes});</li>
     *   <li>右端 = **审核通过时间 {@code shsj}**(审批通过那一刻写值),**不再吃 {@code pending_at}
     *       (提交审批时间)** —— 提交后弃审会把 {@code shr/shsj} 清空(见 ButtonService.unaudit),
     *       于是右端自动消失、只显示首次填写;再提交/再审通过时重新落最新的审核时间。
     *       这样"周期"只表达**真正审过的区间**,不会因为提交过就被钉死;</li>
     *   <li>只有一端就**单端显示**(草稿/审批中只有首次保存时间),两端都空 ⇒ {@code null}(前端留空格子)。</li>
     * </ul>
     *
     * <p><b>为什么两端按时间先后排版,而不是硬把「首次」放左边</b>(2026-11-11 用户/Lead 拍板 B 案):
     * 存量单是 2026-10 批量导入的 —— {@code asp_time1} 是**导入时刻**(实测统一 2026-10-18 08:02:03),
     * 而 {@code shsj} 是纸面历史审核时刻(2026-10-14/15 08:30)。实测 445 张单里 417 张已审核单
     * **全部**满足 shsj &lt; MIN(asp_time1)(0 张正常、28 张无审核时间)—— 照字面拼就是倒置区间
     * 「2026-10-18 08:02 ~ 2026-10-14 08:30」,打在纸面上像个 bug。
     * ⇒ 两端取**较早者在前、较晚者在后**:新单本来 first &lt; last,输出**一个字都不变**;
     *   存量单只是把两个真实时间换成可读顺序,不发明时间、也不丢时间。
     *   (没有改成「只显示左端」:那样会把审核时间藏掉,反而少给了信息。)
     *
     * @param firstSave 头表 MIN(asp_time1)({@code java.sql.Timestamp}/LocalDateTime/Date 都能吃)
     * @param st        {@link #loadStatus} 那一行(yj_doc_status),可为 null
     */
    static String docCycleText(Object firstSave, Map<String, Object> st) {
        java.time.LocalDateTime first = wallClock(firstSave);
        // 右端**只认审批通过时间**(2026-11-13 用户口径):提交审批(pending_at)不锁定周期;
        // 弃审清空 shr/shsj ⇒ 这里自然回到单端显示(不留下"已经被固定"的假周期)。
        java.time.LocalDateTime last = st == null ? null : wallClock(st.get("shsj"));
        if (last == null && st != null) last = null;   // 明确:不使用 pending_at
        if (first == null && last == null) return null;
        if (last == null) return first.format(CYCLE_FMT);
        if (first == null) return last.format(CYCLE_FMT);
        // 见方法注释 B 案:存量单(批量导入的 asp_time1)会晚于历史审核时刻 ⇒ 按先后排版,避免倒置区间
        java.time.LocalDateTime start = first.isBefore(last) ? first : last;
        java.time.LocalDateTime end = first.isBefore(last) ? last : first;
        return start.format(CYCLE_FMT) + " ~ " + end.format(CYCLE_FMT);
    }

    /** 两个时间点取较晚者(任一为空就返回另一个);「检测周期」右端用 */
    private static java.time.LocalDateTime laterOf(java.time.LocalDateTime a, java.time.LocalDateTime b) {
        if (a == null) return b;
        if (b == null) return a;
        return b.isAfter(a) ? b : a;
    }

    /** 库里的时间值 → 本地墙钟 LocalDateTime(口径同 {@link #auditTimeText}:不做时区换算、按字面显示) */
    private static java.time.LocalDateTime wallClock(Object v) {
        if (v == null) return null;
        try {
            if (v instanceof java.sql.Timestamp ts) return ts.toLocalDateTime();
            if (v instanceof java.sql.Date d) return d.toLocalDate().atStartOfDay();
            if (v instanceof java.time.LocalDateTime d) return d;
            if (v instanceof java.time.LocalDate d) return d.atStartOfDay();
            if (v instanceof java.util.Date d) return new java.sql.Timestamp(d.getTime()).toLocalDateTime();
        } catch (RuntimeException e) {
            return null;
        }
        return null;
    }

    /** 状态推导:已作废 > 已中止 > 金蝶已删除/已作废 > 删除申请中 > 已终止/终止审批中(项目实施计划) > 修改申请中 > 待二级审批/审批中 > 修改中 > 已生效 > 已归档 > 已完成(金蝶自动关单) > 已审核 > 草稿
     *  ⚠ 与 ButtonService.docStatusOf **必须同改**(两处推导,一处管列表行、一处管按钮/保存门禁;
     *    2026-09-20 两级审批新增「待二级审批」时同改两处。
     *    2026-11-19 产品变更申请表会签全过后 approve_node=2 = 管理员终审，显示「待批准」；
     *    其余面板的 node=2 仍是「待二级审批」——与 ButtonService.docStatusOf 同口径)。 */
    static String docStatus(String panelCode, Map<String, Object> st) {
        if (st != null && "Y".equals(st.get("canceled"))) return "已作废";
        if (st != null && "Y".equals(st.get("stopped"))) return "已中止";
        // 金蝶「手动关闭」(erp_close_state='H')= 人工终止,与 MES 中止同义(方案 A,2026-09-20)
        if (st != null && "H".equals(st.get("erp_close_state"))) return "已中止";
        // 金蝶侧「已删除」/「已作废」(2026-11-16 在册核对 deploy/sync-presence.mjs 写入 D/Z):
        // 单子从金蝶消失了或不再有效,MES 不能再当「已审核」用(生单/分批送料闸门据此自动拒绝)。
        // ⚠ 与 ButtonService.docStatusOf 必须同改(见上面那条注释)。
        if (st != null && "D".equals(st.get("erp_close_state"))) return "金蝶已删除";
        if (st != null && "Z".equals(st.get("erp_close_state"))) return "金蝶已作废";
        if (st != null && "Y".equals(st.get("deleting"))) return "删除申请中";
        // 项目实施计划:终止二级审批(P1 待立项人/P2 待管理员/T 已终止)
        if (st != null && "T".equals(st.get("term_state"))) return "已终止";
        if (st != null && "P2".equals(st.get("term_state"))) return "终止审批中（管理员）";
        if (st != null && "P1".equals(st.get("term_state"))) return "终止审批中（立项人）";
        if (st != null && "R".equals(st.get("modify_state"))) return "修改申请中";
        if (st != null && "Y".equals(st.get("signoff_pending"))) return "会签中";
        if (st != null && "Y".equals(st.get("pending"))) {
            // 产品变更申请表：会签全过后的第二节点 = 管理员最终批准（2026-11-19 用户口径）。
            // 与 ButtonService.docStatusOf 必须同改；其余面板 node=2 仍是「待二级审批」。
            if (l2Node(st)) return "RD_CHANGE".equals(panelCode) ? "待批准" : "待二级审批";
            return "审批中";
        }
        if (st != null && "Y".equals(st.get("modify_state"))) return "修改中";
        if (st != null && "Y".equals(st.get("effective"))) return "已生效";
        if (st != null && "Y".equals(st.get("archived"))) return "已归档";
        // 金蝶「已关闭」(erp_close_state='S')= 下游单据全部执行完系统自动关单,业务上是"做完了"
        if (st != null && "S".equals(st.get("erp_close_state"))) return "已完成";
        if (st != null && st.get("shr") != null) return "已审核";
        return "草稿";
    }

    /** approve_node=2 ⇒ 二级节点(空/1 都是一级) */
    private static boolean l2Node(Map<String, Object> st) {
        Object v = st.get("approve_node");
        return v != null && "2".equals(String.valueOf(v).trim().replace(".0", ""));
    }

    // ============ 公共 ============

    /**
     * 派生列「面板名称」的标签(该面板有这一字段且表上没有同名物理列时返回其 label,否则 null)。
     * 目前唯一使用者 = 数据建模 · 字段管理 FIELDMGR(yj_field 没有面板名称列,按 panel_code 关联 yj_panel)。
     */
    private String derivedPanelNameLabel(PanelRegistry.PanelDef def) {
        if (def == null || def.codeCol() == null || def.codeCol().isBlank()) return null;
        PanelRegistry.FieldDef f = def.byLabel("面板名称");
        if (f == null) return null;
        if (tableHasColumn(def.lineTable(), f.col())) return null;
        return f.label();
    }

    private final java.util.concurrent.ConcurrentHashMap<String, Boolean> HAS_COL_CACHE =
            new java.util.concurrent.ConcurrentHashMap<>();

    /** 表上是否有该物理列(按 表|列 缓存) */
    private boolean tableHasColumn(String table, String col) {
        if (table == null || table.isBlank() || col == null || col.isBlank()) return false;
        return HAS_COL_CACHE.computeIfAbsent(table + "|" + col, k -> {
            try {
                Integer n = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                        Integer.class, "dbo." + table, col);
                return n != null && n > 0;
            } catch (Exception e) {
                return true;
            }
        });
    }

    /**
     * 表上有没有 作废标记列 {@code asp_cancel}(结果按表名缓存;启动后表结构不会变)。
     *
     * <p>为什么会有"没有"的表(2026-10-18,字段管理 FIELDMGR 上线时实测 500):
     * 单据/档案/平表三种取数都以 {@code WHERE ISNULL(t.asp_cancel,'N')<>'Y'} 开头 —— 这是全站默认
     * **软删除**口径,业务表(bs_/bd_/bl_/视图)都有这一列。但**元数据表本身**不一定有:
     * {@code yj_field} 就没有 asp_cancel(字段下线走 retireExtField,不是打标记),
     * 于是一打开「数据建模 · 字段管理」就是「列名 'asp_cancel' 无效」。
     * 数据模板(RowSource/convenience 视图)也可能没有 ⇒ 一律按表结构判定,有才过滤。
     */
    private String cancelFilter(String table) {
        if (table == null || table.isBlank()) return "1=1";
        boolean has = CANCEL_COL_CACHE.computeIfAbsent(table, tb -> {
            try {
                Integer n = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = N'asp_cancel'",
                        Integer.class, "dbo." + tb);
                return n != null && n > 0;
            } catch (Exception e) {
                return true;   // 查不出来就按"有"处理(与历史行为一致)
            }
        });
        return has ? "ISNULL(t.asp_cancel,'N')<>'Y'" : "1=1";
    }

    private final java.util.concurrent.ConcurrentHashMap<String, Boolean> CANCEL_COL_CACHE =
            new java.util.concurrent.ConcurrentHashMap<>();

    /** 生成 SELECT 列(col AS 中文标签);列名含特殊字符(%、.、空格等)必须方括号包裹。
     *  derived = 派生列标签(表上没有物理列,由 JOIN 带出):这里跳过,由调用方按自己的关联补 SELECT。
     *  不跳过就会连成 `t.[panel_name] AS [面板名称]` ⇒ 列名无效(2026-10-18 实测)。 */
    private String selectCols(PanelRegistry.PanelDef def, List<PanelRegistry.FieldDef> fields, String derived) {
        StringBuilder sb = new StringBuilder();
        for (PanelRegistry.FieldDef f : fields) {
            if (derived != null && derived.equals(f.label())) continue;
            if (sb.length() > 0) sb.append(", ");
            if (("QC_CATALOG".equals(def.code()) || "QC_SELF_CATALOG".equals(def.code()))
                    && "检验单号".equals(f.label())) {
                sb.append(InspectionCatalogRows.LINE_NUMBER).append(", ");
            }
            sb.append("t.[").append(f.col()).append("] AS [").append(f.label()).append("]");
        }
        return sb.length() == 0 ? "t.*" : sb.toString();
    }

    /** 行 -> 标签键映射(+id/__no) */
    private Map<String, Object> rowToLabels(PanelRegistry.PanelDef def, Map<String, Object> row, boolean withId) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (withId && row.get("__id") != null) out.put("id", row.get("__id"));
        if (withId && row.get("__inspectionLine") != null) out.put("行号", row.get("__inspectionLine"));
        for (PanelRegistry.FieldDef f : def.fields()) {
            Object v = row.get(f.label());
            if (v != null) out.put(f.label(), dateWallText(f.dataType(), v));
        }
        return out;
    }

    /**
     * 日期类字段(日期/日期时间/时间)的值 → **本地墙钟文本**,再下发前端。
     *
     * 为什么必须在这一层转(2026-10-07 用户报错取证):
     *   服务器上不少日期列是 datetime/date(旧系统直改存量,如 rd_instr_use_detail.使用日期),
     *   JDBC 取回 java.sql.Timestamp/Date,Jackson 按 UTC 序列化成
     *   `2026-10-05T16:00:00.000+00:00` —— 而库里存的是**本地墙钟** 2026-10-06 00:00。
     *   前端按字面取日期就成了前一天(用户口径:「我写的6号,实际保存变成了5号」),
     *   原样回传还会把值再往前挪一天(日期选择器同样按前 10 字符解析)。
     *   ⇒ 在这里转成 'yyyy-MM-dd'(与 dev/测试库 nvarchar 文本列的口径**完全一致**)后,
     *   列表、表单、打印、回写四条路都对得上。
     *
     * 只认 data_type 精确等于 日期/日期时间/时间;文本/下拉框/参照/时间区间等一律原样返回
     * (dev 库里日期字段本来就是文本,走到这里已是 String,不做任何加工)。
     */
    static Object dateWallText(String dataType, Object v) {
        if (v == null) return null;
        String t = dataType == null ? "" : dataType.trim();
        boolean dateOnly = "日期".equals(t);
        boolean dateTime = "日期时间".equals(t);
        boolean timeOnly = "时间".equals(t);
        if (!dateOnly && !dateTime && !timeOnly) return v;
        try {
            if (v instanceof java.sql.Timestamp ts) {
                java.time.LocalDateTime d = ts.toLocalDateTime();
                return dateTime ? d.format(DT_FMT) : dateOnly ? d.format(D_FMT) : d.format(T_FMT);
            }
            if (v instanceof java.sql.Date d) {
                java.time.LocalDate ld = d.toLocalDate();
                return dateTime ? ld.atStartOfDay().format(DT_FMT) : dateOnly ? ld.format(D_FMT) : ld.atStartOfDay().format(T_FMT);
            }
            if (v instanceof java.sql.Time tm) {
                java.time.LocalTime lt = tm.toLocalTime();
                return dateTime ? java.time.LocalDate.now() + " " + lt.format(T_FMT) : dateOnly ? lt.format(D_FMT) : lt.format(T_FMT);
            }
            if (v instanceof java.time.LocalDateTime d) {
                return dateTime ? d.format(DT_FMT) : dateOnly ? d.format(D_FMT) : d.format(T_FMT);
            }
            if (v instanceof java.time.LocalDate d) {
                return dateTime ? d.atStartOfDay().format(DT_FMT) : dateOnly ? d.format(D_FMT) : d.atStartOfDay().format(T_FMT);
            }
            if (v instanceof java.time.LocalTime t2) {
                return t2.format(T_FMT);
            }
        } catch (RuntimeException e) {
            // 取不出来(异常日期)就原样下发:宁可前端显示怪值,也不能把整张列表打挂
            return v;
        }
        return v;
    }

    /**
     * 审核时间 / 提交时间(yj_doc_status.shsj / pending_at)→ **本地墙钟文本**,再下发前端。
     *
     * 为什么要单独一个方法(2026-10-18 用户报障「审核时间显示时区偏 8 小时」):
     *   这两个值**不是 yj_field 里的字段**,而是由 yj_doc_status 合成出来的虚拟字段,
     *   走 `rowToLabels` 那条路(→ {@link #dateWallText})—— 而 dateWallText 是按 data_type
     *   判断的('日期'/'日期时间'/'时间'),虚拟字段根本没有 data_type ⇒ 原样返回 Timestamp,
     *   Jackson 按 UTC 序列化成 `2026-10-18T08:08:21.573+00:00`,而库里存的是本地墙钟 16:08。
     *   ⇒ 与 dateWallText 同口径转成 'yyyy-MM-dd HH:mm:ss'(列表底栏/表单/打印都按字面显示)。
     */
    static String auditTimeText(Object v) {
        if (v == null) return null;
        try {
            if (v instanceof java.sql.Timestamp ts) return ts.toLocalDateTime().format(DT_FMT);
            if (v instanceof java.sql.Date d) return d.toLocalDate().atStartOfDay().format(DT_FMT);
            if (v instanceof java.time.LocalDateTime d) return d.format(DT_FMT);
            if (v instanceof java.time.LocalDate d) return d.atStartOfDay().format(DT_FMT);
            if (v instanceof java.util.Date d) return new java.sql.Timestamp(d.getTime()).toLocalDateTime().format(DT_FMT);
        } catch (RuntimeException e) {
            return String.valueOf(v);
        }
        return String.valueOf(v);
    }

    /** 空值安全的字符串(去空白;null → 空串) —— 发起人取值用 */
    private static String blankSafe(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    /**
     * 账号 → 真实姓名(取不到回退账号)。
     * 与 ButtonService.realNameOf 同一口径:汇总表的「发起人」要的是**人名**,
     * 而 yj_doc_status.pending_by 存的是账号。
     */
    private String realNameOf(String user) {
        String u = blankSafe(user);
        if (u.isEmpty()) return "";
        try {
            List<String> names = jdbc.queryForList(
                    "SELECT real_name FROM yj_user WHERE username = ?", String.class, u);
            String n = names.isEmpty() ? null : names.get(0);
            return n == null || n.isBlank() ? u : n.trim();
        } catch (RuntimeException e) {
            return u;   // 取名字失败不该让整张汇总表崩掉(账号也看得懂)
        }
    }

    private static final java.time.format.DateTimeFormatter D_FMT =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final java.time.format.DateTimeFormatter DT_FMT =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final java.time.format.DateTimeFormatter T_FMT =
            java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss");
    /**
     * 「检测周期」两端的时间格式 = {@code yyyy-MM-dd HH:mm}。
     *
     * <p>用户 2026-11-11 口径(图2 表头「检测周期」格,同设计契约 §二):写到**分钟**即可 ——
     * 这一格是给纸面看的「从什么时候开始检、到什么时候交/审完」,秒没有意义且会把格子撑宽;
     * 与列表/表单里其它虚拟时间字段({@link #DT_FMT} 到秒)刻意不同,别手滑复用。
     */
    private static final java.time.format.DateTimeFormatter CYCLE_FMT =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /** 直接列过滤(档案模式) */
    private void appendDirectFilters(PanelRegistry.PanelDef def, String table, StringBuilder where,
                                     List<Object> args, String keyword, Map<String, Object> condition,
                                     Map<String, String> l2c, String alias) {
        if (condition != null) {
            // 查询区参照字段「输入即查」的模糊名单(2026-11-13)——
            // 用户口径:「报工记录中上方的查询不能只是选择查询的,而是可以输入后就查询的形式」。
            // 前端在**用户自由输入、没从候选里精确选中**时带控制键 `_fuzzy` = 逗号分隔的**字段 label**
            // (例:`产品编码,客户编码`,中文数据键口径不变);命中名单的参照字段走 `RTRIM(列) LIKE '%值%'`,
            // 不在名单里(含完全没带该键)仍走等值 `= ?`。
            // ⚠ 口径红线:**精确选择仍等值,只有自由输入才 LIKE** —— 从放大镜/下拉里选中的是一个实体,
            //   子串匹配会串档(仓库「成品仓」命中「半成品仓」的事故见下方 2026-10-20 注释);
            //   只有用户手打的片段才允许模糊,并且仅限该面板显式开了 queryInputRef 的那几个参照字段。
            // `_fuzzy` 以 `_` 开头 ⇒ 属控制键:不进下面的通用循环(循环开头已 skip `_` 前缀),也不参与 l2c 映射。
            // 二期(同日):参照字段的值若是**数组**(前端按名称片段解析出的编码集合),走 IN(...) ——
            //   与 `_fuzzy` 无关,也不再要求本键(见通用循环里的 refCodesOf 与参照分支)。
            Set<String> fuzzyLabels = new HashSet<>();
            Object fuzzyRaw = condition.get("_fuzzy");
            if (fuzzyRaw != null && !String.valueOf(fuzzyRaw).isBlank()) {
                for (String s : String.valueOf(fuzzyRaw).split(",")) {
                    String t = s.trim();
                    if (!t.isEmpty()) fuzzyLabels.add(t);
                }
            }
            // 仓库下拉(库存状况):按仓库编码(ckdm)精确过滤(_ckdm);绑定编码,仓库字典改名不影响
            Object ck = condition.get("_ckdm");
            if (ck != null && !String.valueOf(ck).isBlank()) {
                where.append(" AND ").append(alias).append(".[ckdm] = ?");
                args.add(String.valueOf(ck).trim());
            }
            // 仓库/存货:名称(业务字段) 还是 编码(控制键)?
            //
            // 口径(2026-10-20 定,统一台账/库存状况/收发存汇总):
            //   ① 控制键 `_whCode`/`_itemCode` 是**编码**的权威来源(查询弹窗选参照时绑定编码);
            //   ② 没有控制键时,名称位里若放的**本身就是编码**也认(参照回填/查询方案里可能是码);
            //   ③ 其余情况按**名称精确等值**(参照字段从不做 LIKE —— 子串会串仓:「成品仓」会命中「半成品仓」,
            //      台账实测 93 行 = 34 + 59,按仓分户的口径直接失真)。
            //
            // ⚠ 事故(2026-10-20 用户报「库存台账查询只剩期初/期末两行」):
            //   原实现把 `condition['仓库']/['存货']` **一律当编码**比(`RTRIM(t.[仓库编码]) = 值`),
            //   而弹窗里这两格放的是**名称**(弹窗回显 + 参照 label)⇒ 名称拿去和编码比 ⇒ 恒 0 行,
            //   只剩两行合成行;更糟的是配套的 `_whCode` 分支有前置条件
            //   `l2c.containsKey("仓库编码")`,而台账的「仓库编码」字段 place=detail、不进查询字段表
            //   ⇒ l2c 里没有这个标签 ⇒ **编码过滤一次都没生效过**(见 tools/archive/_stockreport-dialog-1020/)。
            //   现在把名称/编码判据收敛成上面一条:编码优先、退化名称,两块面板同一口径。
            Object whCode = condition.get("_whCode");
            String whName = strOf(condition.get("仓库"));
            // 多仓库过滤(2026-10-15,库存明细左侧「分仓库选择」):`_whCodes` = 逗号分隔的仓库编码列表 ⇒ IN(...)。
            // 为什么单独一个键:通用条件一次只表达一个值(名称/编码),而左侧列表是多选;
            //   沿用 `_` 前缀的「控制键」口径(与 _ckdm/_whCode/_itemCode 同族),不污染业务字段名。
            // ⚠ **按面板闸门**:只有 STOCK_DETAIL(自带左栏分仓库列表)认这个键 —— 否则一旦别的面板
            //   (库存状况表/台账/汇总都有「仓库编码」列)收到残留的 _whCodes,就会被静默过滤成 0 行。
            //   2026-10-15 用户报「库存明细的查询会影响到库存状况表」,这条闸门 + 前端「请求时派生」一起兜住。
            String whCol = l2c.getOrDefault("仓库编码", l2c.get("仓库"));
            Object whCodes = condition.get("_whCodes");
            if (whCodes != null && !String.valueOf(whCodes).isBlank() && whCol != null
                    && WH_DOCK_PANELS.contains(def.code())) {
                List<String> codes = new ArrayList<>();
                for (String s : String.valueOf(whCodes).split(",")) {
                    String t = s.trim();
                    if (!t.isEmpty()) codes.add(t);
                }
                if (!codes.isEmpty()) {
                    where.append(" AND RTRIM(").append(alias).append(".[").append(whCol).append("]) IN (")
                            .append(String.join(",", java.util.Collections.nCopies(codes.size(), "?"))).append(")");
                    args.addAll(codes);
                    // 已按编码 IN 过滤 ⇒ 名称条件不再叠加。
                    // ⚠ 2026-10-20 用户报「勾选仓库报错」:这里原来赋的是 **null**,而下面
                    //    `byWh = ... || !whName.isEmpty()` 直接解引用 ⇒ NPE「Cannot invoke String.isEmpty()
                    //    because "whName" is null」。空串与 null 在下游(appendWhItemFilter)语义完全相同
                    //    ("没有名称条件"),故一律用空串,别再让这里产生可空值。
                    whName = "";
                }
            }
            Object itemCode = condition.get("_itemCode");
            String itemName = strOf(condition.get("存货"));
            // `_` 开头的是控制键(已在上面各自处理),不进下面的通用循环,免得被当字段名 LIKE
            // 名称列:多数面板叫「仓库」/「存货」,但**库存明细(STOCK_DETAIL)** 的字段是
            // 「仓库名称」/「存货名称」—— 只认「仓库」会让该面板的名称条件退化成"没有列可过滤"
            // (2026-10-20 实测:condition.仓库=恒亿仓 返回 0 行)。故按优先级取第一个存在的列。
            //
            // 编码列同样**不能写死**「仓库编码」(2026-10-20 用户勾选仓库报错时顺带查出):
            // 库存状况(STOCK_STATUS)的表是 kucun,列名是 `ckdm`/`wzdm`,字段标签才叫「仓库」「存货」
            // ⇒ 硬编码 "仓库编码" 拼出 `RTRIM(t.[仓库编码])` = 「列名 '仓库编码' 无效」直接 500。
            // 口径:编码列 = 面板里「仓库编码」→「仓库」→「ckdm」中第一个存在的标签所映射的列;
            //       存货同理(「存货编码」→「存货」→「wzdm」)。都取不到 = 该面板没有编码列,退到名称列。
            String whCodeCol = firstCol(l2c, "仓库编码", "仓库", "ckdm");
            String itemCodeCol = firstCol(l2c, "存货编码", "存货", "wzdm");
            String whColForName = firstCol(l2c, "仓库", "仓库名称");
            String itemColForName = firstCol(l2c, "存货", "存货名称");
            // 名称列与编码列是同一列(如库存状况 label 仓库→ckdm)⇒ 名称位按"是不是编码"的轻判据走,
            // 不要把名称当独立列再拼一次(那会拼出两个互相矛盾的等值条件)。
            if (whColForName != null && whColForName.equals(whCodeCol)) whColForName = null;
            if (itemColForName != null && itemColForName.equals(itemCodeCol)) itemColForName = null;
            appendWhItemFilter(where, args, alias, table, whCodeCol, whColForName, strOf(whCode), whName,
                    new String[]{"bs_wh", "仓库名称", "仓库编码"});
            appendWhItemFilter(where, args, alias, table, itemCodeCol, itemColForName, strOf(itemCode), itemName,
                    new String[]{"bs_inv", "存货名称", "存货编码"});
            // 兜底再判一次空(null = 没有名称条件),不要再出现"靠上层保证非 null"的写法(2026-10-20 NPE)
            boolean byWh = strOf(whCode).length() > 0 || (whName != null && !whName.isEmpty());
            boolean byItem = strOf(itemCode).length() > 0 || (itemName != null && !itemName.isEmpty());
            // 报表日期段(查询弹窗/内联查询区):开始/结束日期 → 区间过滤。
            // 有「期次」列(收发存汇总)按月(yyyy-MM)闭区间;否则有「单据日期」列按全日期半开区间。
            //
            // 🔴 2026-11-18 修正(报工记录「要可以选择某个日期段的」暴露,改动前两条都是错的):
            //   ① rangeCol 必须是 l2c 映射后的**物理列名**。旧写法拿的是 label「单据日期」直接拼列,
            //      只有库存台账/收发存汇总这类视图(列名恰好是中文)碰巧能用;报工记录(sc_date)、
            //      出入库明细表等一律 500 `Invalid column name '单据日期'` —— 日期段从未真正通用过。
            //   ② 结束日改成**半开区间** `< 次日`:日期列带时分秒时(实测 scjl.sc_date 1314 行中
            //      1275 行时间非 0:00),旧写法 `<= 'yyyy-MM-dd'` 会把结束日当天 00:00 之后的记录全漏掉。
            String rangeCol = l2c.get("期次");
            boolean byMonth = rangeCol != null;
            if (rangeCol == null) rangeCol = l2c.get("单据日期");
            Object qs = condition.get("开始日期");
            if (rangeCol != null && qs != null && !String.valueOf(qs).isBlank()) {
                String v = String.valueOf(qs).trim();
                where.append(" AND ").append(alias).append(".[").append(rangeCol).append("] >= ")
                        .append(byMonth ? "?" : "CAST(? AS date)");
                args.add(byMonth && v.length() > 7 ? v.substring(0, 7) : v);
            }
            Object qe = condition.get("结束日期");
            if (rangeCol != null && qe != null && !String.valueOf(qe).isBlank()) {
                String v = String.valueOf(qe).trim();
                if (byMonth) {
                    where.append(" AND ").append(alias).append(".[").append(rangeCol).append("] <= ?");
                    args.add(v.length() > 7 ? v.substring(0, 7) : v);
                } else {
                    where.append(" AND ").append(alias).append(".[").append(rangeCol)
                            .append("] < DATEADD(day, 1, CAST(? AS date))");
                    args.add(v);
                }
            }
            for (Map.Entry<String, Object> e : condition.entrySet()) {
                String key = e.getKey();
                if (key != null && key.startsWith("_")) continue; // 控制键(_whCode/_itemCode/_whCodes/_ckdm/_docNo…)
                String col = l2c.get(key);
                Object v = e.getValue();
                if (col == null || v == null) continue;
                // 参照字段的「编码集合」形态(2026-11-13 输入即查二期):值为数组时**不能**落到下面的
                // String.valueOf/args(List 会被拼成 "[CJ001, CJ002]" 塞进 SQL)。先解析成 List<String>
                // (非集合值返回 null),参照分支据此拼 IN(...);非参照字段收到数组则按调用方异常忽略。
                List<String> codes = refCodesOf(v);
                if (codes == null && String.valueOf(v).isBlank()) continue;
                if ("开始日期".equals(key) || "结束日期".equals(key)) continue; // 已在上方「日期段」处理
                // 仓库/存货已由 appendWhItemFilter 按「编码优先、退化名称」处理完毕(前端仍回显名称,不重复叠加)
                if ("仓库".equals(key) && byWh) continue;
                if ("存货".equals(key) && byItem) continue;
                // 参照字段(2026-09-24):查询值来自档案参照/联动下拉,是「一个精确实体」而非关键字 → 等值匹配。
                // LIKE 子串会串仓:仓库「成品仓」会同时命中「半成品仓」、「不良品仓」命中「原料不良品仓」
                // (库存台账实测:查 成品仓 返回 93 行 = 成品仓 34 + 半成品仓 59,台账按仓分户的口径直接失真)。
                // 文本字段保持模糊;RTRIM 防 nchar/手工导入尾随空格(与台账联动选项同款口径)。
                // 例外(2026-11-13 输入即查):本字段 label 出现在 `_fuzzy` 名单里 = 用户是**手打片段**而非
                // 精确选中 ⇒ 按 LIKE '%片段%' 模糊匹配(与同面板文本字段同口径,RTRIM 同上);
                // 其余情况(精确选择/没带 `_fuzzy`)一律维持等值 —— 见方法开头的 `_fuzzy` 解析注释。
                // 二期(2026-11-13,同日):值为**编码数组**时走 IN(...) —— 见上方 `codes` 的说明。
                PanelRegistry.FieldDef fd = def.byLabel(key);
                if (fd != null && "参照".equals(fd.dataType())) {
                    // ① 编码集合(前端自由输入「名称片段」时,先按关键字解析出匹配档案的编码再传过来)⇒ IN (...)。
                    //    数组本身语义就是「这些编码之一」,故**不看也不要求** `_fuzzy`;两种并存时以数组优先。
                    //    全部为空(前端一个编码都没解析到)⇒ **不加条件**,别把查询静默变成 0 行。
                    if (codes != null) {
                        if (codes.isEmpty()) continue;
                        where.append(" AND RTRIM(").append(alias).append(".[").append(col).append("]) IN (")
                                .append(String.join(",", java.util.Collections.nCopies(codes.size(), "?"))).append(")");
                        args.addAll(codes);
                    } else if (fuzzyLabels.contains(key)) {
                        where.append(" AND RTRIM(").append(alias).append(".[").append(col).append("]) LIKE ?");
                        args.add("%" + String.valueOf(v).trim() + "%");
                    } else {
                        where.append(" AND RTRIM(").append(alias).append(".[").append(col).append("]) = ?");
                        args.add(String.valueOf(v).trim());
                    }
                } else if (codes != null) {
                    // 防御:数组值只对参照字段有意义(编码集合)。文本/日期等字段收到数组属调用方 bug,
                    // 宁可不加条件,也不能把 "[CJ001, CJ002]" 经 String.valueOf 拼进 LIKE。
                    continue;
                } else {
                    where.append(" AND ").append(alias).append(".[").append(col).append("] LIKE ?");
                    args.add("%" + v + "%");
                }
            }
        }
        if (keyword != null && !keyword.isBlank()) {
            StringBuilder or = new StringBuilder();
            List<Object> kargs = new ArrayList<>();
            for (PanelRegistry.FieldDef f : def.fields()) {
                or.append(or.length() > 0 ? " OR " : "").append(alias).append(".[").append(f.col()).append("] LIKE ?");
                kargs.add("%" + keyword + "%");
            }
            if (or.length() > 0) {
                where.append(" AND (").append(or).append(")");
                args.addAll(kargs);
            }
        }
    }

    /** 参照字段「编码集合」上限(2026-11-13 输入即查二期):前端约定最多传 200 个,超出截断 ——
     *  防 IN 参数膨胀(SQL Server 上限 2100)与慢查询;与前端侧同一上限口径。 */
    private static final int REF_IN_CODES_MAX = 200;

    /**
     * 参照字段的值若是**集合**({@link java.util.Collection};前端 JSON 数组经 Jackson 反序列化即 ArrayList)
     * 或 Java 数组,解析成**去重后的编码列表**;非集合值返回 {@code null}(调用方据此走原有的 LIKE/等值分支)。
     *
     * <p>用户口径(2026-11-13,输入即查二期):用户直接回车打的是「名称片段」(如「钢管」)时,单靠
     * {@code LIKE %片段%} 匹配编码列(wzdm)—— 名称与编码不同源 —— 查不到;改由前端先按关键字解析出
     * 匹配档案的**编码集合**传过来,后端落成 {@code IN (...)}。
     *
     * <p>防呆口径(契约):
     * <ul>
     *   <li>trim + 丢弃 null/空白项;</li>
     *   <li>去重(保序,LinkedHashSet);</li>
     *   <li>最多 {@value #REF_IN_CODES_MAX} 个,超出**截断**(不报错);</li>
     *   <li>全部为空 ⇒ 返回**空列表**(不是 null)⇒ 调用方**不加条件**,
     *       绝不能静默变成「0 行」把用户吓一跳。</li>
     * </ul>
     *
     * <p>⚠ 这里存在的意义:List 一旦落到 {@code String.valueOf(v)} 就会拼出 {@code "[CJ001, CJ002]"}
     * 进 SQL/args,所以数组必须在通用循环里被本方法提前接住,转成 IN 的参数列表。
     */
    private static List<String> refCodesOf(Object v) {
        if (v == null) return null;
        List<Object> raw = new ArrayList<>();
        if (v instanceof java.util.Collection<?> c) {
            raw.addAll(c);
        } else if (v.getClass().isArray()) {
            int n = java.lang.reflect.Array.getLength(v);
            for (int i = 0; i < n; i++) raw.add(java.lang.reflect.Array.get(v, i));
        } else {
            return null;   // 普通标量值 ⇒ 非集合形态,走原分支
        }
        java.util.LinkedHashSet<String> out = new java.util.LinkedHashSet<>();
        for (Object o : raw) {
            if (o == null) continue;
            String t = String.valueOf(o).trim();
            if (t.isEmpty()) continue;
            out.add(t);
            if (out.size() >= REF_IN_CODES_MAX) break;   // 超出截断
        }
        return new ArrayList<>(out);
    }

    /**
     * 「仓库 / 存货」这一维的过滤条件:编码优先、退化名称(口径见 {@link #appendDirectFilters} 的长注释)。
     *
     * <ul>
     *   <li>有编码 ⇒ {@code RTRIM(仓库编码) = 编码}(唯一,不受重名/改名影响);</li>
     *   <li>没编码但有名称 ⇒ 名称位若**本身就是编码**则按编码比(参照回填/查询方案里存的是码),
     *       否则 {@code RTRIM(仓库) = 名称} 精确等值(绝不 LIKE:子串会串仓);</li>
     *   <li>码列名/名列名任一缺失 → 退到另一侧,都缺就不过滤(与历史"面板没有对应列时不生效"一致)。</li>
     * </ul>
     *
     * @param codeCol 编码列名(可为 null = 该面板没有编码列)
     * @param nameCol 名称列名(可为 null)
     * @param code    控制键里的编码(空串 = 没有)
     * @param name    名称位里的值(null/空 = 没有)
     */
    private void appendWhItemFilter(StringBuilder where, List<Object> args, String alias, String table,
                                    String codeCol, String nameCol, String code, String name) {
        appendWhItemFilter(where, args, alias, table, codeCol, nameCol, code, name, null);
    }

    /**
     * 同上,多一个 `archive` 参数:**面板只有编码列**时,用档案把"名称"翻成编码(2026-10-20)。
     *
     * <p>为什么需要:库存状况(STOCK_STATUS)的表是 `kucun`,只有 `ckdm`/`wzdm`(编码),没有名称列。
     * 用户在那个面板按「仓库=恒亿仓」查时,旧行为是拿名称去和编码比 ⇒ **恒 0 行**
     * (或按历史兜底,值恰好是编码时才对)。有了这一跳:名称 → `bs_wh.仓库编码` / `bs_inv.存货编码` ⇒ 按编码比,
     * 名称与编码两种输入都对。
     *
     * @param archive {档案表, 名称列, 编码列};null = 不做名称→编码翻译
     */
    private void appendWhItemFilter(StringBuilder where, List<Object> args, String alias, String table,
                                    String codeCol, String nameCol, String code, String name, String[] archive) {
        String c = code == null ? "" : code.trim();
        String n = name == null ? "" : name.trim();
        if (!c.isEmpty() && codeCol != null) {
            where.append(" AND RTRIM(").append(alias).append(".[").append(codeCol).append("]) = ?");
            args.add(c);
            return;
        }
        if (n.isEmpty()) return;
        if (codeCol != null && looksLikeCodeOf(nameCol, n, table, codeCol).test) {
            // 名称位放的其实是编码(参照回填/查询方案):按编码比
            where.append(" AND RTRIM(").append(alias).append(".[").append(codeCol).append("]) = ?");
            args.add(n);
            return;
        }
        if (nameCol != null) {
            where.append(" AND RTRIM(").append(alias).append(".[").append(nameCol).append("]) = ?");
            args.add(n);
            return;
        }
        if (codeCol != null) {
            // 面板只有编码列:先试"名称 → 档案编码",翻不出来再按原样兜底(历史行为,不回归成"查不出")
            String resolved = archive == null ? null : resolveByNameFromArchive(archive, n);
            where.append(" AND RTRIM(").append(alias).append(".[").append(codeCol).append("]) = ?");
            args.add(resolved == null || resolved.isEmpty() ? n : resolved);
        }
    }

    /** 名称 → 档案编码(bs_wh.仓库名称→仓库编码 / bs_inv.存货名称→存货编码);查不到返回 null。 */
    private String resolveByNameFromArchive(String[] archive, String name) {
        try {
            List<String> hit = jdbc.queryForList(
                    "SELECT TOP 1 [" + archive[2] + "] FROM [" + archive[0] + "] WHERE [" + archive[1] + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, name);
            return hit.isEmpty() ? null : hit.get(0);
        } catch (Exception e) {
            return null;   // 档案表/列缺失 → 按原样兜底,不阻断查询
        }
    }

    /** 标签→列名表里**按优先级取第一个存在的列**(都缺返回 null = 该面板没有这一列)。
     *  用于「仓库/仓库名称」「存货/存货名称」这类同义标签不同名的面板(见 2026-10-20 库存明细 0 行)。 */
    private static String firstCol(Map<String, String> l2c, String... labels) {
        for (String lab : labels) {
            String col = l2c.get(lab);
            if (col != null && !col.isBlank()) return col;
        }
        return null;
    }

    /** 「这个值是不是编码」的轻判据:名称列里查不到这个值 ⇒ 当编码看。
     *  结果按 (表, 列, 值) 缓存 60s —— 参照回填/查询方案会反复带同一个值。 */
    private record CodeLike(boolean test, long at) { }

    private final java.util.concurrent.ConcurrentHashMap<String, CodeLike> CODE_LIKE_CACHE =
            new java.util.concurrent.ConcurrentHashMap<>();

    private CodeLike looksLikeCodeOf(String nameCol, String value, String table, String codeCol) {
        if (nameCol == null || codeCol == null || table == null) return new CodeLike(false, 0);
        String key = table + "|" + nameCol + "|" + codeCol + "|" + value;
        CodeLike hit = CODE_LIKE_CACHE.get(key);
        long now = System.currentTimeMillis();
        if (hit != null && now - hit.at() < 60_000) return hit;
        boolean isCode;
        try {
            Integer nan = jdbc.queryForObject("SELECT COUNT(*) FROM (SELECT TOP 1 1 AS x FROM " + table
                    + " WHERE RTRIM([" + nameCol + "]) = ?) z", Integer.class, value);
            isCode = nan == null || nan == 0;
        } catch (Exception ex) {
            isCode = false; // 判断不了就按名称走(历史口径),不至于把查询打挂
        }
        CodeLike fresh = new CodeLike(isCode, now);
        CODE_LIKE_CACHE.put(key, fresh);
        return fresh;
    }

    /**
     * 查询弹窗「高级筛选」→ WHERE。逐条 AND 组合(与前端 applyAdvFilters 的 every 语义一致),
     * 算子:contains(LIKE %v%) / eq、ne(去前后空格后按字符串比) / empty、notEmpty(空串判空)
     * / gt、lt、ge、le(两边都能当数字时按数值,否则按字符串比)。
     *
     * 与服务端 keyword、字段条件三者是 AND 关系;台账的期初/期末合成行按 仓库+存货+日期段
     * 另行聚合,不受这里影响(与 keyword 同款行为)。
     * 字段标签在本面板找不到列(改过名/来自别的面板)→ 跳过该行而非报错,避免旧查询方案打不开面板。
     */
    /**
     * 单据面板的高级筛选:头行单据仅放行「头表字段」(place=header/query 的标签),其余剔除;
     * 非头行单据(单表)全放行。算子/取值语义与平表完全相同(见 {@link #appendAdvFilters})。
     */
    private void appendAdvFiltersForDocs(PanelRegistry.PanelDef def, List<Map<String, Object>> advFilters,
                                         StringBuilder where, List<Object> args, Map<String, String> l2c,
                                         boolean split) {
        if (advFilters == null || advFilters.isEmpty()) return;
        List<Map<String, Object>> allow = advFilters;
        if (split) {
            java.util.Set<String> headLabels = new java.util.HashSet<>();
            for (PanelRegistry.FieldDef f : def.fieldsAt("header")) headLabels.add(f.label());
            for (PanelRegistry.FieldDef f : def.fieldsAt("query")) headLabels.add(f.label());
            allow = new ArrayList<>();
            for (Map<String, Object> f : advFilters) {
                if (f != null && headLabels.contains(strOf(f.get("field")))) allow.add(f);
            }
        }
        appendAdvFilters(allow, where, args, l2c, "t");
    }

    private void appendAdvFilters(List<Map<String, Object>> advFilters, StringBuilder where,
                                  List<Object> args, Map<String, String> l2c, String alias) {
        if (advFilters == null || advFilters.isEmpty()) return;
        StringBuilder and = new StringBuilder();
        List<Object> aargs = new ArrayList<>();
        for (Map<String, Object> f : advFilters) {
            if (f == null) continue;
            String col = l2c.get(strOf(f.get("field")));
            String op = strOf(f.get("op"));
            String val = strOf(f.get("value"));
            if (col == null || op.isEmpty()) continue;
            boolean valueless = "empty".equals(op) || "notEmpty".equals(op);
            if (!valueless && val.isEmpty()) continue; // 未填值的行不参与过滤(同前端)
            String c = alias + ".[" + col + "]";
            switch (op) {
                case "contains" -> {
                    and.append(" AND ").append(c).append(" LIKE ?");
                    aargs.add("%" + val + "%");
                }
                case "eq" -> {
                    and.append(" AND ").append(txtExpr(c)).append(" = ?");
                    aargs.add(val);
                }
                case "ne" -> {
                    and.append(" AND ").append(txtExpr(c)).append(" <> ?");
                    aargs.add(val);
                }
                case "empty" -> and.append(" AND ").append(txtExpr(c)).append(" = N''");
                case "notEmpty" -> and.append(" AND ").append(txtExpr(c)).append(" <> N''");
                case "gt", "lt", "ge", "le" -> {
                    String sym = switch (op) { case "gt" -> ">"; case "lt" -> "<"; case "ge" -> ">="; default -> "<="; };
                    String num = val.replace(",", ""); // 前端 parseFloat 前也去千分位
                    if (isNumeric(num)) {
                        and.append(" AND ").append(numExpr(c)).append(" ").append(sym).append(" ?");
                        aargs.add(Double.parseDouble(num));
                    } else {
                        and.append(" AND ").append(txtExpr(c)).append(" ").append(sym).append(" ?");
                        aargs.add(val);
                    }
                }
                default -> { /* 未知算子:不过滤(同前端兜底) */ }
            }
        }
        if (and.length() > 0) {
            where.append(and);
            args.addAll(aargs);
        }
    }

    /** 去前后空格的字符串形态:eq/ne/空判/字符串区间都比它,对齐前端 String(v).trim() */
    private String txtExpr(String col) {
        return "ISNULL(LTRIM(RTRIM(CAST(" + col + " AS nvarchar(4000)))),N'')";
    }

    /** 数值形态:比较值能当数字时用它。脏值(如 '暂无')经 TRY_CAST 变 NULL → 比较不成立、该行不命中;
     *  这种情况前端是退化成字符串比(可能命中),属已知的口径差 —— 数值列的脏值本来就不该参与数值比较。 */
    private String numExpr(String col) {
        return "TRY_CAST(REPLACE(" + txtExpr(col) + ",N',',N'') AS float)";
    }

    private boolean isNumeric(String s) {
        if (s.isEmpty()) return false;
        try {
            Double.parseDouble(s);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    /**
     * 单据模式过滤:
     * - 头行式:头字段直接 t.col,行字段 EXISTS 行表
     * - 单表式:全部 EXISTS 行表(即 docTable 自身,按行匹配)
     */
    private void appendDocFilters(PanelRegistry.PanelDef def, StringBuilder where, List<Object> args,
                                  String keyword, Map<String, Object> condition, Map<String, String> l2c,
                                  boolean split, List<PanelRegistry.FieldDef> docCols, String docTable, String g) {
        List<PanelRegistry.FieldDef> lineFields = split ? def.fieldsAt("detail") : def.fields();
        boolean useExists = true; // 单表式也走 EXISTS(行级匹配语义更准)

        if (condition != null) {
            for (Map.Entry<String, Object> e : condition.entrySet()) {
                String col = l2c.get(e.getKey());
                Object v = e.getValue();
                if (col == null || v == null || String.valueOf(v).isBlank()) continue;
                boolean onDoc = split && docCols.stream().anyMatch(f -> f.col().equals(col));
                // 「审核人」是**虚拟字段**:显示值取自 yj_doc_status.shr(见 loadStatus),表内同名列对 MES 单据为空
                // (只有金蝶同步单才写列)。若只按列过滤,后端选了审核人也永远筛不出 MES 单据
                // → 过滤取两处并集(2026-09-20 配合「审核人绑职员」一起修)
                if (onDoc && "审核人".equals(e.getKey())) {
                    where.append(" AND (t.[").append(col).append("] LIKE ? OR EXISTS (SELECT 1 FROM yj_doc_status s")
                            .append(" WHERE s.panel_code = ? AND s.doc_no = CAST(t.[").append(g)
                            .append("] AS nvarchar(100)) AND s.shr LIKE ?))");
                    args.add("%" + v + "%");
                    // 副本面板按源面板的状态记账(同 loadStatus),否则按审核人永远搜不到
                    args.add(com.yinjia.mes.panel.PanelAliases.statusSource(def.code()));
                    args.add("%" + v + "%");
                } else if (onDoc) {
                    where.append(" AND t.").append(col).append(" LIKE ?");
                    args.add("%" + v + "%");
                } else if (lineFields.stream().anyMatch(f -> f.col().equals(col)) || !split) {
                    where.append(" AND EXISTS (SELECT 1 FROM ").append(def.lineTable()).append(" x WHERE x.")
                            .append(g).append(" = t.").append(g)
                            .append(" AND ISNULL(x.asp_cancel,'N')<>'Y' AND x.").append(col).append(" LIKE ?)");
                    args.add("%" + v + "%");
                }
            }
        }
        if (keyword != null && !keyword.isBlank()) {
            StringBuilder or = new StringBuilder();
            List<Object> kargs = new ArrayList<>();
            for (PanelRegistry.FieldDef f : docCols) {
                or.append(or.length() > 0 ? " OR " : "").append("t.[").append(f.col()).append("] LIKE ?");
                kargs.add("%" + keyword + "%");
            }
            StringBuilder lineOr = new StringBuilder();
            List<Object> largs = new ArrayList<>();
            for (PanelRegistry.FieldDef f : lineFields) {
                lineOr.append(lineOr.length() > 0 ? " OR " : "").append("x.[").append(f.col()).append("] LIKE ?");
                largs.add("%" + keyword + "%");
            }
            where.append(" AND (");
            if (or.length() > 0) {
                where.append("(").append(or).append(")");
                args.addAll(kargs);
                if (lineOr.length() > 0) where.append(" OR ");
            }
            if (lineOr.length() > 0) {
                where.append("EXISTS (SELECT 1 FROM ").append(def.lineTable()).append(" x WHERE x.").append(g)
                        .append(" = t.").append(g).append(" AND ISNULL(x.asp_cancel,'N')<>'Y' AND (")
                        .append(lineOr).append("))");
                args.addAll(largs);
            }
            where.append(")");
        }
    }

    /**
     * 左栏「全部 / 已完成 / 未完成」页签的服务端过滤(2026-11-10,出货检验单 QC_PROC_INSP)。
     *
     * <p>用户原话:「出货功能检验中在左侧的列表中增加对应的页签实现已审核的完成单据和未完成的分开显示,
     * 增加在当前列表处的部分,不要修改其他页面的这个组件我先确认查看」。所以只有
     * {@link #STATUS_TAB_PANELS} 里登记的面板认这个键,其余面板的左栏一律照旧。
     *
     * <p>为什么必须在服务端过滤:左栏单据列表是**后端分页**(50 条/页,合计 400+ 单),前端手里只有
     * 当前页那一屏。在页面上再 filter 一遍,得出的只是「当前页里的已完成」——换页就变数,
     * 「共 N 条」和点进去能看到的单据对不上。所以只认 condition 里的页签名,在这里翻成 WHERE 片段,
     * 与其它条件一起进 COUNT 和分页 SQL(前端只负责传当前页签)。
     *
     * <p><b>done 的判据必须与 {@link #docStatus(Map)} 逐条对齐</b>(列表行上显示的「单据状态」就是它算的),
     * 否则会出现「页签说已完成、行上却显示草稿」。映射:
     * <ul>
     *   <li>已作废({@code canceled='Y'})/ 已中止({@code stopped='Y'} 或 {@code erp_close_state='H'})/
     *       删除申请中({@code deleting='Y'})⇒ **都不算完成**(先排除);这类异常终态落在「未完成」,
     *       因为业务上确实没做完 —— 已作废的单据本来也已被 queryDocs 开头那条 canceled 过滤排除,
     *       这里再排除一次是为了与 docStatus 的优先级保持同一口径,不依赖外层。</li>
     *   <li>已审核({@code shr} 非空,含下级状态) / 已归档({@code archived='Y'}) /
     *       已生效({@code effective='Y'}) / 已完成({@code erp_close_state='S'},金蝶自动关单)
     *       ⇒ 算完成(docStatus 里这几种都排在「已审核」之上或等于,即都过了审核)。</li>
     * </ul>
     *
     * <p>todo = {@code NOT done}(补集):这样 done + todo 恒等于「全部」,任何单据都不会在两个页签里
     * 凭空消失或重复 —— 包括 yj_doc_status 里**没有状态行**的老单据(列表上显示「草稿」)。
     * 将来 docStatus 多出新的"未完成"状态,兜底也自动落进 todo,不必回来改两处。
     *
     * <p>闸门(静默 return,不抛错):condition 为空 / 面板不在 {@link #STATUS_TAB_PANELS} /
     * 值为空或 {@code all} / 值不是 {@code done|todo}。认不出的值一律当「全部」,不猜。
     *
     * <p>⚠ 与 {@link #docStatus(Map)} **必须同改**(同 ButtonService.docStatusOf 那条规矩):
     * docStatus 增删状态或调整优先级,这里跟着改,否则页签与行上的状态文字会对不上。
     */
    private void appendStatusTabFilter(PanelRegistry.PanelDef def, Map<String, Object> condition,
                                       StringBuilder where, List<Object> args, String g) {
        if (condition == null || def == null) return;
        Object raw = condition.get(STATUS_TAB_KEY);
        String tab = raw == null ? "" : String.valueOf(raw).trim().toLowerCase(java.util.Locale.ROOT);
        // 订单类面板(采购订单/销售订单/供应商采购打印)走**另一套**口径,见 ORDER_TODO_PANELS:
        //   未完成 = 已审核 且 金蝶未关单;草稿/已完成/已中止只在「全部」里(本方法对它只认 todo)。
        if (ORDER_TODO_PANELS.contains(def.code())) {
            if (!"todo".equals(tab)) return;   // 空/all/认不出的值 ⇒ 不过滤(与"全部"同义)
            where.append(" AND EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ?"
                    + " AND s.doc_no = CAST(t.[").append(g).append("] AS nvarchar(100))"
                    + " AND ISNULL(s.canceled,'N') <> 'Y'"
                    + " AND ISNULL(s.stopped,'N') <> 'Y'"
                    + " AND ISNULL(s.erp_close_state,'') <> 'H'"
                    + " AND ISNULL(s.deleting,'N') <> 'Y'"
                    + " AND s.shr IS NOT NULL"
                    + " AND ISNULL(s.erp_close_state,'') <> 'S')");
            args.add(com.yinjia.mes.panel.PanelAliases.statusSource(def.code()));
            return;
        }
        // 第二道防线:没有登记页签的面板收到残留键也不能被静默过滤(见 STATUS_TAB_PANELS 注释)
        if (!STATUS_TAB_PANELS.contains(def.code())) return;
        if (tab.isEmpty() || "all".equals(tab)) return;            // 全部 = 不加任何条件
        if (!"done".equals(tab) && !"todo".equals(tab)) return;    // 认不出的值当「全部」,不猜
        if ("todo".equals(tab)) ProcessInspPlanGate.excludeExemptShells(def, where, args);
        // 与 docStatus() 同口径:异常终态(作废/中止/删除申请中)先排除,再认"过了审核/归档/生效/金蝶关单"。
        // CAST 统一为 nvarchar:组列类型与 doc_no 比较时不会隐式转换失败(同上面 canceled 过滤的写法)。
        String done = "EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ?"
                + " AND s.doc_no = CAST(t.[" + g + "] AS nvarchar(100))"
                + " AND ISNULL(s.canceled,'N') <> 'Y'"
                + " AND ISNULL(s.stopped,'N') <> 'Y'"
                + " AND ISNULL(s.erp_close_state,'') <> 'H'"
                + " AND ISNULL(s.deleting,'N') <> 'Y'"
                + " AND (s.shr IS NOT NULL OR ISNULL(s.archived,'N') = 'Y'"
                + " OR ISNULL(s.effective,'N') = 'Y' OR ISNULL(s.erp_close_state,'') = 'S'))";
        where.append("done".equals(tab) ? " AND " : " AND NOT ").append(done);
        // 副本面板(供应商采购打印之类)的状态行记在源面板名下,与 loadStatus / 归档区间过滤同一折算,
        // 见 PanelAliases —— 不折算的话副本面板的页签会恒为空。
        args.add(com.yinjia.mes.panel.PanelAliases.statusSource(def.code()));
    }

    /**
     * 左栏「日期范围」过滤(2026-12-07 用户口径,见 {@link #DATE_FROM_KEY}):把
     * {@code _dateFrom} / {@code _dateTo} 翻成头表「单据日期」的区间条件。
     *
     * <p>口径:
     * <ul>
     *   <li>**起止都含端点**:下界 {@code >= from},上界用 {@code < DATEADD(day,1,to)} ——
     *       单据日期是 {@code date} 列,写成 {@code <= to} 也对;用半开区间是为了将来列型变 datetime
     *       也不会把当天 00:00 之后的单漏掉。</li>
     *   <li>只对 {@link #DATE_RANGE_PANELS} 登记的面板认;其余面板收到残留键**静默忽略**
     *       (与 {@link #appendStatusTabFilter} 同一道防串味闸门)。</li>
     *   <li>值非法(不是 yyyy-MM-dd)或被请求的面板没有「单据日期」列 ⇒ 静默忽略,不把列表打挂。</li>
     *   <li>空串 = 该端不设边界(截止留空 = 至今,正是用户要的「2026-1-1 到现在」)。</li>
     * </ul>
     */
    private void appendDateRangeFilter(PanelRegistry.PanelDef def, Map<String, Object> condition,
                                       StringBuilder where, List<Object> args, String docTable) {
        if (condition == null || def == null) return;
        Object rawFrom = condition.get(DATE_FROM_KEY);
        Object rawTo = condition.get(DATE_TO_KEY);
        if (rawFrom == null && rawTo == null) return;
        if (!DATE_RANGE_PANELS.contains(def.code())) return;
        if (!tableHasColumn(docTable, "单据日期")) return;
        String from = isoDateOrEmpty(rawFrom);
        String to = isoDateOrEmpty(rawTo);
        if (!from.isEmpty()) {
            where.append(" AND t.[单据日期] >= ?");
            args.add(from);
        }
        if (!to.isEmpty()) {
            where.append(" AND t.[单据日期] < DATEADD(day, 1, ?)");
            args.add(to);
        }
    }

    /** yyyy-MM-dd 校验:合法则回原串,空/非法一律回空串(= 不设边界,不抛错) */
    private static String isoDateOrEmpty(Object raw) {
        String s = raw == null ? "" : String.valueOf(raw).trim();
        if (s.isEmpty()) return "";
        try {
            return java.time.LocalDate.parse(s).toString();
        } catch (RuntimeException e) {
            return "";
        }
    }
}
