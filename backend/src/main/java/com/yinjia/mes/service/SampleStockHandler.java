package com.yinjia.mes.service;

import com.yinjia.mes.panel.PanelActionContext;
import com.yinjia.mes.panel.PanelActionHandler;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** 外部样品单整单生成库存草稿。审批、批号、取号和删除释放占用均沿用目标单据流程。 */
@Service
public class SampleStockHandler implements PanelActionHandler {
    public static final java.util.Set<String> PANELS = java.util.Set.of("RD_SAMPLE_EXT", "RD_SAMPLE_ND");
    private static final Map<String, String> ACTIONS = Map.of(
            "生成产成品入库单", "FINISH_IN", "生成销售出库单", "SALE_OUT");
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final PanelPermissionService permissions;
    private final QueryService query;
    private final ButtonService buttons;
    private final VoucherFlowService flow;

    public SampleStockHandler(JdbcTemplate jdbc, PanelRegistry registry, PanelPermissionService permissions,
                              QueryService query, ButtonService buttons, VoucherFlowService flow) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.permissions = permissions;
        this.query = query;
        this.buttons = buttons;
        this.flow = flow;
    }

    @Override
    public boolean supports(String panelCode, String action) {
        return panelCode != null && PANELS.contains(panelCode) && action != null && ACTIONS.containsKey(action);
    }

    @Override
    @Transactional
    public Map<String, Object> handle(PanelActionContext context) {
        if (!supports(context.panelCode(), context.action())) throw new IllegalArgumentException("样品生单权限无效");
        String panel = context.panelCode();
        String target = ACTIONS.get(context.action());
        // 停用账号即使仍持有旧会话也不能生单。内部调用同样按当前角色重新校验两个独立动作。
        if (jdbc.queryForObject("SELECT COUNT(*) FROM yj_user WHERE username=? AND enabled='1'",
                Integer.class, context.userName()) != 1)
            throw new AccessDeniedException("未获此样品生单权限");
        permissions.requireButton(panel, context.action());
        permissions.requireAnyPerm(panel, "可见", "view");
        permissions.requireAnyPerm(target, "可见", "view");
        permissions.requireAnyPerm(target, "新增保存", "add");

        // 仅采信单号。锁住单头和状态，再按当前账号的本人/view_all 范围回读已保存的头行。
        String no = text(context.formData() == null ? null : context.formData().get("编号"));
        if (no.isEmpty()) throw new IllegalArgumentException("缺少单据编号");
        var def = registry.panel(panel);
        var locked = jdbc.queryForList("SELECT h.[" + def.groupCol() + "] FROM " + def.headTable()
                + " h WITH (UPDLOCK,HOLDLOCK) JOIN yj_doc_status s WITH (UPDLOCK,HOLDLOCK)"
                + " ON s.panel_code=? AND s.doc_no=h.[" + def.groupCol() + "]"
                + " WHERE h.[" + def.groupCol() + "]=? AND ISNULL(h.asp_cancel,'N')<>'Y'", String.class, panel, no);
        if (locked.size() != 1) throw new IllegalArgumentException("未找到该单据（可能已作废或没有查看权限）");
        no = locked.getFirst();
        var source = query.loadOneDoc(def, no);
        Object state = buttons.docStatus(panel, no).get("status");
        if (!"已审核".equals(state) && !"已归档".equals(state))
            throw new IllegalStateException("样品单通过审核后才能生单");

        // 同一方向有有效关联时只打开原单，绝不覆盖仓库人员已补录的物料、仓库或批次。
        var existing = jdbc.queryForList("""
                SELECT DISTINCT target_form_no FROM form_flow_link
                WHERE source_panel_code=? AND source_form_no=? AND target_panel_code=? AND link_status='ACTIVE'
                """, String.class, panel, no, target);
        if (!existing.isEmpty()) return result(target, existing.getFirst(), true);

        boolean receipt = "FINISH_IN".equals(target);
        var form = new LinkedHashMap<String, Object>();
        form.put("单据日期", LocalDate.now().toString());
        form.put("业务类型", receipt ? "产成品入库" : "普通销售");
        form.put("匹配来源单号", no);
        if (receipt) {
            form.put("备注", def.name() + " " + no);
        } else {
            form.put("来源单据", def.name());
            form.put("来源单号", no);
            String customer = text(source.get("客户名称"));
            form.put("客户", customer);
            form.put("结算客户", customer);
            if (!customer.isEmpty()) {
                // 申请单允许手填未建档客户。同名档案无法唯一对应时留待出库人员选择。
                var codes = jdbc.queryForList("""
                        SELECT DISTINCT TOP (2) dm FROM dm_kh
                        WHERE mc=? AND ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(dm,'')<>''
                        """, String.class, customer);
                if (codes.size() == 1) form.put("客户编码", codes.getFirst());
            }
        }
        form.put("detail", Map.of("items", lines(no, source, receipt)));
        var saved = buttons.save(registry.panel(target), form, false);
        String newNo = text(saved.get("编号"));
        if (newNo.isEmpty()) throw new IllegalStateException("生单失败");
        flow.link(panel, no, "items", target, newNo, "items", 0, "");
        return result(target, newNo, false);
    }

    private Map<String, Object> result(String target, String no, boolean existing) {
        return Map.of("gotoPanel", target, "编号", no, "已存在", existing,
                "单据状态", buttons.docStatus(target, no).get("status"));
    }

    private static String specification(Map<?, ?> sample) {
        String spec = text(sample.get("产品整体规格"));
        return spec.isEmpty() ? text(sample.get("炭棒规格")) : spec;
    }

    static List<Map<String, Object>> lines(String no, Map<String, Object> source, boolean receipt) {
        if (!(source.get("detail") instanceof Map<?, ?> detail)
                || !(detail.get("items") instanceof List<?> items) || items.isEmpty())
            throw new IllegalStateException("样品单没有明细，无法生单");
        // 按已审源单的完整规格排序分号，避免两次转单读取顺序不同或规格显示截断导致串码。
        var codes = new TreeMap<String, String>();
        for (var item : items) {
            if (!(item instanceof Map<?, ?> sample)) throw new IllegalArgumentException("样品单没有明细，无法生单");
            codes.put(specification(sample), no);
        }
        if (codes.size() > 1) {
            int index = 1;
            for (var entry : codes.entrySet())
                entry.setValue(no + String.format(Locale.ROOT, "-%02d", index++));
        }
        var rows = new ArrayList<Map<String, Object>>();
        for (var item : items) {
            var sample = (Map<?, ?>) item;
            String spec = specification(sample);
            BigDecimal qty = quantity(text(sample.get("样品数量")), rows.size() + 1);
            var row = new LinkedHashMap<String, Object>();
            // 非开发样品优先沿用已有产品档案，缺码时与开发样品共用规格分号。
            row.put(receipt ? "序号" : "行号", rows.size() + 1);
            String code = text(sample.get("产品编码"));
            row.put(receipt ? "产品编码" : "存货编码", code.isEmpty() ? codes.get(spec) : code);
            row.put(receipt ? "产品名称" : "存货名称", text(sample.get("产品名称")));
            row.put("计量单位", "");
            row.put("仓库", "");
            String carbon = text(sample.get("炭棒规格"));
            // 样品规格可写 500 字，库存规格仅 200 字。超长时明确标出省略，完整内容仍可按来源单号查阅。
            if (!spec.isEmpty()) row.put("规格型号", spec.length() <= 200 ? spec :
                    spec.substring(0, Character.isHighSurrogate(spec.charAt(198)) ? 198 : 199) + "…");
            if (receipt) {
                row.put("生产数量", qty);
                row.put("实收数量", qty);
                if (!carbon.isEmpty() && !carbon.equals(spec)) row.put("备注", carbon);
            } else {
                row.put("数量", qty);
            }
            rows.add(row);
        }
        return rows;
    }

    private static BigDecimal quantity(String raw, int line) {
        // 样品数量是自由文本，目标列 decimal(18,4)，占用表 decimal(18,6)。按两者共同精度校验。
        if (raw.matches("[0-9]+(?:\\.[0-9]+)?")) {
            var value = new BigDecimal(raw).stripTrailingZeros();
            if (value.signum() > 0 && value.scale() <= 4 && value.precision() - value.scale() <= 12)
                return value.setScale(4, RoundingMode.UNNECESSARY);
        }
        throw new IllegalArgumentException("第 " + line + " 行样品数量须为正数，最多十二位整数、四位小数");
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }
}
