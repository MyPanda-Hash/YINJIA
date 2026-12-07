package com.yinjia.mes.service;

import java.util.Locale;
import java.util.Set;

/**
 * 左栏「未处理优先」排序的**补充能力位**(2026-12-07)。
 *
 * <p>背景(用户口径,原话):「送料暂收单没有时间和未处理的选项」——左栏「送料暂收单选择」右上角
 * 少了那个下拉(选项 = {@code 时间倒序} / {@code 未处理优先},见 {@code business/railSort.js})。
 *
 * <p>为什么它天然会漏:2026-12-03 那条口径把能力位定成「单据表上确有 {@code 是否已转ERP} 列」
 * (见 {@code PanelConfigService#hasErpFlagColumn}),因为「未处理 = 不是已审核 **或** 未转ERP」。
 * 送料暂收单(QC_RECV)是**仓储收货单**,前端与采购入库单同款(左栏列、勾选批量生单都一样),
 * 但它只是**暂收**、并不参与转ERP(转ERP 是下游采购入库单的事)⇒ 表上没有这一列 ⇒ 下拉被判掉。</p>
 *
 * <p>故这里给「没有转ERP列、但确实要这个下拉」的单据一个**显式登记位**(与
 * {@code PanelAliases} / {@code railStatusTabs} 同一条「按面板登记」的规矩):
 * 登记面板的「未处理」只按**未审核**算(没有 ERP 这一维),SQL 见 {@code QueryService#queryDocs}。
 * 以后哪张单同样是「同款前端、但不转ERP」,往这里加一个面板码即可 ——
 * 前端不用动(它只认后端下发的 {@code metadata.pendingSort})。</p>
 */
public final class PanelPendingSort {

    /** 登记面板:无「是否已转ERP」列,但仍要出「时间倒序 / 未处理优先」下拉。 */
    private static final Set<String> EXTRA = Set.of("QC_RECV");

    private PanelPendingSort() {
    }

    /** 该面板是否在这份补充登记里(空/未知面板恒 false;大小写不敏感,面板码按大写比较)。 */
    public static boolean extra(String panelCode) {
        if (panelCode == null) return false;
        String code = panelCode.trim().toUpperCase(Locale.ROOT);
        return !code.isEmpty() && EXTRA.contains(code);
    }

    /** 补充登记的面板码(只读,给自检/探针用) */
    public static Set<String> extraPanels() {
        return EXTRA;
    }
}
