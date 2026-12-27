import { createRouter, createWebHashHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useMenuStore } from '@/stores/menu'
import { canViewPanel, canVisitPanelRoute } from '@core/auth/panelAccess'
import { rdFormRedirect } from './rdFormRedirect.js'
import { flatMenus } from '@/business/menus'
import { desktopHome, NO_MENU_PATH } from '@/business/desktopHome'
import { isMobileMode, MOBILE_HOME } from '@/business/mobileMode'

const ModuleView = () => import('@/views/modules/ModuleView.vue')
const PanelxList = () => import('@core/views/PanelxList.vue')
const PanelxForm = () => import('@core/views/PanelxForm.vue')

/**
 * 供应商账号登录后的**唯一落地页**(2026-10-24):供应商采购打印。
 * 与 menus.js 里 supplierPrint 的 path、以及后端 PagePanelRegistry.SUPPLIER_PRINT 一一对应。
 */
export const SUPPLIER_HOME = '/scm/supplierPrint'
/** 供应商门户第二页:历史送货单打印(2026-12-15) */
export const SUPPLIER_DELIVERY_HOME = '/scm/supplierDeliveryNotes'

const routes = [
  { path: '/login', component: () => import('@/views/login/index.vue'), meta: { title: '登录' } },
  // 生产领料 · 旧地址兼容(2026-10-20 第二轮:用户要求「两个写成一体的、地址要一致,
  //   在 panelx/list 目录下」⇒ 正式地址统一为 `/panelx/list/PROD_PICK`,与本文件里那条路由同一份组件)。
  //   这里只保留重定向,避免手机收藏/以前发的链接失效。
  // ⚠ 2026-10-30:正式地址已迁到「手机扫码」一级目录下的 /panelx/list/MOBILE_PICK(见下方该条路由)。
  //   PROD_PICK / PROD_REPORT 连同这三条旧路径一律**重定向**到新地址 ——
  //   老 App 内置链接、手机收藏、已发出去的二维码都不用重发。
  { path: '/m/pick', redirect: '/panelx/list/MOBILE_PICK', meta: { title: '仓库发料' } },
  { path: '/prod/plan/prodPick', redirect: '/panelx/list/MOBILE_PICK', meta: { title: '仓库发料' } },
  { path: '/panelx/list/PROD_PICK', redirect: '/panelx/list/MOBILE_PICK', meta: { title: '仓库发料' } },
  { path: '/panelx/list/PROD_REPORT', redirect: '/panelx/list/MOBILE_REPORT', meta: { title: '工序报工' } },
  {
    path: '/',
    component: () => import('@/layout/PortalLayout.vue'),
    // 落地页(2026-12-02 用户口径「手机端……进入界面就是这个界面」):
    // 手机端(APK / 手机浏览器,判据 business/mobileMode.js)直接进「手机扫码」首页,
    // 电脑端仍是「我的桌面」。
    redirect: () => (isMobileMode() ? MOBILE_HOME : '/dashboard'),
    children: [
      // ══════════ 手机扫码 · 首页(2026-12-02 新增)══════════
      // 手机端唯一落地页:按分组平铺**图标块**(一块 = 一张手机扫码面板),工人抬手就点。
      // 只做导航,不含业务:面板清单与顺序全部来自菜单真源(menus.js + yj_menu_node 覆盖层),
      // 权限过滤与左栏/路由守卫同源(visiblePanels)。
      {
        path: 'm',
        component: () => import('@/views/mobile/MobileHome.vue'),
        meta: { title: '手机扫码', code: 'mobileHome' },
      },
      { path: 'dashboard', component: () => import('@/views/dashboard/index.vue'), meta: { title: '我的桌面' } },
      { path: NO_MENU_PATH, component: () => import('@/views/error/NoMenu.vue'), meta: { title: '暂无可用菜单' } },
      // 2026-10-28:旧生产加工单 MANU_ORDER 下架,prod/manufacture/order(Form) 两条重定向一并移除
      { path: 'prod/manufacture/board', component: () => import('@/views/modules/board/ManufactureBoard.vue'), meta: { title: '生产看板', code: 'manufactureBoard' } },
      { path: 'prod/shop/reworkDesk', component: () => import('@/views/modules/rework/ReworkDesk.vue'), meta: { title: '返修工作台', code: 'reworkDesk' } },
      { path: 'top/solution', component: () => import('@/views/modules/solution/SolutionCenter.vue'), meta: { title: '方案中心', code: 'solutionCenter' } },
      // 系统管理平台(2026-10-18 改版):一级目录「系统管理平台」只留这一页系统功能入口 ——
      //   账号信息/修改密码/界面设置/工作台设置/换肤 + 组织架构、使用权限查看(管理员专属)。
      //   三张菜单叶子(sysConsole/sysOrg/sysUsage)同样要在下方 flatMenus 过滤里排除,否则重复注册。
      { path: 'sys/console', component: () => import('@/views/sys/SystemConsole.vue'), meta: { title: '系统管理平台', code: 'sysConsole' } },
      { path: 'sys/org', component: () => import('@/views/sys/OrgAdmin.vue'), meta: { title: '组织架构', requireAdmin: true } },
      { path: 'sys/usage', component: () => import('@/views/sys/UsageLog.vue'), meta: { title: '使用权限查看', requireAdmin: true } },
      // 数据安全 · 数据库备份(2026-10-19 用户口径「系统管理模块加一个面板,可以设置数据库数据的
      //   主动备份和自动备份的时间」):主动备份 / 自动备份时间 / 保留份数 / 备份记录。管理员专属
      //   (菜单 adminOnly + 路由 requireAdmin + 后端 requireAdmin 三层同源);不进 flatMenus 自动路由。
      { path: 'sys/backup', component: () => import('@/views/sys/DbBackup.vue'), meta: { title: '数据备份', requireAdmin: true } },
      // 菜单设计(2026-10-23):编辑导航的名称/上级分组/顺序/隐藏 —— 覆盖行存 yj_menu_node,
      //   保存即生效、不用重新打包部署。管理员专属(菜单 adminOnly + 路由 requireAdmin + 后端 requireAdmin)。
      { path: 'sys/menuDesign', component: () => import('@/views/sys/MenuDesigner.vue'), meta: { title: '菜单设计', requireAdmin: true } },
      // 自动打印站点(2026-10-30,「手机扫码」一级目录下):电脑上打开的一页,选打印机 + 开关自动打印,
      //   页面常驻轮询打印队列,收到手机端发来的工单二维码就静默出纸。
      // 页面级虚拟面板 PRINT_STATION(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,显式注册。
      // 配置按浏览器 localStorage 绑本机(每台电脑设置自己那台打印机),不写库。
      { path: 'sys/printStation', component: () => import('@/views/sys/PrintStation.vue'), meta: { title: '自动打印', code: 'printStation', panelCode: 'PRINT_STATION' } },
      { path: 'scm/businessOverview', component: () => import('@/views/scm/BusinessOverview.vue'), meta: { title: '业务总览', code: 'businessOverview' } },
      // 数采平台(2026-10-18):IOT设备配置 / 数据监控 / 状态统计。三页是页面级叶子(非 yj_panel 面板),
      //   故不进 flatMenus 自动路由(下方 filter 已排除 dcConfig/dcMonitor/dcStats),在此显式注册。
      //   2026-10-20:三页补页面级虚拟面板码(DC_CONFIG/DC_MONITOR/DC_STATS) —— 此前无码 ⇒
      //   不进权限矩阵、任何登录账号都能进;后端同源闸门 DcController.requirePanelView。
      { path: 'dc/config', component: () => import('@/views/dc/DcConfig.vue'), meta: { title: 'IOT设备配置', code: 'dcConfig', panelCode: 'DC_CONFIG' } },
      { path: 'dc/monitor', component: () => import('@/views/dc/DcMonitor.vue'), meta: { title: '数据监控', code: 'dcMonitor', panelCode: 'DC_MONITOR' } },
      { path: 'dc/stats', component: () => import('@/views/dc/DcStats.vue'), meta: { title: '状态统计', code: 'dcStats', panelCode: 'DC_STATS' } },
      { path: 'scm/mobileWarehouse', component: () => import('@/views/scm/MobileWarehouse.vue'), meta: { title: '移动仓管', code: 'mobileWarehouse' } },
      { path: 'scm/serialNumber', component: () => import('@/views/scm/SerialNumber.vue'), meta: { title: '序列号管理', code: 'serialNumber' } },
      // 供应商门户(2026-10-24 起):
      //   · /scm/supplierAccount 供应商权限配置 —— **管理员 ∪ 组织架构授权了「配置供应商账号」的账号**
      //     (2026-10-25 用户口径「不只是管理员可以来配置,需要能够通过组织架构添加可以配置的账号」);
      //     用 meta.permKey 判(与菜单项 permKey、后端 requireAccountConfig 同源),不再是 requireAdmin。
      //     它不走通用 PanelxList,故仍不进 flatMenus 自动路由(菜单项带 panelCode 已被 filter 排除)。
      { path: 'scm/supplierAccount', component: () => import('@/views/scm/SupplierAccount.vue'), meta: { title: '供应商权限配置', code: 'supplierAccount', panelCode: 'SUPPLIER_ACCOUNT', permKey: 'canConfigSupplierAccount' } },
      // 供应商采购打印(2026-10-25 用户口径「是多做一个和采购订单一样的供应商面版,只有打印按钮和查询
      //   (查询必须只能查供应商关联的数据)按钮的」):
      //   面板 = SUPPLIER_PU_ORDER(bd_pu_order/bl_pu_order 的元数据副本,字段与采购订单逐列一致,
      //   工具栏只有「查询 + 打印」,见后端 PANDA_BUTTONS)。
      //   ⚠ 地址必须**带 :panelCode 参数**(PanelxList 的面板码取自 route.params.panelCode)——
      //     早先写成静态路径 /scm/supplierPrint ⇒ params 为空 ⇒ 组件判"面板编号无效"直接 return,
      //     不取配置也不取数(界面只剩一颗查询按钮,2026-10-25 实测踩到)。
      //     这里与「生产领料 /panelx/list/PROD_PICK」同一形态:静态地址 + props 固定面板码。
      //   供应商会话:菜单只剩这一条,数据由后端按登录态供应商编码强制过滤;内部账号也能进,看全量、同样只读。
      {
        path: 'scm/supplierPrint',
        component: PanelxList,
        props: { panelCode: 'SUPPLIER_PU_ORDER' },
        meta: { title: '供应商采购打印', code: 'supplierPrint', panelCode: 'SUPPLIER_PU_ORDER' },
      },
      // 兼容老地址/书签:直接落到标准面板地址
      { path: 'scm/supplierPrint/:panelCode', redirect: '/panelx/list/SUPPLIER_PU_ORDER' },
      // 历史送货单打印(2026-12-15 用户口径「供应商打印的时候,对应有个历史送货单打印……根据对应的
      //   送货单查找历史的送货单,然后选择对应送货单,进去可以打印对应的材料码,然后也有记录」):
      //   独立页(不是面板)—— 左查送货单(MP-…)、右打材料码;供应商只看自己的单,
      //   内部账号要「供应商采购打印」面板的查看权(与菜单入口、后端 requireDeliveryNoteView 同源)。
      { path: 'scm/supplierDeliveryNotes', component: () => import('@/views/scm/SupplierDeliveryNotePrint.vue'), meta: { title: '历史送货单打印', code: 'supplierDeliveryNotes', panelCode: 'SUPPLIER_PU_ORDER' } },
      // ══════════ 2026-11-18:条码管理三个扫码入口已删除 ══════════
      // 用户口径:「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除」。
      // 路由 /scm/scanPick、/scm/workOrderPick、/scm/pickScanLog 连同页面组件一起撤掉
      // (不留 redirect:留着会让人以为还有这个功能,点进去就是另一张单的流程)。
      // 扫码混料改在「手机扫码」下,见下面 MOBILE_MIX_SCAN 那条路由。
      // ERP系统集成 · ERP集成配置清单(2026-10-18):导入/转出两向 × 分类的接口/设备/字段映射统一配置页。
      // 页面级虚拟面板 ERP_INTEG(定义见后端 PagePanelRegistry),菜单项带 panelCode ⇒ 不进 flatMenus 自动路由。
      { path: 'erp/integConfig', component: () => import('@/views/erp/ErpIntegConfig.vue'), meta: { title: 'ERP集成配置清单', code: 'erpIntegCfg', panelCode: 'ERP_INTEG' } },
      // 共享文件库(研发管理·全公司共享资料):panelCode=RD_SHARE_FILE 带权限,故不进 flatMenus 自动路由,显式注册
      { path: 'rd/shareFile', component: () => import('@/views/rd/ShareFileCenter.vue'), meta: { title: '共享文件库', code: 'rdShareFile' } },
      // 特殊数据记录表(2026-11-17 用户口径):「数据记录表」下的上传类面板 —— 上传/预览/删除审批。
      // 与共享文件库同一形态(页面级视图,非 PanelxList 引擎面板);权限走 panelCode RD_EXTRA_REC_FILE。
      { path: 'rd/extraRecFile', component: () => import('@/views/rd/ExtraRecFileCenter.vue'), meta: { title: '特殊数据记录表', code: 'rdExtraRecFile', panelCode: 'RD_EXTRA_REC_FILE' } },
      // 项目流程管控(研发管理·项目管理,2026-10-20):按立项单号查流程走到哪一步。
      // 页面级虚拟面板 PROJECT_FLOW(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,显式注册。
      { path: 'rd/projectFlow', component: () => import('@/views/rd/ProjectFlow.vue'), meta: { title: '项目流程管控', code: 'rdFlow', panelCode: 'PROJECT_FLOW' } },
      { path: 'rd/projectSummary', component: () => import('@/views/modules/rd/ProjectSummary.vue'), meta: { title: '项目汇总表', code: 'rdProjectSummary', panelCode: 'RD_APPROVAL' } },
      // 产品文件流程管控（2026-11-11 用户口径）:把「产品文件列表 · 流程全览」升级成一个**专门的面板**,
      // 版式照 项目流程管控（KPI → 检索 → 清单 + 时间轴）。
      // 权限:不新造虚拟面板,直接挂 RD_PROD_DOCLIST 的查看权 —— 这份流程本来就是那张表的数据,
      // 没有它的查看权也不该看这条流程（省掉一条 yj_role_panel 迁移）。
      { path: 'rd/productFlow', component: () => import('@/views/rd/ProductFlow.vue'), meta: { title: '产品进度查询', code: 'rdProductFlow', panelCode: 'RD_PROD_DOCLIST' } },
      // 样品进度跟踪（2026-11-18 用户口径，Excel #9）:独立只读一屏,一行 = 一张外部开发样品单,
      //   列 = 样品单编号/客户名称/下单日期/审核人/确认人/当前节点/进度描述。
      //   权限不新造虚拟码:挂 RD_SAMPLE_EXT 的查看权(这份数据就是那张单的数据);
      //   菜单项带 panelCode ⇒ 不进 flatMenus 自动路由,故在此显式注册。
      { path: 'rd/sampleFlow', component: () => import('@/views/rd/SampleFlow.vue'), meta: { title: '样品进度跟踪', code: 'rdSampleFlow', panelCode: 'RD_SAMPLE_EXT' } },
      // 自制料制程记录查询（2026-11-19）：只读页 + 导出 Excel + 打印二维码（材料名+主批次）。
      // 权限复用 RD_SELFMADE 的查看权；菜单项带 panelCode ⇒ 不进 flatMenus 自动路由。
      { path: 'rd/selfmadeQuery', component: () => import('@/views/rd/SelfmadeQuery.vue'), meta: { title: '制程记录查询', code: 'rdSelfmadeQuery', panelCode: 'RD_SELFMADE' } },
      // 自制料·制程记录录入（2026-11-19 用户口径：版式照 Excel 的**横行表**，独立页面）
      { path: 'rd/selfmadeEntry', component: () => import('@/views/rd/SelfmadeEntry.vue'), meta: { title: '制程记录录入', code: 'rdSelfmadeEntry', panelCode: 'RD_SELFMADE' } },
      // 订单结转·发单工作台(方案 V1.0):待结转行→转工单/转采购单;不进 flatMenus 自动路由。
      // 2026-10-16 权限化:四处看板页面各挂**页面级虚拟面板码**(定义见后端 PagePanelRegistry),
      // meta.panelCode 供下方守卫拦「直接敲 URL」——菜单隐藏挡不住手输地址。
      { path: 'prod/plan/orderConvert', component: () => import('@/views/modules/plan/OrderConvert.vue'), meta: { title: '订单结转', code: 'orderConvert', panelCode: 'ORDER_CONVERT' } },
      // 排产工作台(实现总结 V1.0 §5):待排产池→排线→撤销
      { path: 'prod/plan/scheduleBoard', component: () => import('@/views/modules/plan/ScheduleBoard.vue'), meta: { title: '快速排产', code: 'scheduleBoard', panelCode: 'SCHEDULE_BOARD' } },
      // 工单排产(2026-09-23 纠偏,替代「生产排产」平铺看板):产线骨架+按线查看运行中工单
      { path: 'prod/plan/workOrderBoard', component: () => import('@/views/modules/plan/WorkOrderBoard.vue'), meta: { title: '工单排产', code: 'workOrderBoard', panelCode: 'WORK_ORDER_BOARD' } },
      // 按 path 分开缓存两张列表，沿用生产工单权限和列设置。
      { path: 'prod/plan/workOrderList', component: () => import('@/views/modules/plan/WorkOrderList.vue'), meta: { title: '生产工单', code: 'workOrderList', panelCode: 'WORK_ORDER_LIST' } },
      { path: 'prod/plan/workOrderClosed', component: () => import('@/views/modules/plan/WorkOrderList.vue'), props: { closedOnly: true }, meta: { title: '已结案工单', code: 'workOrderClosed', panelCode: 'WORK_ORDER_LIST' } },
      { path: 'prod/plan/productionTrace', component: () => import('@/views/modules/plan/ProductionTrace.vue'), meta: { title: '生产全流程追溯', code: 'productionTrace', panelCode: 'WORK_ORDER_LIST' } },
      // 新增生产工单·**整页编制**(2026-11-13 方案 A:替换原 WorkOrderCreateDialog 弹窗 + 保存草稿;
      //   用户口径「是否用页面形式更好?」→ 整页)。?draftId=<草稿id> = 草稿箱「继续编辑」回填;
      //   ?kind=临时 = 直接落在临时工单页签。页面级动作权限沿用 WORK_ORDER_LIST 的 create 词,
      //   meta.panelCode 供上方守卫拦「直接敲 URL」(与生产工单列表同一面板可见口径)。
      { path: 'prod/plan/workOrderCreate', component: () => import('@/views/modules/plan/WorkOrderCreatePage.vue'), meta: { title: '新增生产工单', code: 'workOrderCreate', panelCode: 'WORK_ORDER_LIST' } },
      // 生产工序进度看板(2026-11-08 用户口径「生产工单进度需要做一个看板,方便直观查看工单各工序进度」):
      //   一行=一张工单行(工单号+工单行号),大屏/列表双视图;工序进度口径复用「工单详情·追溯」;
      //   点行跳「生产工单」页并定位该工单(WorkOrderList 支持 ?keyword=&focus= 定位)。
      //   页面级虚拟面板 WORK_ORDER_PROGRESS(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由。
      { path: 'prod/plan/workOrderProgress', component: () => import('@/views/modules/plan/WorkOrderProgressBoard.vue'), meta: { title: '生产工序进度看板', code: 'workOrderProgress', panelCode: 'WORK_ORDER_PROGRESS' } },
      // 工单物料表(2026-12-11,方案 docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md §1):
      //   按工单号查行 → 单选一行 → 「组装」「混料」两页签预览 → 打印(**电脑本机**出纸:A4 纵向)。
      { path: 'prod/plan/woBomSheet', component: () => import('@/views/modules/plan/WoBomSheet.vue'), meta: { title: '工单物料表', code: 'woBomSheet', panelCode: 'WO_BOM_SHEET' } },
      // 来料品质流程监控(2026-11-12 建,原名「品质流程监控」;2026-11-20 用户口径改名):
      //   一行=一个来料批次(送料暂收单的一条物料行),右侧 送料 →(来料检验单 ∥ 检验数据记录)→ 入库,
      //   点节点跳对应面板并定位该单(没有该面板查看权时只提示不跳);数据由 QcFlowService 现算。
      //   页面级虚拟面板 QC_FLOW(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由。
      { path: 'qc/flowMonitor', component: () => import('@/views/modules/qc/QcFlowMonitor.vue'), meta: { title: '来料品质流程监控（外部来料）', code: 'qcFlowMonitor', panelCode: 'QC_FLOW' } },
      // 样品检验汇总表(2026-11-17 用户口径:「……按一个时间范围,去导出有多少人送了啥样品测试啥,安排检测工作。」):
      //   按送样人 / 按委托单两个视角 + 今日/本周/本月快捷区间 + 导出 Excel(前端 xlsx 现生成)。
      //   页面级虚拟面板 INSP_SUMMARY(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,显式注册。
      { path: 'qc/inspSummary', component: () => import('@/views/modules/qc/InspSummary.vue'), meta: { title: '样品检验汇总表', code: 'qcInspSummary', panelCode: 'INSP_SUMMARY' } },
      // 仪器使用汇总表(2026-11-20 用户口径:「为当前的试验仪器记录表创建一个汇总表……参考样品检验汇总表」):
      //   时间区间筛选 + 统计条 + 记录表(**可勾选**)+ 导出「实验室仪器使用记录表」(只导所选)。
      //   页面级虚拟面板 INSTR_SUMMARY(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,显式注册。
      //   同日撤除 RD_INSTR_USE 面板内的「使用记录汇总」页签(用户「不要这个页签」),汇总只留本页。
      { path: 'rd/instrSummary', component: () => import('@/views/modules/rd/InstrSummary.vue'), meta: { title: '仪器使用汇总表', code: 'rdInstrSummary', panelCode: 'INSTR_SUMMARY' } },
      // 设备使用汇总表(2026-12-10 用户口径:「为当前的设备使用增加汇总表,需要包含上述状态内容,
      //   再增加单据编号、单据日期、单据状态。菜单放在当前的实验使用记录表中。」):
      //   时间区间筛选 + 设备/使用人/单据状态 + 记录表(**可勾选**)+ 导出「实验室设备使用记录表」。
      //   页面级虚拟面板 EQUIP_SUMMARY(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,显式注册。
      { path: 'rd/equipSummary', component: () => import('@/views/modules/rd/EquipSummary.vue'), meta: { title: '设备使用汇总表', code: 'rdEquipSummary', panelCode: 'EQUIP_SUMMARY' } },
      // 测试申请汇总表(2026-11-19 用户口径:「做一个类似于样品检验汇总单一样的按照人员进行一个汇总分类的
      //   有关测试申请单的测试申请汇总面板,还可以点击跳转到对应的测试申请单」):
      //   按申请人 / 按单据两个视角 + 今日/本周/本月快捷区间 + 导出 Excel;点单号跳 RD_DOM_TEST 并 focus 该单。
      //   权限**复用测试申请单面板码 RD_DOM_TEST**(能看到这张单的人才看得到它的汇总,不新造虚拟码、不加权限行)
      //   ⇒ 菜单项带 panelCode 不进 flatMenus 自动路由,故在此显式注册。
      { path: 'qc/testApplySummary', component: () => import('@/views/modules/qc/TestApplySummary.vue'), meta: { title: '测试申请汇总表', code: 'qcTestApplySummary', panelCode: 'RD_DOM_TEST' } },
      { path: 'rd/spikeWaterSummary', component: () => import('@/views/modules/rd/SpikeWaterSummary.vue'), meta: { title: '加标水配置记录汇总表', code: 'rdSpikeWaterSummary', panelCode: 'RD_SPIKE_WATER' } },
      // ══════════ 手机扫码(2026-10-30 新增一级目录)══════════
      // 用户口径:「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』(和生产计划平级)
      //   导航下。工序报工不变。生产领料重写。」
      // 两条都仍是**页面级虚拟面板**(MOBILE_PICK / MOBILE_REPORT,定义见后端 PagePanelRegistry,
      //   不是 yj_panel 的单据表),地址走标准面板形态 `/panelx/list/<码>`;因为是专用页面而不是
      //   通用 PanelxList,这两条**必须排在下面 `panelx/list/:panelCode` 之前**(静态路径优先于参数路径)。
      // 旧地址 /panelx/list/PROD_PICK、/panelx/list/PROD_REPORT 在本文件顶部已重定向到新地址。
      // ⚠ 2026-10-21 用户口径:「扫码领料应该是整个图片上红色的窗口保留」—— 即手机上也要
      //   留着顶栏 + 页签,不要沉浸。故这两条**不加 immersiveOnMobile**。
      //
      // 生产领料(2026-10-30 重写):列表页 = 未完成/已完成两组单据 + 中间扫码定位;生单在下面那张独立面板。
      {
        path: 'panelx/list/MOBILE_PICK', component: () => import('@/views/mobile/MobilePickList.vue'),
        meta: { title: '仓库发料', code: 'mobilePick', panelCode: 'MOBILE_PICK' },
      },
      // 生产按工单和物料请领。
      {
        path: 'panelx/list/MOBILE_PICK_CREATE', component: () => import('@/views/mobile/MobilePickCreate.vue'),
        meta: { title: '生产领料申请', code: 'mobilePickCreate', panelCode: 'MOBILE_PICK_CREATE' },
      },
      // 单据详情(领料 / 退料两页签):扫物料码核销、批次沿用旧逻辑、全部领完才能提交。
      // 必须排在 `panelx/list/:panelCode` 之前,理由同上。
      {
        path: 'panelx/list/MOBILE_PICK/doc', component: () => import('@/views/mobile/MobilePickDoc.vue'),
        meta: { title: '发料明细', code: 'mobilePickDoc', panelCode: 'MOBILE_PICK' },
      },
      // 申请人仅扫物料、填写需求数量，仓库在原「其他领料」页面选择申请后发料。
      {
        path: 'panelx/list/MOBILE_OTHER_PICK_CREATE', component: () => import('@/views/mobile/MobileOtherPickCreate.vue'),
        meta: { title: '其他领料申请', code: 'mobileOtherPickCreate', panelCode: 'MOBILE_OTHER_PICK_CREATE' },
      },
      // 手机扫码 · 其他领料 / 其他退料(2026-11-16,用户口径「手机端再做一个其他领料和其他退料……
      //   都是直接扫物料二维码进行的。扫完几个二维码后,可以点提交。就生成了,之后重新扫就是另一个单据了」)。
      //   同一个组件两个入口,side 由 props 钉死:
      //     pick = 其他领料 → 其他出库单 OTHER_OUT(扣库存)
      //     ret  = 其他退料 → 生产退料单 MATERIAL_RET(业务类型「生产退料」)
      //   手机页使用独立权限，明细页与对应列表页共用授权。
      //   必须排在 `panelx/list/:panelCode` 之前,否则会被通用面板列表页吃掉。
      {
        path: 'panelx/list/MOBILE_OTHER_PICK', component: () => import('@/views/mobile/MobileOtherScan.vue'),
        props: { side: 'pick' },
        meta: { title: '其他领料', code: 'mobileOtherPick', panelCode: 'MOBILE_OTHER_PICK' },
      },
      {
        path: 'panelx/list/MOBILE_OTHER_RET', component: () => import('@/views/mobile/MobileOtherScan.vue'),
        props: { side: 'ret' },
        meta: { title: '其他退料', code: 'mobileOtherRet', panelCode: 'MOBILE_OTHER_RET' },
      },
      {
        path: 'panelx/list/MOBILE_RECEIPT', component: () => import('@/views/mobile/MobileReceipt.vue'),
        meta: { title: '仓库收货确认', code: 'mobileReceipt', panelCode: 'MOBILE_RECEIPT' },
      },
      // 其他领料 / 其他退料的**单据明细页**(2026-11-16 第三轮用户口径:
      //   「点击进明细界面再打印,前端设计可以和生产领料一致。只是功能不同,
      //     补打印就不要扫码了,就查询补打印就可以。」)。
      //   列表页点一行 → 带 ?no=单号 进来 → 核一眼明细 → 在这点「打印」出纸(补打印同此)。
      //   必须排在 `panelx/list/:panelCode` 之前(与上面两条同理)。
      {
        path: 'panelx/list/MOBILE_OTHER_PICK/doc', component: () => import('@/views/mobile/MobileOtherDoc.vue'),
        props: { side: 'pick' },
        meta: { title: '其他领料单', code: 'mobileOtherPickDoc', panelCode: 'MOBILE_OTHER_PICK' },
      },
      {
        path: 'panelx/list/MOBILE_OTHER_RET/doc', component: () => import('@/views/mobile/MobileOtherDoc.vue'),
        props: { side: 'ret' },
        meta: { title: '其他退料单', code: 'mobileOtherRetDoc', panelCode: 'MOBILE_OTHER_RET' },
      },
      // 手机扫码 · 生产退料(2026-11-18 从「生产领料」独立出来)。
      //   用户口径:「我还想生产退料独立出来,就是已经领料且审核的领料单据,来扫码退料。
      //     其实就是独立出来一个面版,让生产领料不用负责那么多功能,操作也方便。」
      //   ⇒ 页面 = views/mobile/MobileReturnList.vue(查可退单据 → 点一行进明细页)。
      //   静态路径,必须排在下面 `panelx/list/:panelCode` 之前。
      {
        path: 'panelx/list/MOBILE_RETURN', component: () => import('@/views/mobile/MobileReturnList.vue'),
        meta: { title: '生产退料', code: 'mobileReturn', panelCode: 'MOBILE_RETURN' },
      },
      // 生产退料单明细(2026-11-18 第四轮新增;用户口径「生产退料也要扫码到明细行再扫物料码退料,
      //   要和(扫码混料一样)对齐生产领料」)。版面/交互与「生产领料单」「混料单明细」同一套:
      //   扫物料码解锁对应的明细行 → 填退料数量 → 确认 → 底栏提交生成生产退料单。
      //   ?id=台账号(列表点进来) / ?no=领料单号(从生产领料的已完成单「去生产退料」过来)。
      //   必须排在 `panelx/list/:panelCode` 之前,理由同上。
      {
        path: 'panelx/list/MOBILE_RETURN/doc', component: () => import('@/views/mobile/MobileReturnDoc.vue'),
        meta: { title: '生产退料单', code: 'mobileReturnDoc', panelCode: 'MOBILE_RETURN' },
      },
      // 手机扫码 · 扫码混料(2026-11-18,新增;接替已下架的「工单扫码领料」)。
      // 第四轮(2026-11-18 用户口径「应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,
      //   解锁…取秤…确认…全部物料确认完毕后,才可以提交」)⇒ 与生产领料同构的**两页**:
      //   列表页(本页)= 查询单据 + 扫工单码定位 + 未完成/已完成两组;
      //   明细页(下面一条)= 扫物料码解锁 → 电子秤取数 → 确认 → 全部确认才可提交并打印。
      // 页面级虚拟面板 MIX_SCAN(定义见后端 PagePanelRegistry)。
      // ⚠ 必须排在下面 `panelx/list/:panelCode` 参数路由**之前**(静态路径优先),否则会被当成面板码。
      {
        path: 'panelx/list/MOBILE_MIX_SCAN', component: () => import('@/views/mobile/MobileMixScan.vue'),
        meta: { title: '扫码混料', code: 'mobileMixScan', panelCode: 'MIX_SCAN' },
      },
      // 混料单明细(2026-11-18 第四轮新增;版面与交互照「生产领料单」MobilePickDoc.vue)。
      //   ?wo=工单号&line=行号 ⇒ 未完成作业(扫物料解锁/取秤/确认/提交);
      //   ?docNo=PL…          ⇒ 已保存的单据(只读 + 补打印)。
      //   必须排在 `panelx/list/:panelCode` 之前,理由同上。
      {
        path: 'panelx/list/MOBILE_MIX_SCAN/doc', component: () => import('@/views/mobile/MobileMixDoc.vue'),
        meta: { title: '混料单明细', code: 'mobileMixDoc', panelCode: 'MIX_SCAN' },
      },
      // 混料完成确认(2026-12-07 新增):列出「已提交 + 确认人为空」的混料单,点确认把「确认人」写成本账号。
      //   用户口径:「手机端加一个混料完成确认面版……点击确认后,列表里面的对应的单据就消失。
      //   电脑端的确认人就填入。不要之前确认人的填入逻辑了」
      {
        path: 'panelx/list/MOBILE_MIX_CONFIRM', component: () => import('@/views/mobile/MobileMixConfirm.vue'),
        meta: { title: '混料完成确认', code: 'mobileMixConfirm', panelCode: 'MOBILE_MIX_CONFIRM' },
      },
      // 混料记录扫码(2026-12-07 新增):扫半成品标识卡二维码 → 反查物料编码/批次号 → 显示混料记录详情。
      {
        path: 'panelx/list/MOBILE_MIX_QUERY', component: () => import('@/views/mobile/MobileMixQuery.vue'),
        meta: { title: '混料记录扫码', code: 'mobileMixQuery', panelCode: 'MOBILE_MIX_QUERY' },
      },
      {
        path: 'panelx/list/MOBILE_FRAME_LABEL', component: () => import('@/views/mobile/MobileFrameLabel.vue'),
        meta: { title: '灌料打标', code: 'mobileFrameLabel', panelCode: 'MOBILE_FRAME_LABEL' },
      },
      // 工序报工(2026-10-21 原样搬迁,页面逻辑一行不动):扫工单 → 选工序 → 填完工数量 → 提交。
      {
        path: 'panelx/list/MOBILE_REPORT', component: () => import('@/views/mobile/MobileReport.vue'),
        meta: { title: '工序报工', code: 'mobileReport', panelCode: 'MOBILE_REPORT' },
      },
      {
        path: 'panelx/list/MOBILE_FINISH_PICK', component: () => import('@/views/mobile/FinishBin.vue'),
        props: { mode: 'pick' }, meta: { title: '成品扫码出库', code: 'mobileFinishPick', panelCode: 'FINISH_PICK' },
      },
      {
        path: 'panelx/list/MOBILE_FINISH_MOVE', component: () => import('@/views/mobile/FinishBin.vue'),
        props: { mode: 'move' }, meta: { title: '扫码调拨仓位', code: 'mobileFinishMove', panelCode: 'FINISH_MOVE' },
      },
      {
        path: 'panelx/list/MOBILE_FINISH_LABEL', component: () => import('@/views/mobile/MobileFinishLabel.vue'),
        meta: { title: '成品打码', code: 'mobileFinishLabel', panelCode: 'FINISH_LABEL' },
      },
      // ══════════ 2026-12-05:半成品打印 / 半成品领料 / 自制料制程拍照 ══════════
      // 用户口径:①「半成品打印:在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的
      //   界面。也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」
      //   ②「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
      //   就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」
      //   ③「自制料制成拍照录入:……多个子批次号可以按顺序拍照(需要在电脑上新增并且已经保存,
      //   登录手机后才可以看到,一个子批次号有正反两面要照,然后再到下一个。并且要方便拍错修改)。」
      //
      // 页面级虚拟面板 SEMI_PRINT / SEMI_PICK(定义见后端 PagePanelRegistry)。
      // ⚠ 三条静态路径都必须排在下面 `panelx/list/:panelCode` 参数路由**之前**,
      //   否则会被通用面板列表页(PanelxList)吃掉。
      {
        path: 'panelx/list/MOBILE_SEMI_PRINT', component: () => import('@/views/mobile/MobileSemiPrint.vue'),
        meta: { title: '半成品打印', code: 'mobileSemiPrint', panelCode: 'SEMI_PRINT' },
      },
      // 半成品打印 · 单据页(?docNo=混料单号):逐件称重 + 打标签。
      //   扫码混料提交成功后自动跳到这里(见 MobileMixDoc.submit),事后也能从列表补打。
      {
        path: 'panelx/list/MOBILE_SEMI_PRINT/doc', component: () => import('@/views/mobile/MobileSemiPrintDoc.vue'),
        meta: { title: '半成品打印单', code: 'mobileSemiPrintDoc', panelCode: 'SEMI_PRINT' },
      },
      {
        path: 'panelx/list/MOBILE_WO_BOM_SHEET', component: () => import('@/views/mobile/MobileWoBomSheet.vue'),
        meta: { title: '工单物料表', code: 'mobileWoBomSheet', panelCode: 'MOBILE_WO_BOM_SHEET' },
      },
      {
        path: 'panelx/list/MOBILE_SEMI_PICK', component: () => import('@/views/mobile/MobileSemiPick.vue'),
        meta: { title: '半成品领料', code: 'mobileSemiPick', panelCode: 'SEMI_PICK' },
      },
      // 自制料制程拍照(?no=单据编号):2026-12-17 起用独立页面码 MOBILE_SELFMADE_PHOTO
      //   (定义见后端 PagePanelRegistry),组织架构「手机扫码」里才看得到并单独授权;
      //   数据与照片仍归属 RD_SELFMADE 那张单,后端同时兼容原 RD_SELFMADE 查看权。
      {
        path: 'panelx/list/MOBILE_FIRST_INSP', component: () => import('@/views/mobile/MobileMoldQuality.vue'),
        meta: { title: '首件确认', code: 'mobileFirstInsp', panelCode: 'MOBILE_FIRST_INSP', dataPanelCode: 'QC_FIRST_INSP' },
      },
      {
        path: 'panelx/list/MOBILE_LINE_PATROL', component: () => import('@/views/mobile/MobileMoldQuality.vue'),
        meta: { title: '成型巡线', code: 'mobileLinePatrol', panelCode: 'MOBILE_LINE_PATROL', dataPanelCode: 'QC_LINE_PATROL' },
      },
      {
        path: 'panelx/list/MOBILE_SELFMADE_PHOTO', component: () => import('@/views/mobile/MobileSelfmadePhoto.vue'),
        meta: { title: '自制料制程拍照', code: 'mobileSelfmadePhoto', panelCode: 'MOBILE_SELFMADE_PHOTO' },
      },
      // ══════════ 实验室记录手机登记(2026-11-09 用户口径)══════════
      // 「研发图片上的 3 个面版也要对应的做手机端,在手机扫码下面,叫实验室记录手机登记。
      //   手机端只需要实现,可以拍照上传和可以填写对应字段的内容就可以。再要一个模糊查询。
      //   还有数据要可以对应回填各自的面版…」
      // 三页共用一个组件，dataPanelCode 标识研发单据，panelCode 标识手机权限。
      // ⚠ 必须排在下面 `panelx/list/:panelCode` 参数路由**之前**(静态路径优先),否则会被当成面板码。
      {
        path: 'panelx/list/MOBILE_LAB_SPIKE_WATER',
        component: () => import('@/views/mobile/MobileLabRecord.vue'),
        meta: { title: '加标水配置记录表', code: 'mobileLabSpikeWater', panelCode: 'MOBILE_LAB_SPIKE_WATER', dataPanelCode: 'RD_SPIKE_WATER' },
      },
      {
        path: 'panelx/list/MOBILE_LAB_EQUIP_USE',
        component: () => import('@/views/mobile/MobileLabRecord.vue'),
        meta: { title: '设备使用登记表', code: 'mobileLabEquipUse', panelCode: 'MOBILE_LAB_EQUIP_USE', dataPanelCode: 'RD_EQUIP_USE' },
      },
      {
        path: 'panelx/list/MOBILE_LAB_INSTR_USE',
        component: () => import('@/views/mobile/MobileLabRecord.vue'),
        meta: { title: '仪器使用记录表', code: 'mobileLabInstrUse', panelCode: 'MOBILE_LAB_INSTR_USE', dataPanelCode: 'RD_INSTR_USE' },
      },
      // 工序流程追踪卡(2026-10-29,生产计划):日期大批次 → 小批次(工单行)→ 工序照片 → 按卡追溯。
      //   页面级虚拟面板 PROC_FLOW_CARD(定义见后端 PagePanelRegistry,不是 yj_panel 单据表);
      //   菜单项同名挂 panelCode,meta.panelCode 供路由守卫拦「直接敲 URL」。
      { path: 'prod/plan/procFlowCard', component: () => import('@/views/modules/plan/ProcFlowCard.vue'), meta: { title: '工序流程追踪卡', code: 'procFlowCard', panelCode: 'PROC_FLOW_CARD' } },
      // 烧结工艺清单 = **一个导航入口 + 两个模板 Tab**(2026-10-30 用户口径「把这个x烧结面板放到
      //   烧结面板里面去,做成一个双面板设计的一个总面板……最外的导航栏还是成型工艺清单,
      //   但是里面是两个不同的操作的面板」)。
      //   两个模板绑**不同的表**(rd_mold_proc_* / rd_x_sinter_*),各自独立建单 ——
      //   同一产品可以只填一个,也可以两个都填,所以不是一张单的两个页签。
      //   两条静态路由都指向同一容器组件 ⇒ **必须排下面 `panelx/list/:panelCode` 参数路由之前**;
      //   地址随 Tab 走(容器内 router.replace) ⇒ 刷新/收藏/分享都落在同一个 Tab。
      {
        path: 'panelx/list/RD_MOLD_PROC',
        component: () => import('@core/views/MoldProcPanel.vue'),
        props: { panelCode: 'RD_MOLD_PROC' },
        meta: { title: '烧结工艺清单', panelCode: 'RD_MOLD_PROC' },
      },
      {
        path: 'panelx/list/RD_X_SINTER',
        component: () => import('@core/views/MoldProcPanel.vue'),
        props: { panelCode: 'RD_X_SINTER' },
        meta: { title: 'X烧结工艺清单', panelCode: 'RD_X_SINTER' },
      },
      // ── 以上为远端新增(X烧结并入烧结工艺清单为双模板 Tab),与本地「工序流程追踪卡」互不冲突,两条都保留 ──
      // 自制料制程记录录入：**旧地址也指到新版横行页**（2026-11-19 用户口径：
      //   「这个先更新一下」——他打开的仍是 /panelx/list/RD_SELFMADE 的引擎版）。
      //   显式静态路由必须排在下面的参数路由之前，否则又被 PanelxList 接走。
      { path: 'panelx/list/RD_SELFMADE', component: () => import('@/views/rd/SelfmadeEntry.vue'), meta: { title: '制程记录录入', code: 'rdSelfmadeEntry', panelCode: 'RD_SELFMADE' } },
      // 混料记录 = **单据式列表**(2026-12-02 用户口径:「改成单据的记录形式,和合单生单的界面一样。
      //   单据作为父行号,每个物料单独为子行,主要是对投料数量做记录」)。
      //   原来的通用报表面板按**物料行**分页,一张单会被页边界劈成两半,所以换成专用页
      //   (按单据分页 + span-method 合并单据级列),权限仍挂 yj_panel 的 WO_MIXING_LIST。
      //   ⚠ 静态路由必须排在下面 `panelx/list/:panelCode` 参数路由**之前**,否则被 PanelxList 接走。
      {
        path: 'panelx/list/WO_MIXING_LIST',
        component: () => import('@core/views/MixRecordList.vue'),
        meta: { title: '混料记录', code: 'woMixingList', panelCode: 'WO_MIXING_LIST' },
      },
      // 自制与外购共用检验单、审核权限和单号池，列表按供应商隔离。
      { path: 'panelx/list/QC_SELF_INSP', component: PanelxList,
        props: { panelCode: 'QC_INSP', selfInspection: true },
        meta: { title: '来料检验单（自制）', code: 'qcSelfInsp', panelCode: 'QC_INSP', operationName: '新增流程' } },
      { path: 'panelx/list/:panelCode', component: PanelxList, meta: { title: '单据', operationName: '新增流程' } },
      { path: 'panelx/form/:panelCode', component: PanelxForm, meta: { title: '表单' } },
      ...flatMenus()
        .filter((m) => m.path && m.path !== '/dashboard' && m.code !== 'manufactureOrder' && m.code !== 'manufactureBoard' && m.code !== 'reworkDesk' && m.code !== 'solutionCenter' && m.code !== 'orderConvert' && m.code !== 'scheduleBoard' && m.code !== 'workOrderBoard' && m.code !== 'workOrderList' && m.code !== 'sysConsole' && m.code !== 'sysOrg' && m.code !== 'sysUsage' && m.code !== 'sysBackup' && m.code !== 'dcConfig' && m.code !== 'dcMonitor' && m.code !== 'dcStats' && m.code !== 'supplierPrint' && m.code !== 'supplierAccount' && m.code !== 'printStation' && !m.panelCode)
        .map((m) => ({
          path: m.path.slice(1),
          component: ModuleView,
          meta: { title: m.title, code: m.code },
        })),
    ],
  },
  { path: '/:pathMatch(.*)*', component: () => import('@/views/error/404.vue'), meta: { title: '404' } },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

// 路由懒加载失败(部署后旧 chunk 404 / 网络瞬断)→ 自动重载一次(2026-10-18)。
// 不处理的话:点菜单后组件永远加载不出来,界面一直停在加载态(现场看到的"转圈")。
// 重载函数由 main.js 挂在 window 上(60 秒节流 + _r 破缓存),这里只负责识别错误类型。
router.onError((err) => {
  const msg = String((err && err.message) || '')
  if (/dynamically imported module|Importing a module script failed|Loading chunk .* failed/i.test(msg)) {
    if (typeof window !== 'undefined' && window.__MES_RELOAD_ONCE__) window.__MES_RELOAD_ONCE__('route chunk: ' + msg)
  }
})

router.beforeEach(async (to) => {
  document.title = `${to.meta.title || ''} · YINJIA-MES`
  const user = useUserStore()
  // 手机端(2026-12-02):落地页 = 「手机扫码」首页,守卫里所有"送回我的桌面"的分支也一并改成 /m ——
  // 否则 APK 里会绕一圈:先是 /dashboard,发现没 DASHBOARD 权限再被弹到第一个面板,画面来回闪。
  const MOBILE = isMobileMode()
  const HOME = MOBILE ? MOBILE_HOME : '/dashboard'
  // 供应商会话(2026-10-24 用户口径「只能看到供应商采购打印面版……没有别的权限」):
  //   登录/会话还原时后端已把 visiblePanels 裁到只剩 SUPPLIER_PRINT,这里再加一道**显式出口守卫** ——
  //   敲 URL 进任何别的页面(含 /dashboard)一律送回 供应商采购打印。真正的闸门在后端
  //   SupplierPortalGuardFilter(供应商会话的 /api 请求只放行门户接口),本守卫只负责"别把人带进死路"。
  if (user.isLogin && user.supplierCode) {
    // 2026-12-15 用户口径「供应商打印的时候,对应有个历史送货单打印」⇒ 供应商门户从此有**两页**,
    // 两页互相直达,别的地址一律送回采购打印。
    return [SUPPLIER_HOME, SUPPLIER_DELIVERY_HOME].includes(to.path) ? true : SUPPLIER_HOME
  }
  if (to.path !== '/login' && !user.isLogin) return '/login'
  const rdPaper = rdFormRedirect(to)
  if (rdPaper) return rdPaper
  // 手机进入扫码页面，电脑独立页保持原入口。
  if (to.params.panelCode === 'MOBILE_WO_BOM_SHEET' || (MOBILE && to.meta.code === 'woBomSheet')) return HOME
  if (to.meta.requireAdmin && !user.isAdmin) return HOME
  // 按登录用户身上的布尔位守卫(2026-10-25):组织架构授权的页面(供应商权限配置)不是 adminOnly,
  // 判定读 user[meta.permKey](canConfigSupplierAccount),与菜单项 permKey 同源。
  if (to.meta.permKey && user.isLogin && !user[to.meta.permKey]) return HOME
  if (to.path === '/login' && user.isLogin) return HOME
  // 手机端:桌面页一律送回「手机扫码」首页(APK 里没有我的桌面;老收藏/老链接也照此纠偏)
  if (MOBILE && user.isLogin && to.path === '/dashboard') return MOBILE_HOME
  // 页面级面板守卫(2026-10-16):直接敲 URL 也要拦 —— 菜单隐藏只是显示层,
  // 订单结转/快速排产/工单排产/生产工单四个看板页面此前没有面板码,任何人都能直连。
  // 口径与菜单 LeftNav(filterMenuTree)、后端 requirePanelView 同源(visiblePanels)。
  if (user.isLogin && !canVisitPanelRoute(user, to)) return HOME
  if (!MOBILE && to.path === '/dashboard' && user.isLogin && !canViewPanel(user, 'DASHBOARD')) {
    const menus = useMenuStore()
    await menus.load()
    const home = desktopHome(user, menus.visibleTree)
    if (home) return home.path
  }
  return true
})

export default router
