package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 生产工单**创建 / 删除**时的过程检验单草稿联动(2026-12-03)。
 *
 * <h3>用户口径(2026-12-03 原话)</h3>
 * <blockquote>
 * ① 「修改当前出货检验(功能)和首件检验的自动生成时间,当创建这个工单时就出现这两个工单,
 *    只是当第一个工序完成后才会提示要去检验(在生产看板中)。」<br>
 * ② 「这个不是立刻带出,是需要实现根据当前的研发模块的关联单据才会带出,首件是根据烧结,
 *    而出货检验(功能)是根据出货检验是否存在对应的检验项目,是按照出货频率的 1pcs 执行……
 *    没用就不需要进行这个功能检验。」<br>
 * ③ 「就建单的时候带入吧,之后要创建自己手动新增吧」
 * </blockquote>
 *
 * <h3>职责边界</h3>
 * <ul>
 *   <li><b>判定 / 单头组装</b> 不在这里 —— 全在 {@link QcInspAutoService#buildForWorkOrder(long)}
 *       (判据 {@link ProcessInspPlanGate}:烧结工艺清单 / 出货检验计划 1PCS);</li>
 *   <li>本类只做**保存草稿**(复用 {@code ButtonService.save},与手工/自动出单同一条落库路径,
 *       单号/明细/状态口径完全一致)和**工单删除时的清理**;</li>
 *   <li>不写 {@code form_flow_link}:这两张单挂在**工单行**(工单号 + 工单行号)上,
 *       不是报工占用链 ⇒ 弃审报工不会级联作废它们(它们本来就不属于某一条报工)。</li>
 * </ul>
 *
 * <h3>调用方</h3>
 * <ul>
 *   <li>{@link WorkOrderCreateService#create}(新增生产工单 / 草稿提交);</li>
 *   <li>{@link QuickScheduleService#createFromOrderLine}(订单结转转工单);</li>
 *   <li>{@link WorkOrderSplitService#split}(切单子工单);</li>
 *   <li>{@link WorkOrderSplitService#splitRemainderForSchedule}(排产剩余自动切出的子工单,2026-12-04 补上);</li>
 *   <li>{@link WorkOrderDeleteService#delete} / {@link WorkOrderSplitService#unsplit}
 *       —— 删/撤回未投产工单时把这两张**草稿**一并软删(已审核/审批中的拒绝删除,防止孤儿已审单)。</li>
 * </ul>
 *
 * <p>全部调用都在建单/删单的**同一事务**里(Spring 默认加入外层事务):这两张单是工单的一部分,
 * 写失败就该随工单一起回滚,不能"工单建好了、检验单悄悄没了"。</p>
 */
@Service
public class WorkOrderInspDraftService {

    private static final Logger log = LoggerFactory.getLogger(WorkOrderInspDraftService.class);

    /** 建工单即出单的两张(顺序即生成顺序)。出货检验表观不在此列 —— 它仍随「进入末道工序」出。 */
    private static final List<String> CREATE_PANELS =
            List.of(QcInspAutoService.FIRST_PANEL, QcInspAutoService.PROC_PANEL);

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final ButtonService buttonService;
    private final QcInspAutoService qcInspAuto;

    public WorkOrderInspDraftService(JdbcTemplate jdbc, PanelRegistry registry,
                                     ButtonService buttonService, QcInspAutoService qcInspAuto) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.buttonService = buttonService;
        this.qcInspAuto = qcInspAuto;
    }

    /**
     * 建工单后调用:按工单行出「首件检验单 + 出货检验(功能)」草稿。
     *
     * @param plangRowId 工单行 id({@code plang.id})
     * @return 「面板代号 单号」清单(没出单 = 空);失败向上抛 → 与建单同事务回滚
     */
    public List<String> prepare(long plangRowId) {
        QcInspAutoService.Result r = qcInspAuto.buildForWorkOrder(plangRowId);
        if (r.empty()) {
            if (!r.reason().isBlank()) log.info("[建单出检验单] 工单行 id={} 不出单:{}", plangRowId, r.reason());
            return List.of();
        }
        List<String> nos = new ArrayList<>();
        for (QcInspAutoService.Draft d : r.drafts()) {
            String table = registry.panel(d.panelCode()).headTable();
            Map<String, Object> saved = buttonService.save(registry.panel(d.panelCode()), d.head(), false);
            String no = str(saved.get("编号"));
            // 检验员/编制格留空(2026-12-03):ButtonService.defaultQcInspector 保存时会把**当前登录人**
            //   填进「检验员」,但建工单的人是计划/业务,不是做检验的人 —— 预建草稿的签名格必须是空的,
            //   等品质打开草稿时由前端带出(见 core/qc/qcInspector.js「空值才带出」)、保存时再落库。
            //   只清本方法刚建出的这一张(单号唯一),不动任何历史单。
            jdbc.update("UPDATE dbo." + table + " SET 检验员=NULL WHERE 单据编号=?", no);
            nos.add(d.panelCode() + " " + no);
            log.info("[建单出检验单] 工单 {} #{} ⇒ 生成 {} {} 草稿",
                    str(d.head().get("工单号")), str(d.head().get("工单行号")), d.panelCode(), no);
        }
        return nos;
    }

    /**
     * 工单行上这两张检验单里**已审核 / 审批中**的(有就不能删工单、不能撤回切单)。
     *
     * @return 挡路清单:「首件检验单 SJ-…(已审核)」;空 = 可以删
     */
    public List<String> blockAudited(String wo, int xc) {
        List<String> out = new ArrayList<>();
        for (Map<String, Object> d : liveDocs(wo, xc)) {
            String st = str(d.get("单据状态"));
            if ("已审核".equals(st) || "审批中".equals(st)) {
                out.add(displayNameOf(str(d.get("面板"))) + " " + str(d.get("单据编号")) + "(" + st + ")");
            }
        }
        return out;
    }

    /**
     * 删除工单行 / 撤回切单时调用:把这两张**存活草稿**软删(已审核/审批中的不动 —— 调用方先用
     * {@link #blockAudited} 挡住)。
     *
     * @return 实际作废张数
     */
    public int cancelDrafts(String wo, int xc, String user) {
        List<String> nos = new ArrayList<>();
        for (Map<String, Object> d : liveDocs(wo, xc)) {
            String st = str(d.get("单据状态"));
            if ("已审核".equals(st) || st.startsWith("审批")) continue;
            nos.add(str(d.get("单据编号")));
            jdbc.update("UPDATE dbo." + str(d.get("表")) + " SET asp_cancel='Y', asp_user2=?, asp_time2=GETDATE()"
                    + " WHERE 单据编号=?", user, str(d.get("单据编号")));
        }
        if (!nos.isEmpty()) log.info("[删除工单] {} #{} 作废预建检验单草稿 {} 张:{}", wo, xc, nos.size(), nos);
        return nos.size();
    }

    /** 工单行上两张单的存活行(单据状态走 yj_doc_status,与面板列表同一口径) */
    private List<Map<String, Object>> liveDocs(String wo, int xc) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String panel : CREATE_PANELS) {
            String table = registry.panel(panel).headTable();
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT h.单据编号, CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'"
                            + "      WHEN ISNULL(s.stopped,'N')='Y' THEN N'已中止'"
                            + "      WHEN ISNULL(s.pending,'N')='Y' THEN N'审批中'"
                            + "      WHEN s.shr IS NOT NULL THEN N'已审核' ELSE N'草稿' END AS 单据状态"
                            + " FROM dbo." + table + " h"
                            + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.单据编号"
                            + " WHERE h.工单号=? AND ISNULL(h.工单行号,0)=? AND ISNULL(h.asp_cancel,'N')<>'Y'"
                            + " ORDER BY h.id", panel, wo, xc)) {
                Map<String, Object> one = new LinkedHashMap<>(r);
                one.put("面板", panel);
                one.put("表", table);
                out.add(one);
            }
        }
        return out;
    }

    /** 面板代号 → 给人看的名字(只用于删除守卫的提示语;面板名以 yj_panel 为准,这里只兜底两张) */
    private static String displayNameOf(String panel) {
        return switch (panel) {
            case QcInspAutoService.FIRST_PANEL -> "首件检验单";
            case QcInspAutoService.PROC_PANEL -> "出货检验（功能）";
            default -> panel;
        };
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }
}
