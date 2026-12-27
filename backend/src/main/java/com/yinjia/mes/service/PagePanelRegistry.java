package com.yinjia.mes.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 页面级虚拟面板注册表(2026-10-16)。
 *
 * <p>背景:订单结转 / 快速排产 / 工单排产 三个看板页面**没有 yj_panel 行**(它们不是单据面板,
 * 数据来自 plang、plang_pc、bl_so_order 等既有表),而组织架构 →「角色与面板权限」矩阵
 * ({@code SysAdminController.rolePanels})只列 {@code PanelRegistry.all()} = yj_panel 的面板
 * ⇒ 这三个页面**在权限界面里根本没得勾**;生产工单列表页同样没挂面板码。
 * 后果:四条菜单项在 {@code menus.js} 里没有 panelCode,而 {@code filterMenuTree} 对
 * 「无 panelCode 的叶子」一律放行 ⇒ 任何登录账号都能看到并进入这四个页面;
 * 后端原先只是"借" SO_ORDER / MANU_ORDER 的权限当闸门(2026-10-28 MANU_ORDER 已下架,生产域改挂本表页面码),且 {@code /px/workOrderList} 列表接口
 * 此前**完全没有校验**(登录即可读全部工单/客户/数量)。
 *
 * <p>做法沿用既有先例「虚拟面板 DASHBOARD(我的桌面)」:
 * <ul>
 *   <li>**不往 yj_panel 插行** —— 空面板(无表、无字段)会污染报表/选单/字段配置等
 *       {@code registry.all()} 的下游;</li>
 *   <li>矩阵条目由 {@code SysAdminController} 直接注入,授权照旧落 {@code yj_role_panel}
 *       (该表无外键,按 panel_code 存字符串);</li>
 *   <li>服务端闸门 = {@link PanelPermissionService#requirePanelView}/{@code requireButton},
 *       按本表的 perms 词表判定(与真实面板同一套机制)。</li>
 * </ul>
 *
 * <p>动作集**按页面特性裁剪**(用户口径 2026-10-16「针对当前页面的特性进行编写实现」):
 * 只出该页真实存在的动作,不套用通用 12 项 —— 否则会出现「审核」「调价」这类页面上根本没有的格子。
 */
public final class PagePanelRegistry {

    /** 页面面板定义:编码 / 中文名(与菜单标题一致,译名走 yj_translation 与前端 i18n)/ 导航一级模块 / 动作集 */
    public record PagePanelDef(String code, String name, String module, String[][] actions) { }

    /** 订单结转·发单工作台:待结转行 → 转工单;交期可就地改;全部只读查询 */
    public static final String ORDER_CONVERT = "ORDER_CONVERT";
    /** 快速排产:待排产池 → 排入产线(含工序路线排线)/ 撤销排产回池 */
    public static final String SCHEDULE_BOARD = "SCHEDULE_BOARD";
    /** 工单排产:产线骨架看板 → 调拨/撤回调拨/取消结案/打印生产任务单 */
    public static final String WORK_ORDER_BOARD = "WORK_ORDER_BOARD";
    /**
     * 生产工单(列表页):工单查询 + 结案/切单/打印/导出,并可原地弹出快速排产排入。
     *
     * <p>2026-11-05 用户口径「把当前这个转领料单的按钮删除,记得把权限设置中的也去除掉,
     * 不需要删除当前的工单和领料的实现」⇒ 动作集里去掉 {@code picking} 词,
     * 组织架构「角色与面板权限」矩阵随之不再出现「转领料单」列;
     * **后端实现不动**:{@code WorkOrderListController.toPicking} / {@code WorkOrderPickingService}
     * 仍在,端点闸门仍认 picking 词(见 {@code PanelPermissionService} 的保留说明)。
     */
    public static final String WORK_ORDER_LIST = "WORK_ORDER_LIST";
    /**
     * 生产工序进度看板(2026-11-08,用户口径「生产工单进度需要做一个看板,方便直观查看工单各工序进度」):
     * 一行 = 一张工单行(工单号+工单行号),按工艺路线显示各道工序的进度环/进度链,
     * 点行跳「生产工单」并定位该工单。数据来自 plang/scjl/bs_route/wo_process_line,现算;
     * 页面 = {@code views/modules/plan/WorkOrderProgressBoard.vue},**不是** yj_panel 单据面板
     * ⇒ 页面级虚拟面板,授权落 {@code yj_role_panel};本页只读,动作只有 view/query。
     */
    public static final String WORK_ORDER_PROGRESS = "WORK_ORDER_PROGRESS";
    /**
     * 来料品质流程监控(2026-11-12 建为「品质流程监控」,2026-11-20 用户口径改名 —— 本页只管**来料**这条
     * 采购支线,叫「品质流程监控」会让人以为覆盖全部品质流程;面板码 QC_FLOW 不变)。
     * 用户口径「流程监控:从送料->检验单->入库。为品质做一个流程监控的面版,
     * 可以知道每个单据的状态,和跳转,如果没有对应面版的权限就无法跳转过去……主要要显示物料批号和物料编码」)。
     *
     * <p>一行 = 送料暂收单的一条物料行(= 一个来料批次),右侧按「送料 → 检验 → 入库」显示
     * 单号 + 单据状态 + 日期,其中「检验」一格里**来料检验单与检验数据记录两单并列**
     * (2026-11-20 用户口径:采购入库要两单都审核完成);点节点跳对应面板并定位该单
     * (**没有该面板查看权时只提示、不跳**)。
     * 取数口径见 {@link QcFlowService}(状态真源 {@code yj_doc_status},入库三级关联,免检批次跳过检验)。
     *
     * <p>页面 = {@code views/modules/qc/QcFlowMonitor.vue},**不是** yj_panel 单据面板 ⇒ 页面级虚拟面板,
     * 授权落 {@code yj_role_panel};本页只读,动作只有 view/query。
     */
    public static final String QC_FLOW = "QC_FLOW";
    /**
     * 样品检验汇总表(2026-11-17,用户口径:「为当前的样品检验增加汇总表,能够查看到一天或者一周,
     *   送好多个样品,测试啥的总表。要按一个时间范围,去导出有多少人送了啥样品测试啥,安排检测工作。」)。
     *
     * <p>一行/一个视角回答三个问题:① 时间范围内**谁送了几单**(按送样人);
     * ② 每单**送了什么样品、要测哪些项目**(按委托单);③ 导出 Excel 拿去做检测排班。
     * 数据 = 检验委托单头 {@code qc_insp_commission_head} × 行 {@code qc_insp_commission_detail}
     * 现算(状态真源 {@code yj_doc_status},与 QC_FLOW/列表页同一口径),见 {@link InspSummaryService}。
     *
     * <p>页面 = {@code views/modules/qc/InspSummary.vue},**不是** yj_panel 单据面板
     * (它是"查询/汇总/导出"页,不承载单据)⇒ 页面级虚拟面板,授权落 {@code yj_role_panel};
     * 动作 = 可见 / 查询 / 导出(导出由后端 POI 生成「送检信息汇总表」,含 Excel 下拉数据验证;
     * 见 {@link InspSummaryService#export(java.util.Map)})。
     * 迁移:{@code tools/migrate-insp-summary-20261117.sql}(授权 + 面板名译名)。
     */
    public static final String INSP_SUMMARY = "INSP_SUMMARY";
    /**
     * 仪器使用汇总表(2026-11-20,用户口径:「为当前的试验仪器记录表创建一个汇总表,汇总表需要查看的内容
     *   如图1所示。汇总表实现可以参考样品检验汇总表」)。
     *
     * <p>一行 = 一条仪器使用记录(跨全部单据/仪器),列按用户表样:仪器名称/型号 | 日期 | 起止时间 |
     * 仪器状态 | 是否内校 | 项目名称/内容 | 数量 | 使用人 | 备注。
     * 取数 = {@code rd_instr_use_detail × rd_instr_use_head} 现算,见 {@link InstrSummaryService}。
     *
     * <p>页面 = {@code views/modules/rd/InstrSummary.vue},**不是** yj_panel 单据面板
     * ⇒ 页面级虚拟面板,授权落 {@code yj_role_panel};动作 = 可见 / 查询 / 导出
     * (导出由后端 POI 生成「实验室仪器使用记录表」,支持只导勾选行)。
     * 2026-11-19 曾做过仪器使用记录表面板内的「使用记录汇总」页签,同日用户口径「不要这个页签」
     * ⇒ 页签已撤除,改为本独立页面。
     * 迁移:{@code tools/migrate-instr-summary-page-20261120.sql}(授权 + 面板名译名)。
     */
    public static final String INSTR_SUMMARY = "INSTR_SUMMARY";
    /**
     * 设备使用汇总表(2026-12-10,用户口径:「为当前的设备使用增加汇总表,需要包含上述状态内容,
     *   再增加单据编号、单据日期、单据状态。菜单放在当前的实验使用记录表中。」)。
     *
     * <p>一行 = 一条设备使用记录(跨全部单据/设备),列按用户表样先补 单据编号 / 单据日期 / 单据状态,
     * 再列 设备名称 | 使用日期 | 测试项目 | 测试标准 | 使用工位 | 设备状态 | 使用人 | 备注 | 手机照片。
     * 取数 = {@code rd_equip_use_detail × rd_equip_use_head} 现算,状态真源 {@code yj_doc_status},
     * 见 {@link EquipSummaryService}。
     *
     * <p>页面 = {@code views/modules/rd/EquipSummary.vue},**不是** yj_panel 单据面板
     * ⇒ 页面级虚拟面板,授权落 {@code yj_role_panel};动作 = 可见 / 查询 / 导出
     * (导出由后端 POI 生成「实验室设备使用记录表」,支持只导勾选行)。
     * 迁移:{@code tools/migrate-equip-summary-page-20261210.sql}(授权 + 面板名译名)。
     */
    public static final String EQUIP_SUMMARY = "EQUIP_SUMMARY";
    /**
     * ERP 集成配置清单(2026-10-18):导入 / 转出两向 × 分类的接口、设备、字段映射统一配置页。
     * 数据源是三张配置表(erp_integ_api / _field / _device),**不是** yj_panel 单据面板,
     * 故同样按页面级虚拟面板登记 —— 授权落 yj_role_panel,页面菜单按 panelCode 显隐。
     * 动作只有两个:view(看配置)+ save(改配置);本页不含单据动作。
     */
    public static final String ERP_INTEG = "ERP_INTEG";
    /** 数采平台·IOT设备配置(2026-10-20) */
    public static final String DC_CONFIG = "DC_CONFIG";
    /** 数采平台·数据监控(2026-10-20) */
    public static final String DC_MONITOR = "DC_MONITOR";
    /** 数采平台·状态统计(2026-10-20) */
    public static final String DC_STATS = "DC_STATS";
    /**
     * ⚠ 2026-11-18:**已下架**。原「WMS管理 · 条码管理 → 扫码领料」页面级面板码。
     *
     * <p>用户口径:「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除」——
     * 页面、路由、菜单与后端取数端点一并撤除,本码连同
     * {@code WORK_ORDER_PICK} 的授权行由 {@code tools/migrate-mix-scan-20261118.sql} 清掉。
     * 常量不保留、{@link #ALL} 不再登记:留着只会让权限矩阵里出现一张点开 404 的空面板。
     */
    /**
     * 生产计划 → 生产领料(2026-10-20,用户口径「把他写成面版,这样我也可以选择在电脑端操作,
     * 名字叫生产领料在生产计划里面」)。
     *
     * <p>⚠ 2026-10-30:已迁到新一级目录「手机扫码」并改名 {@link #MOBILE_PICK}(重写)。
     * 本常量保留为**兼容别名** —— 既有 {@code yj_role_panel} 授权行、{@code yj_translation} 译名
     * 与老客户端都还按这个码来,不能直接删;{@link #byCode} 对别名回落到新定义,故权限矩阵里
     * 这行授权仍然有效,只是显示在新分组下。
     */
    public static final String PROD_PICK = "PROD_PICK";
    /**
     * 工序报工(2026-10-21):页面级虚拟面板,扫工单码报工。
     *
     * <p>⚠ 2026-10-30:已随「生产领料」一并迁到「手机扫码」一级目录,改名 {@link #MOBILE_REPORT}
     * (页面逻辑一行未改)。本常量同样保留为兼容别名。
     */
    public static final String PROD_REPORT = "PROD_REPORT";

    /** 仓库发料，保留既有页面编码和扫码、提交权限。 */
    public static final String MOBILE_PICK = "MOBILE_PICK";
    public static final String MOBILE_OTHER_PICK_CREATE = "MOBILE_OTHER_PICK_CREATE";
    public static final String MOBILE_OTHER_PICK = "MOBILE_OTHER_PICK";
    public static final String MOBILE_OTHER_RET = "MOBILE_OTHER_RET";
    public static final String MOBILE_MIX_CONFIRM = "MOBILE_MIX_CONFIRM";
    public static final String MOBILE_MIX_QUERY = "MOBILE_MIX_QUERY";
    public static final String MOBILE_FRAME_LABEL = "MOBILE_FRAME_LABEL";
    public static final String MOBILE_WO_BOM_SHEET = "MOBILE_WO_BOM_SHEET";
    public static final String MOBILE_LAB_SPIKE_WATER = "MOBILE_LAB_SPIKE_WATER";
    public static final String MOBILE_LAB_EQUIP_USE = "MOBILE_LAB_EQUIP_USE";
    public static final String MOBILE_LAB_INSTR_USE = "MOBILE_LAB_INSTR_USE";
    public static final String MOBILE_FIRST_INSP = "MOBILE_FIRST_INSP";
    public static final String MOBILE_LINE_PATROL = "MOBILE_LINE_PATROL";

    /** 生产领料申请，按工单行选择物料和请领数量。 */
    public static final String MOBILE_PICK_CREATE = "MOBILE_PICK_CREATE";

    /**
     * 手机扫码 · 工序报工(2026-10-30 从「生产计划」迁入;页面逻辑与 2026-10-21 版**完全一致**,
     * 只换了地址 {@code /panelx/list/MOBILE_REPORT} 与面板码)。
     * 提交走 {@code WO_REPORT} 报工单(保存+审核),工序进度/当前工序由既有审核钩子推进。
     */
    public static final String MOBILE_REPORT = "MOBILE_REPORT";

    /**
     * 手机扫码 · **扫码混料**(2026-11-18,新增;接替已下架的「工单扫码领料」)。
     *
     * <p>用户口径(原话):「在手机扫码里面加一个扫码混料的面版。逻辑:扫工单码,带出一级BOM
     * (就是物料清单,之前生产领料的是组装物料清单),逐项扫物料码,自动获取电子秤的数量
     * (我们系统已经有了(之前的工单扫码领料读的就是这个的数据)),提交保存一笔,全部扫完,
     * 整单保存。保存后自动打印,并且保留单据,重新扫码后进入可以补打印。」
     *
     * <p>数据侧:
     * <ul>
     *   <li>工单行 = {@code plang};</li>
     *   <li>用料 = **《物料清单》**({@code WLBOM} / 底表 {@code mate})—— 与生产领料读的
     *       《组装物料清单》({@code bs_asm_bom})**刻意不是同一份**;</li>
     *   <li>落库 = {@code wo_mixing_list}(「生产过程 → 混料记录」的底表,含 计划用量/实际用量/
     *       标记 N 保存前 Y 保存后/打印次数);</li>
     *   <li>秤值 = 数采平台 {@code /api/dc/monitor}。</li>
     * </ul>
     *
     * <p>动作:view/query(看工单与清单)、save(逐笔保存 + 整单保存)、print(保存后自动打印 + 补打印)。
     *
     * <p>🔴 2026-11-18 第四轮(用户口径「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始
     * 扫物料码,解锁对应的物料码,然后根据连接电子秤的取数,点击确认……全部物料确认完毕后,才可以提交。
     * 设计要和生产领料一致」)⇒ 页面拆成**与生产领料同构的两页**:
     * <ul>
     *   <li>{@code MobileMixScan.vue}(列表)= 生产领料的 {@code MobilePickList.vue}:
     *       查询单据 + 扫工单码定位 + 未完成({@code /px/mix/open})/ 已完成({@code /px/mix/docs})两组;</li>
     *   <li>{@code MobileMixDoc.vue}(明细)= 生产领料的 {@code MobilePickDoc.vue}:
     *       {@code /px/mix/task} 取抬头 + 明细,{@code /px/mix/scanMaterial} **只解锁**,
     *       秤值进数量框后点「确认」才 {@code /px/mix/scan} 写入,{@code /px/mix/save} 提交并自动打印。</li>
     * </ul>
     * 权限词不变(view/query/save/print),授权行不必重刷。
     */
    public static final String MIX_SCAN = "MIX_SCAN";

    /**
     * 手机扫码 · **生产退料**(2026-11-18 从「生产领料」独立出来的页面)。
     *
     * <p>用户口径:「我还想生产退料独立出来,就是已经领料且审核的领料单据,来扫码退料。
     * 其实就是独立出来一个面版,让生产领料不用负责那么多功能,操作也方便。」
     *
     * <p>页面 = {@code views/mobile/MobileReturnList.vue},数据来自
     * {@code GET /px/mobilePick/returnables}(已完成 + 生产领料单已审核的领料单);
     * 退料动作仍复用 {@code /returnScan} 与 {@code /submitReturn}(生成生产退料单 MATERIAL_RET)。
     * 不是 yj_panel 单据面板 ⇒ 页面级虚拟面板,授权落 {@code yj_role_panel}
     * (migrate-pick-two-docs-20261116.sql 已给全部角色授 view,query,pick)。
     */
    public static final String MOBILE_RETURN = "MOBILE_RETURN";
    public static final String MOBILE_RECEIPT = "MOBILE_RECEIPT";

    /**
     * 手机扫码 · **半成品打印**(2026-12-05,新增)。
     *
     * <p>用户口径(原话):「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印
     * 对应单据的界面。也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」
     *
     * <p>页面 = {@code views/mobile/MobileSemiPrint.vue}(未打印单据列表 / 扫码定位)+
     * {@code views/mobile/MobileSemiPrintDoc.vue}(单据内称重 → 打标签)。
     *
     * <p>数据侧:
     * <ul>
     *   <li><b>单据身份 = 混料单号</b>({@code wo_mixing_list.单据编号} PL…),不另发单号
     *       —— 用户口径「根据混料单据号保存」;</li>
     *   <li>落库 = {@code wo_semi_print}({@code tools/migrate-semi-print-pick-selfmade-photo-20261205.sql}):
     *       **一行 = 这一锅的成品(只有一件)= 一次称重 = 一张标签**(2026-12-07 用户口径);</li>
     *   <li>标签二维码 = {@code 存货编码|批次号}(与现役半成品条码同构)⇒ 「半成品领料」直接扫得动。</li>
     * </ul>
     *
     * <p>动作:view/query(看未打印单与单据明细)、weigh(成品称重提交/重新过秤撤回)、
     * print(打标签并累加该件打印次数)。
     */
    public static final String SEMI_PRINT = "SEMI_PRINT";
    public static final String FINISH_LABEL = "FINISH_LABEL";

    /**
     * 手机扫码 · **半成品领料**(2026-12-05,新增)。
     *
     * <p>用户口径(原话):「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。
     * 只要扫码对应的二维码,就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的
     * 记录表在电脑端。」
     *
     * <p>页面 = {@code views/mobile/MobileSemiPick.vue}(扫半成品标签 → 攒清单 → 提交领走);
     * 电脑端记录表 = {@code yj_panel} 的 {@code SEMI_PICK_LIST}(只读报表,直连 {@code wo_semi_pick})。
     *
     * <p>口径:
     * <ul>
     *   <li>**不做库存过账** —— 半成品仓实际不入库,本模块只留痕(用户原话);</li>
     *   <li>落库 = {@code wo_semi_pick},一行 = 领走一件,单号 {@code BL + yyMMdd + 4} 位流水;</li>
     *   <li>扫到的码优先匹配 {@code wo_semi_print} 里**还没被领走**的那一件(把重量/混料单号带过来),
     *       匹配不到也**不拦**(记录 still 有效),只标「未匹配标签」。</li>
     * </ul>
     *
     * <p>动作:view/query、pick(扫码领走)。
     */
    public static final String SEMI_PICK = "SEMI_PICK";

    /**
     * 手机扫码 · **自制料制程拍照**(2026-12-17 补登记为独立页面码)。
     *
     * <p>背景:这一页原来复用 {@code RD_SELFMADE} 的权限,导致组织架构 →
     * 「角色与面板权限 → 手机扫码」里**没有这一项**(只在「研发管理」里出现 RD_SELFMADE),
     * 与手机端「手机扫码 → 自制料制程拍照」的入口对不上。用户口径(2026-12-17):
     * 「手机扫码的面板和我们的功能对不上,没有自制料制程拍照这一个」。
     *
     * <p>数据仍是电脑端同一张单({@code RD_SELFMADE} / {@code rd_selfmade_head|detail}),
     * 照片仍挂在 RD_SELFMADE 的明细附件上;本码只作为**手机拍照入口**的独立授权
     * (visible/query),与电脑端制程记录录入权限分开授。授权行落 {@code yj_role_panel},
     * 迁移:{@code tools/migrate-mobile-selfmade-photo-perm-20261217.sql}。
     */
    public static final String MOBILE_SELFMADE_PHOTO = "MOBILE_SELFMADE_PHOTO";

    /**
     * 手机扫码 · 自动打印(2026-10-30)。
     *
     * <p>用户口径:「(打印)要单独配一个自动打印的面版(这个面版是电脑上的)。只要这个面版配置参数
     * 并且设置成打开,然后在手机打印的时候就可以关联这个打开了面版参数的电脑,
     * 这台电脑连接的打印机就会自动打印」。
     *
     * <p>形态:**电脑上打开的一页**,选打印机 + 打开「自动打印」开关后页面常驻轮询打印队列,
     * 收到手机端发来的工单二维码就静默出纸。所以它是一张**页面级虚拟面板**,数据不进库
     * (配置按浏览器 localStorage 绑本机 —— 每台电脑设置自己那台打印机,一个账号可能登录多台电脑,
     * **不能**按登录账号存)。
     *
     * <p>真正的静默出纸靠本地打印代理(见 {@code tools/printing/print-agent.ps1}):
     * 浏览器标准 {@code window.print()} 一定会弹对话框,只有代理调系统打印才能零点击。
     */
    public static final String PRINT_STATION = "PRINT_STATION";
    /**
     * 供应商采购打印(2026-10-24,用户口径「采购管理里面多增加俩个面版,一个是供应商采购打印面版…
     * 供应商可以通过这个面版来查看和打印数据。没有别的权限」)。
     *
     * <p>供应商登录后**唯一**能打开的页面:只读列表(bd_pu_order 头行,服务端强制
     * {@code 供应商编码 = 当前供应商}) + 银嘉采购订单纸质单打印。
     * 数据接口在 {@code /api/supplier/portal/*}({@link SupplierPortalService}),
     * 真正的闸门是 {@code SupplierPortalGuardFilter}(供应商会话的 /api 请求只放行这几条)。
     *
     * <p>⚠ 2026-10-25:界面入口已改为**独立面板** {@code SUPPLIER_PU_ORDER}(采购订单的只读元数据副本,
     * 见 PanelAliases),本条保留只为兼容既有授权行与译名。
     */
    public static final String SUPPLIER_PRINT = "SUPPLIER_PRINT";
    /**
     * 供应商权限配置(2026-10-24):采购管理下维护"哪个供应商账号能登录、绑定哪个供应商编码"。
     * **管理员 ∪ 组织架构授权「配置供应商账号」的账号**(2026-10-25 起不再管理员专属)。
     */
    public static final String SUPPLIER_ACCOUNT = "SUPPLIER_ACCOUNT";
    /**
     * ⚠ 2026-11-18:**已下架**,由 {@link #MIX_SCAN}(扫码混料)接替。
     *
     * <p>原「WMS管理 · 条码管理 → 工单扫码领料」(2026-10-21):扫工单码 → 按《物料清单》列出该领的料
     * → 逐项扫物料码 → 抓台车电子秤 → 整单生成生产领料单。用户 2026-11-18 口径把它与
     * 扫码领料/扫码领料记录一起删除,改在「手机扫码」下做**扫码混料**(落混料记录而非生产领料单,
     * 并交付自动打印/补打印)。授权行由 {@code tools/migrate-mix-scan-20261118.sql} 清理。
     */
    /**
     * 研发管理·项目管理 → 项目流程管控(2026-10-20 用户口径):
     * 按立项申请单号查这条项目在「立项申请 → 定级分发 → 责任人确认 → 实施计划 → 审批归档 → 进度查询」
     * 里走到哪一步、卡在谁手上。Vue 页面,数据现算(rd_approval/rd_plan/yj_doc_status/yj_form_approval),
     * **不是** yj_panel 单据面板 ⇒ 按页面级虚拟面板登记,授权落 yj_role_panel。
     */
    public static final String PROJECT_FLOW = "PROJECT_FLOW";
    /**
     * 工序流程追踪卡(2026-10-29,用户口述《新建 DOCX 文档 (2).docx》「生产相关」):
     * 日期大批次下挂小批次(一张卡=一个小批次=一个工单行),每道工序挂现场照片(电脑选图/手机拍照),
     * 卡的工序行**挂载到工序台账与已审核报工**(完成量/完成时间取 scjl 现算),按卡追溯。
     *
     * <p>数据 = {@code wo_proc_card_head} / {@code wo_proc_card_detail} + 照片复用 {@code yj_attachment};
     * 页面是专用 Vue(`views/modules/plan/ProcFlowCard.vue`),**不是 yj_panel 单据面板** ⇒
     * 按页面级虚拟面板登记:授权落 {@code yj_role_panel},菜单按 panelCode 显隐,后端闸门走本表动作词。
     * 动作集按页面真实能力裁剪(录入照片/确认完成是写动作;查询/列表/批次追溯只读)。
     */
    public static final String PROC_FLOW_CARD = "PROC_FLOW_CARD";

    /**
     * 工单物料表(2026-12-11,新增)—— 一个工单行出两张 **A4 纵向** 物料表:
     * 「组装物料表」= 该产品在页面显示的直属组装用料;「混料物料表」= `**TB` 半成品的《混料物料清单》。
     *
     * <p>方案:`docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md`;
     * 实现契约:`docs/development/工单物料表扫码与打印-20261211.md`。
     *
     * 生产工单弹窗和独立页共用查看权限，print 控制电脑本机打印。
     */
    public static final String WO_BOM_SHEET = "WO_BOM_SHEET";

    private static final String[][] WO_BOM_SHEET_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"print", "打印"},
            {"export", "导出"},
    };

    private static final String[][] ORDER_CONVERT_ACTIONS = {
            {"view",    "可见"},
            {"query",   "查询"},
            {"date",    "修改交期"},
            {"convert", "转工单"},
    };

    private static final String[][] SCHEDULE_BOARD_ACTIONS = {
            {"view",     "可见"},
            {"query",    "查询"},
            {"assign",   "排产"},
            {"unassign", "撤销排产"},
    };

    private static final String[][] WORK_ORDER_BOARD_ACTIONS = {
            {"view",     "可见"},
            {"query",    "查询"},
            {"transfer", "调拨"},
            {"revoke",   "撤回调拨"},
            {"unclose",  "取消结案"},
            {"print",    "打印"},
            // 2026-10-29:表格内「日排产」日期列(计划可填)—— 与生产工单页同一动作词
            {"dayplan",  "日排产"},
    };

    private static final String[][] WORK_ORDER_LIST_ACTIONS = {
            {"view",    "可见"},
            {"query",   "查询"},
            // 2026-11-13:新增生产工单(常规/临时两页签)。此前本页数据只由「订单结转」产生,
            //   用户口径「让当前的生产工单可以新建生产工单」⇒ 多一个直接建单入口。
            {"create",  "新增"},
            // 2026-11-13 第二轮:删除工单(用户口径「当前工单应该可以删除,从订单结转处转来的工单删除应该
            //   回到订单结转中,而已经排产的不能删除。其他存在报工的自然也不能删除了」)。
            {"del",     "删除"},
            {"print",   "打印"},
            {"close",   "结案"},
            {"split",   "切单"},
            // 2026-12-09:补工单(欠产缺口另建独立新工单;用户口径「产成品入库和工单需求量不对应时补这个量」)。
            //   与切单同属「调整工单数量」的计划动作,授权按 split 下放(见 migrate-wol-replenish-perm-20261209.sql)。
            {"forceClose", "强制结案"},
            {"replenish", "补工单"},
            // 2026-11-05:{"picking","转领料单"} 已移除(前端按钮下架,矩阵不再下发该词);
            //   后端 /px/workOrderList/toPicking + WorkOrderPickingService 保留,端点闸门仍认 picking。
            // 2026-12-03:recipe / 获取混料配方 已移除(用户口径「删除生产工单中的这个按钮」)——
            //   前端按钮/弹窗已删,矩阵不再下发 recipe 词;后端 /px/workOrderList/recipe + /mixing
            //   与 WorkOrderRecipeService(wo_mixing_head/detail 快照)原样保留,端点闸门仍认 recipe。
            {"export",  "导出"},
            {"assign",  "排产"},
            // 2026-10-29:表格内「日排产」日期列(计划可填)—— 与工单排产页同一动作词
            {"dayplan", "日排产"},
    };

    /**
     * 生产工序进度看板(2026-11-08):**只读**盯单页 —— 按工单行看各道工序走到哪、完成多少。
     * 页面本身不写任何单据(要排产/报工/结案回原页面操作),故动作只有可见 + 查询。
     */
    private static final String[][] WORK_ORDER_PROGRESS_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
    };

    /**
     * 来料品质流程监控(2026-11-12):**只读**盯批次页 —— 一条来料批次在 送料/检验(检验单+检验数据记录)/
     * 入库 这几张单上走到哪。页面本身不写任何单据(要审核/生单回原面板操作),故动作只有可见 + 查询。
     */
    private static final String[][] QC_FLOW_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
    };

    /**
     * 样品检验汇总表(2026-11-17):**只读**汇总页 —— 按时间范围看「谁送了什么样品、要测什么」,
     * 并导出 Excel 安排检测工作。
     *
     * <p>动作只有三个:可见 / 查询 / 导出。本页不写任何业务数据(要改单回检验委托单面板),
     * 导出的 Excel 由前端 xlsx 现生成,后端接口仍是只读统计。
     */
    private static final String[][] INSP_SUMMARY_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"export", "导出"},
    };

    /**
     * 仪器使用汇总表(2026-11-20):与样品检验汇总表同构的**只读**汇总页 —— 按时间范围看
     * 实验室内每台仪器都被谁、在什么时间、做了什么项目地使用,并把表样导出 Excel。
     *
     * <p>动作同样只有三个:可见 / 查询 / 导出。本页不写任何业务数据(要登记/改记录回仪器使用记录表面板)。
     */
    private static final String[][] INSTR_SUMMARY_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"export", "导出"},
    };

    /**
     * 设备使用汇总表(2026-12-10):与仪器使用汇总表同构的**只读**汇总页 —— 按时间范围看
     * 每台设备在什么日期、被谁、做了什么项目的使用登记,并把表样导出 Excel。
     *
     * <p>动作同样只有三个:可见 / 查询 / 导出。本页不写任何业务数据(要登记/改记录回设备使用登记表面板)。
     */
    private static final String[][] EQUIP_SUMMARY_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"export", "导出"},
    };

    /**
     * ERP 集成配置清单:只有「可见」一个授权词。
     *
     * <p>2026-10-18 用户口径「保证这个面板除管理员只可看不可编辑」——
     * **写配置不再走权限词**(矩阵里也不再给非管理员任何写格子),
     * 而是由 {@code ErpIntegController} 直接 {@code perm.requireAdmin()}:管理员恒可改,
     * 非管理员即使被授权"可见"也只能看,连 save 词都授不出去。
     */
    private static final String[][] ERP_INTEG_ACTIONS = {
            {"view", "可见"},
    };

    /**
     * 数采平台三页(2026-10-20):IOT设备配置 / 数据监控 / 状态统计 —— Vue 页面,数据来自
     * bs_dc_* 七张表,不是 yj_panel 单据面板。此前**没有面板码** ⇒ 权限矩阵里勾不到、任何登录账号都能进。
     * 动作按页面真实能力给:配置页只有「看」(写操作由后端 requireAdmin 硬闸),监控页可处理报警,统计页只读。
     */
    private static final String[][] DC_CONFIG_ACTIONS = {
            {"view", "可见"},
            {"query", "查询"},
    };

    private static final String[][] DC_MONITOR_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"alarm", "处理报警"},
    };

    private static final String[][] DC_STATS_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
    };

    /**
     * ⚠ 2026-11-18 已随页面一起删除(见 {@link #BARCODE_SCAN_PICK} 的说明)。
     * 原动作集:view / query / pick(生成领料单)。
     */

    /**
     * 手机扫码 · 扫码混料(2026-11-18):扫工单 → 物料清单 → 逐项扫码取秤 → 逐笔保存 → 整单保存 → 打印。
     *
     * <p>动作按页面真实能力裁剪:
     * <ul>
     *   <li>{@code view}  —— 能看到这个菜单;</li>
     *   <li>{@code query} —— 查工单/物料清单/已保存的混料单(读);</li>
     *   <li>{@code save}  —— 逐笔落库与整单保存(**唯一写词**;它会真的往混料记录里写行);</li>
     *   <li>{@code print} —— 保存后自动打印与补打印(同时累加 asp_print)。</li>
     * </ul>
     */
    private static final String[][] MIX_SCAN_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"save",  "扫码保存"},
            {"print", "打印"},
    };

    /**
     * 半成品打印(2026-12-05):看未打印的混料单 + 进单据称重 + 打标签。
     *
     * <p>动作按页面真实能力裁剪:{@code weigh} 是唯一写词(往 {@code wo_semi_print} 加一件/撤回一件),
     * {@code print} 只累加该件的打印次数并出纸 —— 两者分开,现场可以"只称重不打纸"(
     * 打印机没开时先把重量记下来)。
     */
    private static final String[][] SEMI_PRINT_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"weigh", "称重"},
            {"print", "打印标签"},
    };

    /**
     * 半成品领料(2026-12-05):扫半成品标签 → 攒清单 → 提交领走(只留痕,不动库存)。
     *
     * <p>只有一个写词 {@code pick}:提交会生成一张 {@code wo_semi_pick} 记录单(单号 BL…),
     * 并把 {@code wo_semi_print.领料单号} 回填到被领走的那几件上。
     */
    private static final String[][] SEMI_PICK_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"pick",  "扫码领走"},
    };

    /**
     * 自制料制程拍照(2026-12-17 补登):只做「看单据 + 按子批次逐面拍照」,
     * 页面读写的是既有 {@code RD_SELFMADE} 单据与附件,故动作只保留可见/查询
     * (与页面现有后端闸门一致,不再另造写词)。
     */
    private static final String[][] MOBILE_SELFMADE_PHOTO_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
    };

    /**
     * 生产退料(2026-11-18 独立面板):看可退单据 + 扫码退料。
     *
     * <p>动作按页面真实能力裁剪:只有「可见 / 查询 / 扫码退料」——
     * 退料单是退料动作**按需生成**的(形态上更像 create),但现场只认"扫码退料"这一个动作,
     * 多给几个格子只会让授权时不知道该勾哪个。
     */
    private static final String[][] MOBILE_RETURN_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"pick",  "扫码退料"},
    };

    /** 仓库只发放现有申请，提交生成待审出库单，单据审核独立授权。 */
    private static final String[][] MOBILE_PICK_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"pick",   "扫码核销"},
            {"submit", "提交本轮发料"},
            {"print",  "打印"},
    };

    /** 生产申请与仓库发料分岗。 */
    private static final String[][] MOBILE_PICK_CREATE_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"create", "提交请领"},
            {"print",  "打印工单二维码"},
    };

    /**
     * 手机扫码 · 工序报工(2026-10-21 原动作集,随页面一起搬到新目录):
     * 扫工单 → 选工序(成型/切炭/组装)→ 填数量 → 提交。
     * 提交走 WO_REPORT 报工单(保存+审核),工序进度/当前工序由既有审核钩子推进。
     */
    private static final String[][] PROD_REPORT_ACTIONS = {
            {"view",   "可见"},
            {"query",  "查询"},
            {"report", "报工"},
    };

    /**
     * 手机扫码 · 自动打印站点(2026-10-30):电脑上打开的一页。
     * 动作 = 可见 + 配置(选打印机/开关自动打印/测试打印)。
     * 只有「配置」一个写词 —— 这一页**不碰任何业务单据数据**,只改本机的打印机设置与轮询开关。
     */
    private static final String[][] PRINT_STATION_ACTIONS = {
            {"view",   "可见"},
            {"config", "配置打印机"},
    };
    /**
     * ⚠ 2026-11-18 已随页面一起删除(见 {@link #WORK_ORDER_PICK} 的说明)。
     * 原动作集:view / query / pick(生成领料单);其中 BOM 取数改由扫码混料({@link #MIX_SCAN})承接。
     */

    /**
     * 工序报工(2026-10-21):扫工单 → 选工序(成型/切炭/组装)→ 填数量 → 提交。
     * 提交走 WO_REPORT 报工单(保存+审核),工序进度/当前工序由既有审核钩子推进。
     * 页面自身只需 可见/查询/报工;真正的记账仍受 WO_REPORT 面板权限约束。
     *
     * <p>2026-10-30:定义已上移到 {@code PROD_REPORT_ACTIONS}(紧邻 MOBILE_REPORT),
     * 此处不再重复声明 —— 同名字段重复声明会编译不过。
     */

    /** 供应商采购打印:只有看与打,连"导出"都不给(用户口径「没有别的权限」) */
    private static final String[][] SUPPLIER_PRINT_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
            {"print", "打印"},
    };

    /**
     * 供应商权限配置(2026-10-24;2026-10-25 用户口径「不只是管理员可以来配置,需要能够通过组织架构
     * 添加可以配置的账号」)。
     *
     * <p>动作集 = 「配置供应商账号」这一个词(supplier):
     * <ul>
     *   <li>组织架构 →「角色与面板权限」勾上它,该角色下的账号就能进本页维护供应商账号
     *       (与「自定义字段」field、「预警配置」warn 同一套机制:词落 yj_role_panel.perms);</li>
     *   <li>管理员恒可(与其他面板一致);</li>
     *   <li>真正的闸门在 {@link SupplierPortalService#requireAccountConfig()} ——
     *       前端只做入口显隐,拿令牌直接调接口一样要过这个词。</li>
     * </ul>
     */
    private static final String[][] SUPPLIER_ACCOUNT_ACTIONS = {
            {"supplier", "配置供应商账号"},
    };
    /**
     * 项目流程管控(2026-10-20):**只读**盯单页 —— 查流程走到哪一步、卡在谁手上。
     * 页面本身不写任何单据(要补审批/定级/确认都回原面板操作),故动作只有可见 + 查询。
     */
    private static final String[][] PROJECT_FLOW_ACTIONS = {
            {"view",  "可见"},
            {"query", "查询"},
    };
    /**
     * 工序流程追踪卡(2026-10-29):录入照片 = 建卡/上传删除照片(动作词 entry);
     * 确认完成 = 卡状态置「已完成」(动作词 confirm,前置=全部工序已完工且每道至少一张照片)。
     * 列表/批次追溯只读,挂 query。
     */
    private static final String[][] PROC_FLOW_CARD_ACTIONS = {
            {"view",    "可见"},
            {"query",   "查询"},
            {"entry",   "录入照片"},
            {"confirm", "确认完成"},
    };

    /** 手机菜单独立授权，业务数据仍使用原单据面板。 */
    private static final String[][] MOBILE_QUERY = {{"view","可见"},{"query","查询"}};
    private static final String[][] RECEIPT_ACTIONS = {{"view","可见"},{"query","查询"},{"submit","提交审批"}};
    private static final String[][] MOBILE_OTHER_PICK_CREATE_ACTIONS = {{"view","可见"},{"query","查询"},{"create","提交请领"}};
    private static final String[][] MOBILE_ENTRY = {{"view","可见"},{"query","查询"},{"add","新增"}};
    private static final String[][] MOBILE_QUALITY = {{"view","可见"},{"query","查询"},{"add","新增"},{"modify","修改"}};
    private static final String[][] MOBILE_PRINT = {{"view","可见"},{"query","查询"},{"print","打印"}};
    private static final String[][] MOBILE_CONFIRM = {{"view","可见"},{"query","查询"},{"save","混料确认"}};

    /** 全部页面面板(顺序 = 矩阵内展示顺序;模块名与 {@code ReportService.NAV_GROUP_ORDER} 一致) */
    public static final List<PagePanelDef> ALL = List.of(
            // 2026-10-20 导航改版:「生产制造」一级目录拆掉,这四个看板所属分组合并为「生产计划」
            //   (与 menus.js 的 top-level「生产计划」/「生产过程」对应,权限矩阵按此分组)
            new PagePanelDef(ORDER_CONVERT, "订单结转", "生产计划", ORDER_CONVERT_ACTIONS),
            new PagePanelDef(SCHEDULE_BOARD, "快速排产", "生产计划", SCHEDULE_BOARD_ACTIONS),
            new PagePanelDef(WORK_ORDER_BOARD, "工单排产", "生产计划", WORK_ORDER_BOARD_ACTIONS),
            new PagePanelDef(WORK_ORDER_LIST, "生产工单", "生产计划", WORK_ORDER_LIST_ACTIONS),
            // 2026-11-08:生产工序进度看板(工单行 × 各道工序进度,点行跳生产工单定位)
            new PagePanelDef(WORK_ORDER_PROGRESS, "生产工序进度看板", "生产计划", WORK_ORDER_PROGRESS_ACTIONS),
            // 2026-12-11:工单物料表(组装 / 混料两张 A4 纵向纸面)。电脑端挂在「生产计划」,
            //   手机端入口使用独立的 MOBILE_WO_BOM_SHEET 权限。
            new PagePanelDef(WO_BOM_SHEET, "工单物料表", "生产计划", WO_BOM_SHEET_ACTIONS),
            // ══════════ 2026-10-30 新一级目录「手机扫码」(与「生产计划」平级)══════════
            // 生产领料(2026-10-20 首建 → 2026-10-30 重写并迁入本组)、工序报工(2026-10-21 → 迁入本组)
            // 与「自动打印」站点页同属一个一级目录,故 module 一律写「手机扫码」
            // (ReportService.NAV_GROUP / NAV_GROUP_ORDER 已同步登记,权限矩阵按此分组展示)。
            // 2026-10-30 第二轮:「生成工单领料/退料单」是**独立面板**(开单工作台),排在领料之前
            new PagePanelDef(MOBILE_PICK_CREATE, "生产领料申请", "手机扫码", MOBILE_PICK_CREATE_ACTIONS),
            new PagePanelDef(MOBILE_PICK, "仓库发料", "手机扫码", MOBILE_PICK_ACTIONS),
            // 2026-11-18:生产退料从「生产领料」独立出来(只做"已完成 + 已审核"单的扫码退料)
            new PagePanelDef(MOBILE_RETURN, "生产退料", "手机扫码", MOBILE_RETURN_ACTIONS),
            new PagePanelDef(MOBILE_OTHER_PICK_CREATE, "其他领料申请", "手机扫码", MOBILE_OTHER_PICK_CREATE_ACTIONS),
            new PagePanelDef(MOBILE_OTHER_PICK, "其他领料", "手机扫码", MOBILE_ENTRY),
            new PagePanelDef(MOBILE_OTHER_RET, "其他退料", "手机扫码", MOBILE_ENTRY),
            new PagePanelDef(MOBILE_RECEIPT, "仓库收货确认", "手机扫码", RECEIPT_ACTIONS),
            new PagePanelDef(MOBILE_MIX_CONFIRM, "混料完成确认", "手机扫码", MOBILE_CONFIRM),
            new PagePanelDef(MOBILE_MIX_QUERY, "混料记录扫码", "手机扫码", MOBILE_QUERY),
            new PagePanelDef(MOBILE_FRAME_LABEL, "灌料打标", "手机扫码", MOBILE_PRINT),
            new PagePanelDef(MOBILE_WO_BOM_SHEET, "工单物料表", "手机扫码", MOBILE_PRINT),
            new PagePanelDef(MOBILE_LAB_SPIKE_WATER, "加标水配置记录表", "手机扫码", MOBILE_ENTRY),
            new PagePanelDef(MOBILE_LAB_EQUIP_USE, "设备使用登记表", "手机扫码", MOBILE_ENTRY),
            new PagePanelDef(MOBILE_LAB_INSTR_USE, "仪器使用记录表", "手机扫码", MOBILE_ENTRY),
            new PagePanelDef(MOBILE_FIRST_INSP, "首件确认", "手机扫码", MOBILE_QUALITY),
            new PagePanelDef(MOBILE_LINE_PATROL, "成型巡线", "手机扫码", MOBILE_QUALITY),
            // 2026-11-18:扫码混料(替代已下架的 WMS管理·条码管理 三张扫码页)
            new PagePanelDef(MIX_SCAN, "扫码混料", "手机扫码", MIX_SCAN_ACTIONS),
            // 2026-12-05:混料提交后的下一道 —— 半成品打印与半成品领料(两个独立页面码,可分岗授权)
            new PagePanelDef(SEMI_PRINT, "半成品打印", "手机扫码", SEMI_PRINT_ACTIONS),
            new PagePanelDef(SEMI_PICK, "半成品领料", "手机扫码", SEMI_PICK_ACTIONS),
            // 2026-12-17:自制料制程拍照从 RD_SELFMADE 复用权限改为独立页面码
            //   (否则「角色与面板权限 → 手机扫码」里看不到这一项,见常量注释)
            new PagePanelDef(MOBILE_SELFMADE_PHOTO, "自制料制程拍照", "手机扫码", MOBILE_SELFMADE_PHOTO_ACTIONS),
            new PagePanelDef("FINISH_PICK","成品扫码出库","手机扫码",new String[][]{
                    {"view","可见"},{"add","提交"},{"del","撤销作业"}}),
            new PagePanelDef("FINISH_MOVE","扫码调拨仓位","手机扫码",new String[][]{
                    {"view","可见"},{"add","提交"},{"del","撤销作业"}}),
            new PagePanelDef(FINISH_LABEL, "成品打码", "手机扫码", new String[][]{
                    {"view","可见"}, {"print","打印标签"}}),
            new PagePanelDef(MOBILE_REPORT, "工序报工", "手机扫码", PROD_REPORT_ACTIONS),
            new PagePanelDef(PRINT_STATION, "自动打印", "手机扫码", PRINT_STATION_ACTIONS),
            // 2026-10-29:工序流程追踪卡(批次 → 小批次 → 工序照片 → 追溯)。
            // 它属于「生产计划」组(工序维度的看板),不随生产领料/工序报工迁到「手机扫码」。
            new PagePanelDef(PROC_FLOW_CARD, "工序流程追踪卡", "生产计划", PROC_FLOW_CARD_ACTIONS),
            new PagePanelDef(ERP_INTEG, "ERP集成配置清单", "ERP系统集成", ERP_INTEG_ACTIONS),
            // 2026-10-20 补登:数采平台三页 + 扫码领料(此前菜单里无面板码 ⇒ 矩阵里缺这几个)
            new PagePanelDef(DC_CONFIG, "IOT设备配置", "数采平台", DC_CONFIG_ACTIONS),
            new PagePanelDef(DC_MONITOR, "数据监控", "数采平台", DC_MONITOR_ACTIONS),
            new PagePanelDef(DC_STATS, "状态统计", "数采平台", DC_STATS_ACTIONS),
            // ⚠ 模块名以远端改版为准(2026-10-20 导航改版:「WMS管理系统」→「WMS管理」)
            // 2026-11-18:原「扫码领料」(BARCODE_SCAN_PICK)与「工单扫码领料」(WORK_ORDER_PICK)
            //   两个页面级码随页面下架一并撤出本表(用户口径:条码管理里这两个入口删除),
            //   其权限行由 tools/migrate-mix-scan-20261118.sql 清理;改由「手机扫码 → 扫码混料」承接。
            // 2026-10-20:研发管理·项目管理 → 项目流程管控(归「研发管理」组,与菜单一级目录一致)
            new PagePanelDef(PROJECT_FLOW, "项目流程管控", "研发管理", PROJECT_FLOW_ACTIONS),
            // 2026-10-24 用户口径:「采购管理里面多增加俩个面版,一个是供应商采购打印面版,一个是供应商权限配置」
            //   两者都挂在「智能供应链 > 采购管理」下(menus.js 同步),故分组=智能供应链。
            new PagePanelDef(SUPPLIER_PRINT, "供应商采购打印", "智能供应链", SUPPLIER_PRINT_ACTIONS),
            new PagePanelDef(SUPPLIER_ACCOUNT, "供应商权限配置", "智能供应链", SUPPLIER_ACCOUNT_ACTIONS),
            // 2026-11-12 来料品质流程监控(原名「品质流程监控」,2026-11-20 改名):
            //   一条来料批次 × 送料/检验(检验单+检验数据记录)/入库 的状态与跳转,归「品质管理」组
            new PagePanelDef(QC_FLOW, "来料品质流程监控", "品质管理", QC_FLOW_ACTIONS),
            // 2026-11-17 样品检验汇总表:按时间范围汇总「谁送了什么样品、要测什么」并可导出,
            //   归「样品检验」组(与两张单据同一一级模块;ReportService.NAV_GROUP_ORDER 已有该组)
            new PagePanelDef(INSP_SUMMARY, "样品检验汇总表", "样品检验", INSP_SUMMARY_ACTIONS),
            // 2026-11-20 仪器使用汇总表:实验室仪器的使用记录总表(与样品检验汇总表同构的独立页面),
            //   归「研发管理」组 —— 菜单挂在 研发管理 › 测试记录 › 实验室使用记录表 下,与之一致
            new PagePanelDef(INSTR_SUMMARY, "仪器使用汇总表", "研发管理", INSTR_SUMMARY_ACTIONS),
            // 2026-12-10 设备使用汇总表:实验室设备的使用记录总表(同上,菜单紧跟设备使用登记表)
            new PagePanelDef(EQUIP_SUMMARY, "设备使用汇总表", "研发管理", EQUIP_SUMMARY_ACTIONS));

    private static final Map<String, PagePanelDef> BY_CODE = buildIndex();

    /**
     * 旧面板码 → 新面板码(2026-10-30「手机扫码」导航改版)。
     *
     * <p>为什么要别名:两个页面的面板码随导航改版换了名(PROD_PICK → MOBILE_PICK、
     * PROD_REPORT → MOBILE_REPORT),而 {@code yj_role_panel} 里**每个角色各有一行**按旧码授权、
     * {@code yj_translation} 里也按旧的中文名存了译名。若直接删旧码:
     * <ul>
     *   <li>那些账号会突然失去访问权(菜单消失、后端 403),而管理员并不知道要重新勾;</li>
     *   <li>旧客户端的 {@code visiblePanels} 判据也会失效。</li>
     * </ul>
     * ⇒ 旧码保留为别名,{@link #byCode} 回落到新定义(动作集/分组都与新码一致),
     * 权限矩阵里那行授权照样生效。**不要**把别名加回 {@link #ALL} —— 那会在矩阵里出现重复的两行。
     */
    private static final Map<String, String> ALIASES = Map.of(
            PROD_PICK, MOBILE_PICK,
            PROD_REPORT, MOBILE_REPORT);

    private PagePanelRegistry() { }

    private static Map<String, PagePanelDef> buildIndex() {
        Map<String, PagePanelDef> m = new LinkedHashMap<>();
        for (PagePanelDef d : ALL) m.put(d.code(), d);
        return Map.copyOf(m);
    }

    /**
     * 按编码取定义;非页面面板返回 null。
     *
     * <p>旧码走 {@link #ALIASES} 回落到新定义(返回值里的 {@code code()} 是**新码**)——
     * 调用方拿它做权限校验时请用 {@link #canonical} 归一,别直接用入参。
     */
    public static PagePanelDef byCode(String code) {
        if (code == null) return null;
        String c = code.trim();
        PagePanelDef d = BY_CODE.get(c);
        if (d != null) return d;
        String target = ALIASES.get(c);
        return target == null ? null : BY_CODE.get(target);
    }

    /**
     * 把面板码归一到**现行码**:旧码 → 新码,其余原样返回(null 原样 null)。
     *
     * <p>用途:服务端闸门按面板码查 {@code yj_role_panel} 时,客户端可能还在用旧码发请求
     * (老 App 缓存 / 书签 / 旧前端产物),两边都要能通过 —— 授权行究竟落在旧码还是新码
     * 取决于那次改版前后是哪个脚本写的,故校验时**新旧两个码都要认**。
     */
    public static String canonical(String code) {
        if (code == null) return null;
        String c = code.trim();
        if (BY_CODE.containsKey(c)) return c;
        String target = ALIASES.get(c);
        return target == null ? c : target;
    }

    /** 该码的全部等价写法(现行码 + 指向它的旧别名),用于「新旧码任一条授权即放行」的校验 */
    public static List<String> aliasesOf(String code) {
        String c = canonical(code);
        if (c == null) return List.of();
        List<String> out = new java.util.ArrayList<>();
        out.add(c);
        for (var e : ALIASES.entrySet()) if (e.getValue().equals(c) && !out.contains(e.getKey())) out.add(e.getKey());
        return List.copyOf(out);
    }

    /** 是否页面级虚拟面板(前端 pagePerms 下发范围 = 本表) */
    public static boolean isPagePanel(String code) {
        return byCode(code) != null;
    }

    /** 全部页面面板编码(顺序同 {@link #ALL}) */
    public static List<String> codes() {
        return ALL.stream().map(PagePanelDef::code).toList();
    }
}
