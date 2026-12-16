// YINJIA-MES 菜单:面板以 HSDZ_MES yj_panel 注册表为准
// 模块:智能供应链 / 库存管理 / 生产制造 / 品质管理 / 研发管理 / 系统管理平台(原「基础档案」,2026-10-18 改名)
export const menuTree = [
  {
    code: 'dashboard',
    title: '我的桌面',
    path: '/dashboard',
    // 图标体系（2026-10-31）：同一列模块图标只用线框那一套。原来是 HomeFilled（实心），
    // 与下面 MagicStick / Notebook / Monitor 这些线框图标混排 —— 一排里唯一的实心会显得偏重。
    icon: 'House',
    panelCode: 'DASHBOARD', // 权限化:组织架构「通用·我的桌面」勾可见才显示(admin 恒可见)
  },
  {
    code: 'rd',
    title: '研发管理',
    icon: 'MagicStick',
    // 二级目录按研发流程分三组(2026-09-10 整理):项目管理 → 测试记录 → 产品文件;
    // 叶子项与分组不再混排,面板/权限/数据键均不变,只调整导航层级。
    children: [
      {
        code: 'rdProject', title: '项目管理', icon: 'DocumentAdd', children: [
          { code: 'rdApproval', title: '立项申请', path: '/panelx/list/RD_APPROVAL', icon: 'DocumentAdd', panelCode: 'RD_APPROVAL', operationName: '新增流程' },
          { code: 'rdPlan', title: '项目实施计划', path: '/panelx/list/RD_PLAN', icon: 'Calendar', panelCode: 'RD_PLAN', operationName: '新增流程' },
                    // 2026-11-19 销售问题汇总 P13：「项目进度查询改为：项目控制列表」
          { code: 'rdProgress', title: '项目控制列表', path: '/panelx/list/RD_PROGRESS', icon: 'DataLine', panelCode: 'RD_PROGRESS' },
          // 2026-10-20 用户口径:「填完立项申请提交审批后不知道文件到哪个流程了……在项目管理里面加上一个
          //   项目流程管控,通过立项申请表的编号查流程走到哪里」。只读盯单页(页面级虚拟面板 PROJECT_FLOW,
          //   定义见后端 PagePanelRegistry),按立项单号把 10 个环节逐条判出来:卡在谁手上、停留几天。
                    // 2026-11-19 销售问题汇总 P13：「项目流程管控改为：项目进度查询」
          { code: 'rdFlow', title: '项目进度查询', path: '/rd/projectFlow', icon: 'Connection', panelCode: 'PROJECT_FLOW' },
        ],
      },
      // 2026-11-06 用户口径：「现在要加新面板，这个单独做一个二级目录：样品就在研发管理里面」
      //   两张开发样品申请单（外部/内部）按《新系统-样品流程和相关表格式.xlsx》复刻。
      //   外部单走「申请→审核(刘磊)→确认(冯总)→制备→入样品仓库」，收费样品涉财务流程；
      //   内部单走「申请→确认(刘磊)」，确认后进制备、申请人不能再改。
      {
        code: 'rdSample', title: '样品', icon: 'Box', children: [
          { code: 'rdSampleExt', title: '外部-开发样品', path: '/panelx/list/RD_SAMPLE_EXT', panelCode: 'RD_SAMPLE_EXT', icon: 'DocumentAdd', operationName: '申请样品' },
          { code: 'rdSampleInt', title: '内部-开发样品', path: '/panelx/list/RD_SAMPLE_INT', panelCode: 'RD_SAMPLE_INT', icon: 'Document', operationName: '申请样品' },
          // 非开发样品申请单（2026-11-17 Excel #14）：
          //   「复制一份样品-外部开发样品单页面及入口，将名称改为外部-非开发样品申请单。
          //    1. 审批流程要求 销售有权限录单（刘磊或王光珍审核）
          //    2. 其他人有查阅权限但不能修改内容」
          //   版式复用外部开发样品单（见 PanelxList.docSheetConfig），只是面板码/表/前缀独立。
          { code: 'rdSampleNonDev', title: '外部-非开发样品', path: '/panelx/list/RD_SAMPLE_ND', panelCode: 'RD_SAMPLE_ND', icon: 'DocumentAdd', operationName: '申请样品' },
          // 样品进度跟踪（2026-11-18 用户口径，Excel #9）:「设置类似产品文件列表的进度展示……
          //   销售填写申请单之后可到此列表查询样品进展,可以看到到几级审核了」。
          //   页面级只读视图（/rd/sampleFlow,非 PanelxList 引擎列表）;panelCode 复用 RD_SAMPLE_EXT
          //   —— 权限就是那张单的查看权,省一条权限迁移。
          { code: 'rdSampleFlow', title: '样品进度跟踪', path: '/rd/sampleFlow', panelCode: 'RD_SAMPLE_EXT', icon: 'DataLine' },
        ],
      },
      // 自制料（2026-11-19 用户口径）：与「样品」平级的二级分组，两个入口 ——
      //   ① 制程记录录入（RD_SELFMADE，普通单据面板，无审批）
      //   ② 制程记录查询（/rd/selfmadeQuery，只读页，带导出/二维码）
      {
        code: 'rdSelfmade', title: '自制料', icon: 'Box', children: [
          // 2026-11-19 用户口径：「录入的面板的样式要和 excel 表的一样，横行的样式」
          //   ⇒ 录入改独立页面（横行表：一行一个子批次，材料名/主批次/录入人纵向合并），
          //     面板码仍 RD_SELFMADE（表/权限/查询都复用）。
          { code: 'rdSelfmadeEntry', title: '制程记录录入', path: '/rd/selfmadeEntry', panelCode: 'RD_SELFMADE', icon: 'DocumentAdd' },
          { code: 'rdSelfmadeQuery', title: '制程记录查询', path: '/rd/selfmadeQuery', panelCode: 'RD_SELFMADE', icon: 'Search' },
        ],
      },
      {
        code: 'rdTest', title: '测试记录', icon: 'Notebook', children: [
          {
            code: 'rdData', title: '数据记录表', icon: 'Notebook', children: [
              { code: 'rdFilterEff', title: '功能性滤效', path: '/panelx/list/RD_FILTER_EFF', panelCode: 'RD_FILTER_EFF', icon: 'Histogram' },
              { code: 'rdAlkaline', title: '碱性', path: '/panelx/list/RD_ALKALINE', panelCode: 'RD_ALKALINE', icon: 'Coin' },
              { code: 'rdMineral', title: '矿化', path: '/panelx/list/RD_MINERAL', panelCode: 'RD_MINERAL', icon: 'Odometer' },
              { code: 'rdAntibact', title: '抑菌', path: '/panelx/list/RD_ANTIBACT', panelCode: 'RD_ANTIBACT', icon: 'CircleCheck' },
              { code: 'rdScale', title: '阻垢性能', path: '/panelx/list/RD_SCALE', panelCode: 'RD_SCALE', icon: 'Minus' },
              { code: 'rdRoProtect', title: 'RO保护', path: '/panelx/list/RD_RO_PROTECT', panelCode: 'RD_RO_PROTECT', icon: 'Umbrella' },
              { code: 'rdSoak', title: '浸泡安全', path: '/panelx/list/RD_SOAK', panelCode: 'RD_SOAK', icon: 'Coffee' },
              { code: 'rdDropPrec', title: '压降、精度', path: '/panelx/list/RD_DROP_PREC', panelCode: 'RD_DROP_PREC', icon: 'Bottom' },
              // 2026-11-17 用户口径:「在数据记录表列下边使用设计库新设计一个面板,可以上传一些比较特殊
              //   的数据记录表进行保存,也可以点击预览这些文件,删除需要管理员审批…所有人只要能看这个面板
              //   就可以查看这些上传的数据记录表」。⚠ 它是**页面级视图**(路径 /rd/extraRecFile),
              //   不是 PanelxList 引擎面板 —— 上传/预览/删除审批都由专属页面 + /api/extra-rec-file 承担。
              //   panelCode 仍登记 RD_EXTRA_REC_FILE:权限矩阵与后端 requirePanelView 同源(能看才进得来)。
              { code: 'rdExtraRecFile', title: '特殊数据记录表', path: '/rd/extraRecFile', panelCode: 'RD_EXTRA_REC_FILE', icon: 'Files' },
            ],
          },
          {
            code: 'rdLab', title: '实验室使用记录表', icon: 'Flask', children: [
              { code: 'rdSpikeWater', title: '加标水配置记录表', path: '/panelx/list/RD_SPIKE_WATER', panelCode: 'RD_SPIKE_WATER', icon: 'Coin' },
              // 2026-09-30:「内部委托测试申请单」升级为**一张单三个页签**的「测试申请单」
              //   (页签 = 内部委托-测试申请单 / 销售端-测试/检测申请表 / 委托测试汇总表,
              //    按《3.实验室使用记录表\测试申请单.xlsx》3 个 sheet 复刻);面板编码 RD_DOM_TEST 不变。
              { code: 'rdDomTest', title: '测试申请单', path: '/panelx/list/RD_DOM_TEST', panelCode: 'RD_DOM_TEST', icon: 'DocumentAdd' },
              { code: 'rdEquipUse', title: '设备使用登记表', path: '/panelx/list/RD_EQUIP_USE', panelCode: 'RD_EQUIP_USE', icon: 'Monitor' },
              { code: 'rdInstrUse', title: '仪器使用记录表', path: '/panelx/list/RD_INSTR_USE', panelCode: 'RD_INSTR_USE', icon: 'Odometer' },
            ],
          },
          {
            // 2026-12-10 用户口径:「为当前的三个试验记录汇总表增加一个分类(数据记录表和实验室使用记录表
            //   这种分类),不是为这三个汇总表增加列」⇒ 三张汇总页从「实验室使用记录表」里抽出,
            //   单独成一列卡片(名称按用户 2026-12-10 追加口径定为「使用记录汇总表」)。
            // 只动**菜单分组**:页面/路由/面板码一个字节没改 ——
            //   · 测试申请汇总表复用 RD_DOM_TEST 的查看权(与测试申请单同一行授权);
            //   · 设备使用汇总表 = 页面级虚拟面板 EQUIP_SUMMARY;
            //   · 仪器使用汇总表 = 页面级虚拟面板 INSTR_SUMMARY。
            code: 'rdSummary', title: '使用记录汇总表', icon: 'DataAnalysis', children: [
              { code: 'rdTestApplySummary', title: '测试申请汇总表', path: '/qc/testApplySummary', panelCode: 'RD_DOM_TEST', icon: 'DataAnalysis' },
              { code: 'rdEquipSummary', title: '设备使用汇总表', path: '/rd/equipSummary', panelCode: 'EQUIP_SUMMARY', icon: 'DataAnalysis' },
              { code: 'rdInstrSummary', title: '仪器使用汇总表', path: '/rd/instrSummary', panelCode: 'INSTR_SUMMARY', icon: 'DataAnalysis' },
            ],
          },
        ],
      },
      {
        code: 'rdFiles', title: '产品文件', icon: 'FolderOpened', children: [
          { code: 'rdProdInfo', title: '产品信息表', path: '/panelx/list/RD_PROD_INFO', panelCode: 'RD_PROD_INFO', icon: 'Tickets' },
          // 2026-10-30 用户口径:「系统上现有的成型文件内容就是改成<烧结工艺清单>入口」
          //   ⇒ 只改**显示名**,panel_code 仍是 RD_MOLD_PROC(全前端 94 处引用它,改 code 会连锁 403/参照断链)。
          // 同日第二轮口径(用户看了效果后):「把这个x烧结面板放到烧结面板里面去,做成一个双面板设计的
          //   一个总面板……最外的导航栏还是成型工艺清单,但是里面是两个不同的操作的面板」
          //   ⇒ **只保留这一个入口**,X烧结工艺清单不再单独占菜单项,而是本页面内的第二个 Tab
          //   (容器组件 @core/views/MoldProcPanel.vue,两条静态路由都指向它)。
          //   3 页不变:成型工艺清单 / 成型配方 / 修订记录。
          // 成型工艺清单(原显示名) = 页1 工艺清单 + 页2 成型配方(2026-09-11 起 RD_MOLD_FORMULA 并入其第 2 页签)
          { code: 'rdMoldProc', title: '烧结工艺清单', path: '/panelx/list/RD_MOLD_PROC', panelCode: 'RD_MOLD_PROC', icon: 'SetUp' },
          // 2026-09-11 下线(并入 RD_MOLD_PROC 第 2 页签):yj_panel/yj_field/yj_role_panel 行保留,
          // 面板配置与保存链路都还在,需要恢复入口时放开本行即可。
          // { code: 'rdMoldFormula', title: '成型配方', path: '/panelx/list/RD_MOLD_FORMULA', panelCode: 'RD_MOLD_FORMULA', icon: 'Coin' },
          { code: 'rdSpecDoc', title: '规格书', path: '/panelx/list/RD_SPEC_DOC', panelCode: 'RD_SPEC_DOC', icon: 'Document' },
          // 2026-09-11 下线(并入 RD_ASM_PROC 第 2 页签):同上,行保留、配置保留,放开本行即恢复。
          // { code: 'rdAsmBom', title: '组装BOM表', path: '/panelx/list/RD_ASM_BOM', panelCode: 'RD_ASM_BOM', icon: 'Grid' },
          // 组装工艺清单 = 页1 关键工序控制清单 + 页2 组装BOM表(物料清单 + 修订记录)
          { code: 'rdAsmProc', title: '组装工艺清单', path: '/panelx/list/RD_ASM_PROC', panelCode: 'RD_ASM_PROC', icon: 'Operation' },
          { code: 'rdInspPlan', title: '出货检验计划表', path: '/panelx/list/RD_INSP_PLAN', panelCode: 'RD_INSP_PLAN', icon: 'CircleCheck' },
          // 2026-09-18 新增(研发管理 × 产品开发最新设计):
          //   · 产品文件列表 —— 设计《产品开发系统需求汇总》sheet「文件汇总表」;
          //     **只读派生视图**(产品×4文件 开发状态矩阵),数据源与产品信息表侧栏「产品开发」同一份
          //   · 样品编号表(RD_SAMPLE_NO)于 2026-09-30 **下架**:用户口径「样品编号表删掉」。
          //     面板元数据/字段/权限已清(tools/migrate-drop-sample-no-panel-2026-09-30.sql),
          //     rd_sample_no_head / rd_sample_no_detail 两张数据表**保留**留档;
          //     代码里的样品编号唯一性校验与归档登记同批移除。
          //     要恢复:反向重跑该脚本(元数据)+ 放开本行 + 恢复那两处代码。
          { code: 'rdProdDocList', title: '产品文件列表', path: '/panelx/list/RD_PROD_DOCLIST', panelCode: 'RD_PROD_DOCLIST', icon: 'Grid' },
          // 2026-11-12 用户口径:「文件管理的流程管控面板没有在服务器上…好像有缺失」——
          //   该页 /rd/productFlow 2026-11-11 就做了，但**只挂在产品文件列表的侧栏按钮**上
          //   （点开 window.open 新标签页），左侧菜单里查不到 ⇒ 用户的结论是"服务器上没有这个面板"。
          //   这里补一条菜单项，与「项目管理 → 项目流程管控」平级对应（一个是项目流程、一个是产品文件流程）。
          //   panelCode 复用 RD_PROD_DOCLIST：本页的数据源就是产品文件列表的同一份派生数据
          //   （GET /px/rdDevOverview），看得到产品文件列表的人才该看到它，不必新造一套授权。
          // 2026-12-12 用户口径：「研发管理模块的产品文件流程管控的名字改为产品进度查询」
          //   ⇒ 只改**显示名**（菜单/页签标题）；路由 path、code、panelCode 一律不动，
          //     历史链接、权限与埋点都不受影响。
          { code: 'rdProductFlow', title: '产品进度查询', path: '/rd/productFlow', panelCode: 'RD_PROD_DOCLIST', icon: 'Connection' },
          // 2026-09-21 新增:产品变更申请单(RD_CHANGE,YJ-QR-130《KPC变更申请通知单》)——
          // 产品变更**走单**的载体:发起人建单 → 各受控文件勾选 → 部门按账号填本部门栏 →(需会签时)会签
          // → 冯总(admin)审批 → 生效即按勾选文件建下一版草稿并通知责任人重走受控审核。
          // 归「产品文件」组:它改的就是这四个受控文件,与产品信息表/四文件同一族。
          { code: 'rdChange', title: '产品变更申请单', path: '/panelx/list/RD_CHANGE', panelCode: 'RD_CHANGE', icon: 'Refresh' },
        ],
      },
      {
        // 共享文件(2026-09-17):全公司共享资料库(标准/测试报告/认证报告),专用视图非面板引擎;
        // 权限走 yj_role_panel(全员默认 view 查阅,上传/改/删=组织架构按角色勾 add/edit/delete)
        code: 'rdShare', title: '共享文件', icon: 'Folder', children: [
          { code: 'rdShareFile', title: '共享文件库', path: '/rd/shareFile', panelCode: 'RD_SHARE_FILE', icon: 'Collection' },
        ],
      },
    ],
  },
  {
    code: 'scm',
    title: '智能供应链',
    icon: 'Connection',
    children: [
      {
        code: 'sales',
        title: '销售管理',
        icon: 'ShoppingCart',
        children: [
          {
            // ⚠ 节点 code 必须**全树唯一**(2026-10-23 菜单设计落地时修):它是 Vue 的 `:key`、
            //   el-tree 的 node-key,也是覆盖表 `yj_menu_node.menu_code` 的主键。此前销售/采购/库存核算
            //   三个模块里各有一个 `doc`/`detail`/`stats`,质检的 `process` 又与「工序 OP」叶子重名
            //   ⇒ 菜单设计器的合并(Map by code)会吃掉其中一项。这里一律加上所属模块前缀。
            code: 'salesDoc', title: '单据', children: [
              { code: 'soOrder', title: '销售订单', path: '/panelx/list/SO_ORDER', icon: 'Tickets', panelCode: 'SO_ORDER', operationName: '新增流程' },
            ],
          },
          {
            code: 'salesDetail', title: '明细表', children: [
              { code: 'soDetail', title: '销售订单明细表', path: '/panelx/list/SALES_ORDER_DETAIL', panelCode: 'SALES_ORDER_DETAIL', icon: 'List' },
            ],
          },
          {
            code: 'salesStats', title: '统计表', children: [
              { code: 'soStats', title: '销售订单统计表', path: '/panelx/list/SALES_ORDER_STATS', panelCode: 'SALES_ORDER_STATS', icon: 'Histogram' },
            ],
          },
        ],
      },
      {
        code: 'purchase',
        title: '采购管理',
        icon: 'ShoppingCart',
        children: [
          {
            code: 'purchaseDoc', title: '单据', children: [
              // 2026-10-08 下架:请购单(PU_REQ)—— 用户口径「请购单不需要」。
              // 面板/字段/授权/译名与 bd_pu_req+bl_pu_req 两张表已整体删除
              // (tools/migrate-drop-extra-docs-pu-req-20261008.sql),不是摘菜单,放开注释也恢复不了;
              // 回退:跑 tools/archive/_panel-age/_backup-20261008/restore-metadata.sql + 重建两张表。
              { code: 'puOrder', title: '采购订单', path: '/panelx/list/PU_ORDER', icon: 'Tickets', panelCode: 'PU_ORDER', operationName: '新增流程' },
              // ⚠ 「供应商采购打印」不放这里 —— 2026-10-25 用户口径「放在供应商门户下面」,
              //   已移到本组下方的「供应商门户」组(见该组注释)。
              // 特采单(2026-10-19 用户口径「特采单归供应链的采购管理的目录下,不要在品质管理的目录下」)
              // **2026-11-28 撤回该口径**:用户要求「先将特采单改为不合格品处理单(来料),放在品质的来料检验里面」
              // ⇒ 面板已正名 不合格品处理单(来料),入口搬到 品质管理 > 来料品质(见下方 incoming 组);
              // 面板编码 QC_TC_IN / 路径 / 表 / 前缀 TCI / 权限行仍然一个字节没动,只改导航父节点与标题。
            ],
          },
          // 2026-10-18 用户口径「为采购订单补齐,采购订单明细表与采购订单统计表」——
          // 照「销售管理」同款三段式(单据 → 明细表 → 统计表)把采购订单补全:
          //   · 明细表 PU_ORDER_DETAIL:头×行逐行展开(v_pu_order_detail);
          //   · 统计表 PU_ORDER_STATS :按 供应商 × 物料 聚合(v_pu_order_stats,「订单数」=不同单据数)。
          // 两者都是 flat 只读报表,不改任何业务表、不动采购订单面板本身
          // (tools/migrate-pu-order-detail-stats-20261018.sql)。
          {
            code: 'purchaseDetail', title: '明细表', children: [
              { code: 'puDetail', title: '采购订单明细表', path: '/panelx/list/PU_ORDER_DETAIL', panelCode: 'PU_ORDER_DETAIL', icon: 'List' },
            ],
          },
          {
            code: 'purchaseStats', title: '统计表', children: [
              { code: 'puStats', title: '采购订单统计表', path: '/panelx/list/PU_ORDER_STATS', panelCode: 'PU_ORDER_STATS', icon: 'Histogram' },
            ],
          },
          // 供应商门户(2026-10-24 用户口径「采购管理里面多增加俩个面版,一个是供应商采购打印面版,
          //   一个是供应商权限配置。供应商可以通过登录供应商配置的账号登录进来,只能看到供应商采购打印面版
          //   (和对应供应商编码的数据)……没有别的权限」;2026-10-25「放在供应商门户下面」):
          //   · 供应商采购打印 = **独立面板 SUPPLIER_PU_ORDER** —— 采购订单的只读元数据副本
          //     (同一张 bd_pu_order/bl_pu_order,字段逐列复制),工具栏只有「查询 + 打印」。
          //     供应商登录后菜单树只剩这一条;数据由 QueryService.enforceSupplierScope 在服务端
          //     按登录态供应商编码强制过滤(前端传什么都不采信),
          //     硬闸门是 SupplierPortalGuardFilter(供应商会话其余 /api 一律 403)。
          //   · 供应商权限配置 = SUPPLIER_ACCOUNT:**管理员 ∪ 组织架构里给该角色勾了「配置供应商账号」
          //     的账号**都能进(菜单显隐按 user.canConfigSupplierAccount,路由守卫同源,
          //     后端真闸门 SupplierPortalService.requireAccountConfig,词 = supplier)。
          {
            code: 'supplier', title: '供应商门户', icon: 'User', children: [
              { code: 'supplierPrint', title: '供应商采购打印', path: '/scm/supplierPrint', icon: 'Printer', panelCode: 'SUPPLIER_PU_ORDER' },
              // 历史送货单打印(2026-12-15 第二轮用户口径「做成一个按钮跳转的形式」):**不占菜单** ——
              //   入口 = 「供应商采购打印」工具栏那颗「历史送货单打印」按钮(PanelxList → router.push)。
              //   路由 /scm/supplierDeliveryNotes 保留,供应商守卫放行这两页。
              { code: 'supplierAccount', title: '供应商权限配置', path: '/scm/supplierAccount', panelCode: 'SUPPLIER_ACCOUNT', icon: 'Key', permKey: 'canConfigSupplierAccount' },
            ],
          },
        ],
      },
    ],
  },
  // 2026-10-18 用户口径:「智能供应链里面的 库存核算/库存明细/库存统计/库存报表,单独提出来
  //   写在一个和智能供应链同一级下的目录(新建为)库存管理」。
  //   ⇒ 四个分组**原样整体搬移**(面板编码、路径、权限行、图标、组内叶子顺序都一个字节没动),
  //     只是在导航树上从「智能供应链」的二级提到了**同级的独立一级目录**。
  //   ⚠ 组 code(invAcct/invDetail/invStats/invReports)与叶子 code 保持原值 —— 页签恢复(stores/tabs)、
  //     左栏展开记忆、`数据字典`/面板权限里按 code 的引用都不受影响;智能供应链随之只剩 销售管理 / 采购管理。
  {
    code: 'inv',
    // 2026-10-20 用户口径「把库存管理名字改为 WMS管理」:只改显示标题,
    // 一级目录 code 仍是 'inv'(路由/展开态/页签/权限词都不按标题走),
    // 权限矩阵的分组名由后端 ReportService.navGroup + yj_panel.module_group 同步改。
    title: 'WMS管理',
    icon: 'Box',
    children: [
      {
        code: 'invAcct',
        title: '库存核算',
        icon: 'Box',
        children: [
          {
            code: 'invAcctDoc', title: '单据', children: [
              // 送料暂收单:面板编码 QC_RECV(2026-09-20 由 SL_RECV 改名,物理表仍 sl_recv/sl_recv_detail,单据前缀 SL)
              { code: 'slRecv', title: '送料暂收单', path: '/panelx/list/QC_RECV', icon: 'Download', panelCode: 'QC_RECV', operationName: '新增流程' },
              { code: 'qcReturn', title: '暂收退料单', path: '/panelx/list/QC_RETURN', icon: 'RefreshLeft', panelCode: 'QC_RETURN', operationName: '新增流程' },
              { code: 'purchaseIn', title: '采购入库单', path: '/panelx/list/PURCHASE_IN', icon: 'Download', panelCode: 'PURCHASE_IN', operationName: '新增流程' },
              { code: 'finishBin', title: '成品单分仓', path: '/panelx/list/FINISH_BIN', icon: 'Box', panelCode: 'FINISH_BIN' },
              { code: 'finishIn', title: '产成品入库单', path: '/panelx/list/FINISH_IN', icon: 'Download', panelCode: 'FINISH_IN', operationName: '新增流程' },
              // 2026-10-14 恢复:其他入库单(OTHER_IN)—— 面板/表/视图按金蝶字段重建 + 接入转ERP
              // (migrate-other-docs-rebuild-20261014.sql);委外入库单(OUTSOURCE_IN)仍保持 2026-10-08 下架状态。
              { code: 'otherIn', title: '其他入库单', path: '/panelx/list/OTHER_IN', icon: 'Download', panelCode: 'OTHER_IN', operationName: '新增' },
              { code: 'saleOut', title: '销售出库单', path: '/panelx/list/SALE_OUT', icon: 'Upload', panelCode: 'SALE_OUT', operationName: '新增流程' },
              // 销售退货单(2026-11-13 新增):金蝶有、MES 缺的退货类单据之一,
              // 面板/表/字段由 tools/migrate-return-docs-20261113.sql 按 sal_in_bound 键集克隆销售出库单;
              // 紧跟销售出库单(一出一进配成对,找单的人不会跑错组)。
              { code: 'saleIn', title: '销售退货单', path: '/panelx/list/SALE_IN', icon: 'RefreshLeft', panelCode: 'SALE_IN', operationName: '新增流程' },
              { code: 'materialOut', title: '生产领料单', path: '/panelx/list/MATERIAL_OUT', icon: 'Upload', panelCode: 'MATERIAL_OUT', operationName: '新增流程' },
              // 生产退料单(2026-11-13 新增):金蝶 inv_pick_ret,MES 侧与生产领料单成对(领/退同组)。
              { code: 'materialRet', title: '生产退料单', path: '/panelx/list/MATERIAL_RET', icon: 'RefreshLeft', panelCode: 'MATERIAL_RET', operationName: '新增流程' },
              // ══════════ 2026-11-17:生产领料明细表 / 生产退料明细表 已移到「库存明细」组 ══════════
              // 用户口径:「图二红框的两个明细表要放在库存明细里面」——
              //   PROD_PICK_LIST(生产领料明细表)与 PROD_RET_LIST(生产退料明细表)
              //   是**只读明细报表**,与「库存明细」组的其它明细表同类,不该混在「库存核算」的单据里。
              //   ⇒ 入口搬到下方 invDetail 组(紧挨 生产领料单明细表 / 生产退料单明细表),
              //     面板码 / 路径 / 数据源 / 权限行 / 叶子 code 一个字节没动。
              // 2026-10-14 恢复:其他出库单(OTHER_OUT)—— 同其他入库单;委外发料单(OUTSOURCE_ISSUE)仍保持下架。
              { code: 'otherOut', title: '其他出库单', path: '/panelx/list/OTHER_OUT', icon: 'Upload', panelCode: 'OTHER_OUT', operationName: '新增' },
              // 2026-10-18 新增:调拨单 / 盘点单 —— 库存核算里两张**会改 kucun** 的单据
              // (调拨=仓库间移库双腿过账;盘点=按实盘差异调平)。面板/表/视图见
              // tools/migrate-transfer-stocktake-20261018.sql,记账见 StockLedgerService.applyTransfer/applyStocktake。
              { code: 'transfer', title: '调拨单', path: '/panelx/list/TRANSFER', icon: 'Switch', panelCode: 'TRANSFER', operationName: '新增' },
              { code: 'stocktake', title: '盘点单', path: '/panelx/list/STOCKTAKE', icon: 'DocumentChecked', panelCode: 'STOCKTAKE', operationName: '新增' },
            ],
          },
        ],
      },
      {
        code: 'invDetail',
        title: '库存明细',
        icon: 'List',
        children: [
          { code: 'purchaseInDetail', title: '采购入库单明细表', path: '/panelx/list/PURCHASE_IN_DETAIL', panelCode: 'PURCHASE_IN_DETAIL', icon: 'List' },
          { code: 'finishStock', title: '成品批次仓位明细', path: '/panelx/list/FINISH_STOCK', panelCode: 'FINISH_STOCK', icon: 'List' },
          { code: 'finishPickLog', title: '成品扫码出库记录', path: '/panelx/list/FINISH_PICK_LOG', panelCode: 'FINISH_PICK_LOG', icon: 'List' },
          { code: 'finishMoveLog', title: '扫码调拨仓位记录', path: '/panelx/list/FINISH_MOVE_LOG', panelCode: 'FINISH_MOVE_LOG', icon: 'List' },
          { code: 'finishInDetail', title: '产成品入库单明细表', path: '/panelx/list/FINISH_IN_DETAIL', panelCode: 'FINISH_IN_DETAIL', icon: 'List' },
          // 2026-10-14 恢复:其他入库单/其他出库单 明细表(视图已随 migrate-other-docs-rebuild-20261014.sql 重建)
          { code: 'otherInDetail', title: '其他入库单明细表', path: '/panelx/list/OTHER_IN_DETAIL', panelCode: 'OTHER_IN_DETAIL', icon: 'List' },
          { code: 'otherOutDetail', title: '其他出库单明细表', path: '/panelx/list/OTHER_OUT_DETAIL', panelCode: 'OTHER_OUT_DETAIL', icon: 'List' },
          { code: 'saleOutDetail', title: '销售出库单明细表', path: '/panelx/list/SALE_OUT_DETAIL', panelCode: 'SALE_OUT_DETAIL', icon: 'List' },
          { code: 'saleInDetail', title: '销售退货单明细表', path: '/panelx/list/SALE_IN_DETAIL', panelCode: 'SALE_IN_DETAIL', icon: 'List' },
          { code: 'materialOutDetail', title: '生产领料单明细表', path: '/panelx/list/MATERIAL_OUT_DETAIL', panelCode: 'MATERIAL_OUT_DETAIL', icon: 'List' },
          // 生产领料明细表(2026-10-22 建面板,2026-11-16 改名,2026-11-17 由「库存核算」移入本组):
          //   只读报表,形态对齐「混料记录」—— flat + 报表,面板码 PROD_PICK_LIST,
          //   数据源 = 包装视图 v_prod_pick_list(dbo.outh 里 src=6「材料出库」且未删除的行,
          //   即 SCLL-* 生产领料单)。面板/视图/译名/授权见 tools/migrate-prod-pick-outh-20261022.sql。
          //   位置钉在「生产领料单明细表」之后:领料明细与材料出库明细本来就是同一批单的一体两面。
          { code: 'prodPickList', title: '生产领料明细表', path: '/panelx/list/PROD_PICK_LIST', icon: 'List', panelCode: 'PROD_PICK_LIST' },
          { code: 'materialRetDetail', title: '生产退料单明细表', path: '/panelx/list/MATERIAL_RET_DETAIL', panelCode: 'MATERIAL_RET_DETAIL', icon: 'List' },
          // 生产退料明细表(2026-11-16 新增,2026-11-17 由「库存核算」移入本组):数据源 = 包装视图 v_prod_ret_list,
          //   即生产退料单(bd_material_ret 头 + bl_material_ret 行)逐行展开。
          //   ⚠ 与领料那张的取数差别是**刻意的**:手机扫码从 2026-10-30 第三轮起不再预生成
          //   「0 数量的退料草稿」,只有现场真的退料才生一张生产退料单 —— 所以这里天然只列
          //   「生成过退料单」的单据,不必也不该去补「每张领料单都有一行」。
          //   多带一列「工单号」:手机扫码是扫工单号起手的,2026-11-13 起退料单上也写了工单号/工单行号。
          { code: 'prodRetList', title: '生产退料明细表', path: '/panelx/list/PROD_RET_LIST', icon: 'List', panelCode: 'PROD_RET_LIST' },
          // 2026-10-18 新增:调拨单/盘点单明细表(视图 v_transfer_detail / v_stocktake_detail)
          { code: 'transferDetail', title: '调拨单明细表', path: '/panelx/list/TRANSFER_DETAIL', panelCode: 'TRANSFER_DETAIL', icon: 'List' },
          { code: 'stocktakeDetail', title: '盘点单明细表', path: '/panelx/list/STOCKTAKE_DETAIL', panelCode: 'STOCKTAKE_DETAIL', icon: 'List' },
        ],
      },
      {
        code: 'invStats',
        title: '库存统计',
        icon: 'Histogram',
        children: [
          { code: 'purchaseInStats', title: '采购入库单统计表', path: '/panelx/list/PURCHASE_IN_STATS', panelCode: 'PURCHASE_IN_STATS', icon: 'Histogram' },
          { code: 'finishInStats', title: '产成品入库单统计表', path: '/panelx/list/FINISH_IN_STATS', panelCode: 'FINISH_IN_STATS', icon: 'Histogram' },
          // 2026-10-14 恢复:其他入库单/其他出库单 统计表(视图已随 migrate-other-docs-rebuild-20261014.sql 重建)
          { code: 'otherInStats', title: '其他入库单统计表', path: '/panelx/list/OTHER_IN_STATS', panelCode: 'OTHER_IN_STATS', icon: 'Histogram' },
          { code: 'otherOutStats', title: '其他出库单统计表', path: '/panelx/list/OTHER_OUT_STATS', panelCode: 'OTHER_OUT_STATS', icon: 'Histogram' },
          { code: 'saleOutStats', title: '销售出库单统计表', path: '/panelx/list/SALE_OUT_STATS', panelCode: 'SALE_OUT_STATS', icon: 'Histogram' },
          { code: 'saleInStats', title: '销售退货单统计表', path: '/panelx/list/SALE_IN_STATS', panelCode: 'SALE_IN_STATS', icon: 'Histogram' },
          { code: 'materialOutStats', title: '生产领料单统计表', path: '/panelx/list/MATERIAL_OUT_STATS', panelCode: 'MATERIAL_OUT_STATS', icon: 'Histogram' },
          { code: 'materialRetStats', title: '生产退料单统计表', path: '/panelx/list/MATERIAL_RET_STATS', panelCode: 'MATERIAL_RET_STATS', icon: 'Histogram' },
          // 2026-10-18 新增:调拨单/盘点单统计表(视图 v_transfer_stats / v_stocktake_stats)
          { code: 'transferStats', title: '调拨单统计表', path: '/panelx/list/TRANSFER_STATS', panelCode: 'TRANSFER_STATS', icon: 'Histogram' },
          { code: 'stocktakeStats', title: '盘点单统计表', path: '/panelx/list/STOCKTAKE_STATS', panelCode: 'STOCKTAKE_STATS', icon: 'Histogram' },
        ],
      },
      {
        // 库存报表(四张核心库存报表集中入口)
        code: 'invReports',
        title: '库存报表',
        icon: 'DataAnalysis',
        children: [
          // 库存状况表:实时聚合 8 类出入库单据行的现存量/结存金额(自库存统计组迁入)
          { code: 'stockBalance', title: '库存状况表', path: '/panelx/list/STOCK_BALANCE', panelCode: 'STOCK_BALANCE', icon: 'DataAnalysis' },
          // 库存台账:8类出入库行级流水+按仓库+存货滚动结存(v_stock_ledger)
          { code: 'stockLedger', title: '库存台账', path: '/panelx/list/STOCK_LEDGER', panelCode: 'STOCK_LEDGER', icon: 'Notebook' },
          // 收发存汇总表:按仓库+存货+期次聚合的期初/本期收入发出/期末(v_stock_summary)
          { code: 'stockSummary', title: '收发存汇总表', path: '/panelx/list/STOCK_SUMMARY', panelCode: 'STOCK_SUMMARY', icon: 'DataAnalysis' },
          // 库存明细(2026-10-15):**直读结存表 kucun**(物料×仓库×批号一行:累计入库量/累计出库量/现存量/结存单价)。
          // 与上面三张的区别:那三张读 v_stock_* 流水视图,2026-10-14 的金蝶期初(2004 行)只写进 kucun 没写流水,
          // 流水口径合计为负 ⇒ 「现在还有多少货」只有这张答得出(见 tools/migrate-stock-detail-panel.sql 头注)。
          { code: 'stockDetail', title: '库存明细', path: '/panelx/list/STOCK_DETAIL', panelCode: 'STOCK_DETAIL', icon: 'List' },
        ],
      },
      {
        // 条码管理(2026-10-18):《【附件一】智慧工厂系统明细清单》WMS 的三条「条码管理」。
        // 形态 = 三个**只读报表面板**(flat,一批一码/批次码),不是扫码作业:
        //   材料仓 ← 采购入库单 头行(材料入库的正式单据)
        //   半成品仓 ← 报工派生(scjl 工序=成型/切炭;**未进库存**,面板列里明写数据来源)
        //   成品仓 ← 产成品入库单 头行
        // 码内容 = 编码|批号。箱码/托盘码/序列号与「扫码出入库过账」属下一阶段(需扫码页 + 端点),
        // 现状与缺口见 docs/design/智慧工厂清单差距分析.md §1.8/1.9/1.10。
        code: 'barcode',
        title: '条码管理',
        icon: 'Grid',
        children: [
          { code: 'barcodeMat', title: '材料仓条码管理', path: '/panelx/list/BARCODE_MAT', panelCode: 'BARCODE_MAT', icon: 'Tickets' },
          { code: 'barcodeWip', title: '半成品仓条码管理', path: '/panelx/list/BARCODE_WIP', panelCode: 'BARCODE_WIP', icon: 'Box' },
          { code: 'barcodeFin', title: '成品仓条码管理', path: '/panelx/list/BARCODE_FIN', panelCode: 'BARCODE_FIN', icon: 'Finished' },
          // ══════════ 2026-11-18:三个扫码入口已删除 ══════════
          // 用户口径:「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除」。
          // 一并撤掉的不只是菜单:页面(views/scm/ScanPick|WorkOrderPick|PickScanLog.vue)、
          // 路由、后端端点(/px/woPick/*)、页面级面板码(BARCODE_SCAN_PICK / WORK_ORDER_PICK)
          // 与它们的 yj_role_panel 授权行都清了 —— 只删菜单会让权限矩阵里留一张点开 404 的面板。
          // 作业能力没丢:「工单扫码领料」升级成「手机扫码 → 扫码混料」(落混料记录 + 自动打印/补打印),
          // 「扫码领料」按批号找库存那套并入「手机扫码 → 其他领料」。见 docs/development/扫码混料-20261118.md。
        ],
      },
    ],
  },
  // ══════════ 手机扫码(2026-10-30 新增一级目录,与「生产计划」平级)══════════
  // 用户口径:「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』(和生产计划平级)
  //   导航下。工序报工不变。生产领料重写。」
  //
  // 为什么单独一个一级目录:这两页是**车间现场的手机作业页**(扫码枪/手机相机),
  //   不是生管在电脑上排产/看板那一类「生产计划」工作;混在「生产计划」里现场要翻两层才能点到。
  //
  // 与旧位置的关系(可回滚):
  //   · 两个叶子原先在「生产计划」组(prodPick 2026-10-20 / prodReport 2026-10-21),本批整组搬到这里;
  //   · code 与 panelCode 一并换新(MOBILE_PICK / MOBILE_REPORT)—— 面板码要跟一级模块走,
  //     权限矩阵按 PagePanelRegistry 的 module 分组,旧码 PROD_PICK / PROD_REPORT 在后端登记为**别名**,
  //     既有 yj_role_panel 授权行与译名继续有效(不会因为改名把已授权账号挡在门外);
  //   · 旧地址 /panelx/list/PROD_PICK、/panelx/list/PROD_REPORT 在 router 里保留为重定向。
  // 生产领料三页(生成 → 列表 → 单据)同属本页面的内部步骤,不进菜单:
  //   生产领料申请与仓库分次发料为两个独立页面。
  {
    code: 'mobileScan',
    title: '手机扫码',
    icon: 'FullScreen',
    children: [
      // ══ 生产扫码登记(2026-11-09 用户口径:「手机扫码下面原来的四个面版对加一个父目录叫生产扫码登记。
      //    和实验室手机登记在同一级。」)══
      // **只是加了一层分组**:四个叶子的 code / panelCode / path / 图标 / 顺序一个字节没动
      // (菜单覆盖表 yj_menu_node 按 code 认、页签恢复按 path 认、权限按 panelCode 认,都不受影响)。
      {
        code: 'prodScanReg',
        title: '生产扫码登记',
        icon: 'Memo',
        children: [
          // 生产申请、仓库发料、生产退料独立授权，各自保留原地址和单据数据键。
          { code: 'mobilePickCreate', title: '生产领料申请', path: '/panelx/list/MOBILE_PICK_CREATE', panelCode: 'MOBILE_PICK_CREATE', icon: 'DocumentAdd' },
          { code: 'mobilePick', title: '仓库发料', path: '/panelx/list/MOBILE_PICK', panelCode: 'MOBILE_PICK', icon: 'ShoppingCart' },
          // 生产退料按已审核出库行核销。
          { code: 'mobileReturn', title: '生产退料', path: '/panelx/list/MOBILE_RETURN', panelCode: 'MOBILE_RETURN', icon: 'RefreshLeft' },
          // 其他领料 / 其他退料(2026-11-16 新增)。用户口径:「手机端再做一个其他领料和其他退料……
          //   都是直接扫物料二维码进行的。扫完几个二维码后,可以点提交。就生成了,之后重新扫就是另一个单据了」。
          //   · 其他领料 → 其他出库单 OTHER_OUT(扣库存;三问确认时用户勾的就是这条)
          //   · 其他退料 → 生产退料单 MATERIAL_RET,业务类型仍写「生产退料」
          //   · 两页共用 views/mobile/MobileOtherScan.vue,side 由路由 props 钉死;
          //     菜单叶子挂**目标单据的面板码**(不是新开的页面码),所以角色的单据权限一变,入口跟着变。
          //   顺序:紧跟「生产领料」—— 先按工单领(主路径),再是随手领/随手退(补充路径)。
          { code: 'mobileOtherPick', title: '其他领料', path: '/panelx/list/MOBILE_OTHER_PICK', panelCode: 'OTHER_OUT', icon: 'Upload' },
          { code: 'mobileOtherRet', title: '其他退料', path: '/panelx/list/MOBILE_OTHER_RET', panelCode: 'MATERIAL_RET', icon: 'RefreshLeft' },
          // 扫码混料(2026-11-18 用户口径:「在手机扫码里面加一个扫码混料的面版。逻辑:扫工单码,带出一级BOM
          //   (就是物料清单,之前生产领料的是组装物料清单),逐项扫物料码,自动获取电子秤的数量……
          //   提交保存一笔,全部扫完,整单保存。保存后自动打印,并且保留单据,重新扫码后进入可以补打印。」)。
          //   · 落库 = 混料记录 wo_mixing_list(「生产过程 → 混料记录」的底表,保存后电脑端立刻可查);
          //   · 与「生产领料」的取料差别是刻意的:领料读《组装物料清单》,混料读《物料清单》;
          //   · **2026-12-06 口径变更**:手机端不再打混料报表 —— 提交只落库,然后直接跳半成品称重/打标页。
          // 位置:紧跟「其他退料」之后 —— 混料是首道工序,与其他扫码登记同属现场作业页。
          { code: 'mobileMixScan', title: '扫码混料', path: '/panelx/list/MOBILE_MIX_SCAN', panelCode: 'MIX_SCAN', icon: 'ScaleToOriginal' },
          // 混料完成确认 / 混料记录扫码(2026-12-07 新增;与「扫码混料」同一张面板 MIX_SCAN,
          // 不新增面板、不重发权限):
          //   · 混料完成确认:已提交 + 确认人为空的单列出来,点确认 → 确认人写成本账号(提交时不再写确认人);
          //   · 混料记录扫码:扫半成品标识卡二维码(物料编码|批次号|重量)→ 反查混料记录详情。
          { code: 'mobileMixConfirm', title: '混料完成确认', path: '/panelx/list/MOBILE_MIX_CONFIRM', panelCode: 'MIX_SCAN', icon: 'Select' },
          { code: 'mobileMixQuery', title: '混料记录扫码', path: '/panelx/list/MOBILE_MIX_QUERY', panelCode: 'MIX_SCAN', icon: 'Search' },
          { code: 'mobileFrameLabel', title: '灌料打标', path: '/panelx/list/MOBILE_FRAME_LABEL', panelCode: 'SEMI_PRINT', icon: 'Printer' },
          // 半成品领料(2026-12-05 新增)。用户口径:
          //   「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
          //    就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」
          //   · 页面级虚拟面板 SEMI_PICK(见后端 PagePanelRegistry),地址在 router 里是静态路由;
          //   · 电脑端记录表是 yj_panel 的 SEMI_PICK_LIST,挂在「生产过程」组(与混料记录挨着)。
          //   · 「半成品打印」不再单独占一个菜单(2026-12-06 用户口径:「把扫码混料和半成品打印合并成
          //     扫码混料就行」):混料提交后自动进那一单的称重/打标页,补打从「扫码混料」页里的入口进
          //     (路由 /panelx/list/MOBILE_SEMI_PRINT|MOBILE_SEMI_PRINT/doc 仍然在,只是不在左栏菜单里)。
          { code: 'mobileWoBomSheet', title: '工单物料表', path: '/panelx/list/MOBILE_WO_BOM_SHEET', panelCode: 'WO_BOM_SHEET', icon: 'Printer' },
          { code: 'mobileSemiPick', title: '半成品领料', path: '/panelx/list/MOBILE_SEMI_PICK', panelCode: 'SEMI_PICK', icon: 'Box' },
          // 工序报工(2026-10-21 原样搬迁,页面逻辑一行不动):扫工单码 → 选工序 → 填完工数量 →
          //   提交即报工并审核;工序进度/当前工序由既有审核钩子推进。
          { code: 'mobileReport', title: '工序报工', path: '/panelx/list/MOBILE_REPORT', panelCode: 'MOBILE_REPORT', icon: 'Memo' },
          { code: 'mobileFinishPick', title: '成品扫码出库', path: '/panelx/list/MOBILE_FINISH_PICK', panelCode: 'FINISH_PICK', icon: 'Upload' },
          { code: 'mobileFinishMove', title: '扫码调拨仓位', path: '/panelx/list/MOBILE_FINISH_MOVE', panelCode: 'FINISH_MOVE', icon: 'Switch' },
          { code: 'mobileFinishLabel', title: '成品打码', path: '/panelx/list/MOBILE_FINISH_LABEL', panelCode: 'FINISH_LABEL', icon: 'PriceTag' },
          // 自动打印站点(2026-10-30,用户口径「单独配一个自动打印的面版(这个面版是电脑上的)。
          //   只要这个面版配置参数并且设置成打开,然后在手机打印的时候就可以关联这个打开了面版参数的
          //   电脑,这台电脑连接的打印机就会自动打印」):电脑上打开的一页,选打印机 + 开关自动打印 +
          //   常驻轮询接单。**普通站点配置页** —— 每台电脑各自设置自己那台打印机,
          //   故配置按浏览器 localStorage 绑本机,不用登录账号区分(一个账号可能登录多台电脑)。
          { code: 'printStation', title: '自动打印', path: '/sys/printStation', panelCode: 'PRINT_STATION', icon: 'Printer' },
        ],
      },
      // ══ 实验室记录手机登记(2026-11-09 用户口径:「研发图片上的 3 个面版也要对应的做手机端,
      //    在手机扫码下面,叫实验室记录手机登记。手机端只需要实现,可以拍照上传和可以填写对应字段的
      //    内容就可以。再要一个模糊查询。还有数据要可以对应回填各自的面版,还有原来每个面版要增加一个
      //    字段,来保存手机拍照上传的文件。」)══
      // 三张 = 研发管理 › 测试记录 › 实验室使用记录表 里的**记录类**三张
      // (加标水配置记录表 / 设备使用登记表 / 仪器使用记录表;「测试申请单」是三页签的申请单据,不在本组)。
      // 🔴 **面板码复用 PC 那三份**(RD_SPIKE_WATER / RD_EQUIP_USE / RD_INSTR_USE):
      //    手机端存的就是同一张单(保存为草稿)⇒ 数据天然回填到电脑端同一面板,不需要第二条同步链;
      //    权限行/译名/参照关系也一并沿用,不必新增 PagePanelRegistry 页面码。
      //    地址走 /panelx/list/MOBILE_LAB_*(router 里三条静态路由,共用一个手机页组件)。
      {
        code: 'labMobile',
        title: '实验室记录手机登记',
        icon: 'Flask',
        children: [
          { code: 'labMobSpikeWater', title: '加标水配置记录表', path: '/panelx/list/MOBILE_LAB_SPIKE_WATER', panelCode: 'RD_SPIKE_WATER', icon: 'Coin' },
          { code: 'labMobEquipUse', title: '设备使用登记表', path: '/panelx/list/MOBILE_LAB_EQUIP_USE', panelCode: 'RD_EQUIP_USE', icon: 'Monitor' },
          { code: 'labMobInstrUse', title: '仪器使用记录表', path: '/panelx/list/MOBILE_LAB_INSTR_USE', panelCode: 'RD_INSTR_USE', icon: 'Odometer' },
        ],
      },
      // ══ 自制料制程拍照(2026-12-05 新增)══
      // 用户口径:「自制料制成拍照录入:和已有开放的开发模板里的一样,现在客户需要选择比如
      //   多个子批次号可以按顺序拍照(需要在电脑上新增并且已经保存,登录手机后才可以看到,
      //   一个子批次号有正反两面要照,然后再到下一个。并且要方便拍错修改)。」
      //   · 与「实验室记录手机登记」**同一套骨架**(照片按明细行挂、数据回填电脑端同一面板);
      //   · 但**单开一个分组**:对象是研发管理·自制料的制程记录(RD_SELFMADE),不是实验室三张记录表;
      //   · 2026-12-17 起权限用**独立页面码** MOBILE_SELFMADE_PHOTO(定义见后端 PagePanelRegistry),
      //     这样组织架构「角色与面板权限 → 手机扫码」里才与手机功能一一对应;数据/附件仍落 RD_SELFMADE。
      {
        code: 'selfmadePhoto',
        title: '自制料制程拍照',
        icon: 'Camera',
        children: [
          { code: 'mobileSelfmadePhoto', title: '自制料制程拍照', path: '/panelx/list/MOBILE_SELFMADE_PHOTO', panelCode: 'MOBILE_SELFMADE_PHOTO', icon: 'Camera' },
        ],
      },
      {
        code: 'mobileMoldQuality', title: '成型品质', icon: 'DocumentChecked',
        children: [
          { code: 'mobileFirstInsp', title: '首件确认', path: '/panelx/list/MOBILE_FIRST_INSP', panelCode: 'QC_FIRST_INSP', icon: 'DocumentChecked' },
          { code: 'mobileLinePatrol', title: '成型巡线', path: '/panelx/list/MOBILE_LINE_PATROL', panelCode: 'QC_LINE_PATROL', icon: 'Memo' },
        ],
      },
    ],
  },
  // 2026-10-20 用户口径:「把生产制造的生产计划和生产过程提成一级目录,生产制造这个一级目录不要了;
  //   把设备维护挪到系统管理平台」—— 原一级目录「生产制造」(mfg)拆掉:
  //   生产计划 / 生产过程 各升为一级目录,设备维护整组移到「系统管理平台」。
  //   只动菜单分组:面板码 / 路由 / 权限词 / 面板元数据一个不改(权限矩阵分组由后端
  //   ReportService.navGroup + yj_panel.module_group 同步,见 migrate-menu-restructure-wms-20261020.sql)。
  {
    code: 'plan',
    title: '生产计划',
    icon: 'Calendar',
    // 2026-10-14 两次归一(用户口径「和其他模块的侧边栏不一样,要求相同实现方式」+「明细表和统计表不做大类区分」):
    // ① 原先这里多包了一层空壳二级目录「生产管理」(它自己不含面板,真正的业务域在它下面),
    //    后果:侧栏点开「生产制造」只列出一个二级项「生产管理」,而 智能供应链/品质管理/基础档案
    //    都是一级 → 业务域(二级) → 分类·面板(三级);前端 LeftNav 还为此写了 `m.code === 'mfg'` 特判去"穿"这层。
    // ② 原「明细表」「统计表」是并列的两个二级大类,同样与别的模块不同 —— 别的模块里明细/统计表都挂在
    //    所属业务对象下(如 智能供应链·销售管理:销售订单 → 销售订单明细表 → 销售订单统计表)。
    // 现终态:二级只剩 6 个业务域(生产计划/生产执行/生产记录/设备维护/样品管理/经典单据),
    // 4 张明细/统计面板按业务对象并入 生产计划 / 经典单据;LeftNav 的 mfg 特判已删除,全部模块走同一条通用分支。
    // 2026-10-16 再收敛:样品管理 / 经典单据 两组随其仅有的 5 个叶子一并下架 ⇒ 现为 3 个业务域
    // (生产计划 / 生产过程 / 设备维护),详见下方该两组的摘除注释。
    // 2026-10-18 用户口径「把生产制造模块里面的生产执行和生产记录合并一下改为生产过程」:
    //   原「生产执行」「生产记录」两个二级目录合并为「生产过程」一组(10 张面板入口原样保留,
    //   执行 4 项在前、记录 6 项在后)⇒ 4 个业务域变 3 个。只动菜单分组,面板/路由/权限零改动。
    children: [
      // 生产计划(流程图·生管泳道):销售订单→工单→排产→齐套 —— 原「生产制造」下的二级目录,2026-10-20 升为一级
      // 订单结转·发单工作台(方案 V1.0):待结转行(剩余=需求−已排产−已采购)→转工单/转采购单;
          // 防重复=行级占用链,转满自动消失;不改销售订单状态。置首位:发单是排产的上一步。
          // 2026-10-16 权限化:这四个看板页面此前**没有 panelCode** —— 而 filterMenuTree 对
          // 「无 panelCode 的叶子」一律放行 ⇒ 任何登录账号都能看到并进入。现挂页面级虚拟面板码
          // (定义见后端 PagePanelRegistry;组织架构「角色与面板权限」里按页特性勾动作)。
          { code: 'orderConvert', title: '订单结转', path: '/prod/plan/orderConvert', panelCode: 'ORDER_CONVERT', icon: 'Switch' },
          // 生产工单(2026-09-24 用户拍板改名:原「生产加工单」MANU_ORDER,面板名/菜单位移自此;
          // 流程位置=订单结转之后、排产之前:生单→编制审核→排产工作台排线)。
          // 原生产记录组的「生产加工单」菜单同步下线,单一入口。
          // 列表样式=工单排产·列表(2026-09-24,参考旧系统 ProSchedulingController 报表式:修改/结案/打印工单/打印工单_多个/打印领料单/批量调线+产线筛选+追溯);单据维护从行点修改进表单
          { code: 'manufactureOrder', title: '生产工单', path: '/prod/plan/workOrderList', panelCode: 'WORK_ORDER_LIST', icon: 'Document' },
          // 工单物料表(2026-12-11,方案 docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md):
          //   按工单号查行 → 选一行 → 「组装」「混料」两页签预览 → 打印(A4 纵向,电脑本机出纸)。
          //   放在「生产工单」之后:身份就是工单行,现场先找到工单、再打这张工单的物料表。
          //   页面级虚拟面板 WO_BOM_SHEET(后端 PagePanelRegistry)。
          { code: 'woBomSheet', title: '工单物料表', path: '/prod/plan/woBomSheet', panelCode: 'WO_BOM_SHEET', icon: 'Printer' },
          // 生产工序进度看板(2026-11-08 用户口径:「生产工单进度需要做一个看板,方便直观查看工单各工序进度,
          //   如图所示……新增当前的这个看板视图查看,增加这个看板可以点击其中订单行转跳到这个工单」):
          //   一行=一张工单行(工单号+工单行号),大屏环形进度 + 列表进度链双视图;工序进度口径复用
          //   「工单详情·追溯」(ProcessTaskService.stepsSummary);点行跳生产工单页并定位该工单。
          //   页面级虚拟面板 WORK_ORDER_PROGRESS(定义见后端 PagePanelRegistry)⇒ 菜单按权限显隐。
          { code: 'workOrderProgress', title: '生产工序进度看板', path: '/prod/plan/workOrderProgress', panelCode: 'WORK_ORDER_PROGRESS', icon: 'TrendCharts' },
          // 快速排产(原「排产工作台」,2026-09-26 用户拍板改名):待排产池(已审核·未指派产线)→选产线(带负荷)→单笔/批量排入→撤销回池;
          // 排产单一入口(工单「排产」按钮已下线,表单产线/开工·完工日只读)
          { code: 'scheduleBoard', title: '快速排产', path: '/prod/plan/scheduleBoard', panelCode: 'SCHEDULE_BOARD', icon: 'AlarmClock' },
          // 2026-09-22 单轨改造(参考库式,用户拍板):生产工单/排单计划菜单下线——
          // 工单=生产加工单(MANU_ORDER),看板职责由「生产排产 MANU_SCHEDULE」承接(含五工序完成/未完成数量);
          // 面板与权限行保留可回滚(同 组装BOM表 并页签先例)。恢复:取消下两行注释即可。
          // { code: 'woOrder', title: '生产工单', path: '/panelx/list/WO_ORDER', icon: 'Tickets', panelCode: 'WO_ORDER', operationName: '新增流程' },
          // { code: 'woSchedule', title: '排单计划', path: '/panelx/list/WO_SCHEDULE', panelCode: 'WO_SCHEDULE', icon: 'DataLine' },
          // 2026-09-23 纠偏(用户拍板):「生产排产」平铺看板改为「工单排产」产线骨架视图(参考旧系统工单排产页,
          // 按产线查看正在运行的工单任务);MANU_SCHEDULE 面板/权限行保留可回滚(同 WO_ORDER 先例)。
          // { code: 'manuSchedule', title: '生产排产', path: '/panelx/list/MANU_SCHEDULE', panelCode: 'MANU_SCHEDULE', icon: 'Histogram' },
          { code: 'workOrderBoard', title: '工单排产', path: '/prod/plan/workOrderBoard', panelCode: 'WORK_ORDER_BOARD', icon: 'Histogram' },
          // ══════════ 2026-10-30 迁出:「生产领料」「工序报工」整组移到新一级目录「手机扫码」 ══════════
          // 用户口径:「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』(和生产计划平级)导航下」。
          // 两个叶子的 code / panelCode 一并换新(MOBILE_PICK / MOBILE_REPORT,地址 /panelx/list/MOBILE_*),
          // 旧地址 /panelx/list/PROD_PICK|PROD_REPORT 在 router 里保留为重定向,老收藏/App 内置链接不断。
          // 要回滚:把下面两行注释去掉、并把「手机扫码」整组注释掉即可(路由/权限后端同时保留旧码别名)。
          // { code: 'prodPick', title: '生产领料', path: '/panelx/list/PROD_PICK', panelCode: 'PROD_PICK', icon: 'ShoppingCart' },
          // { code: 'prodReport', title: '工序报工', path: '/panelx/list/PROD_REPORT', panelCode: 'PROD_REPORT', icon: 'Memo' },
          // 工序流程追踪卡(2026-10-29,用户口述《新建 DOCX 文档 (2).docx》「生产相关」):
          //   日期大批次 → 小批次(工单行=一张卡) → 每道工序挂现场照片(电脑选图/手机拍照) → 按卡追溯;
          //   卡的工序行挂载到工序台账与已审核报工(完成量/完成时间取 scjl 现算)。
          //   页面级虚拟面板 PROC_FLOW_CARD(定义见后端 PagePanelRegistry),动作词 view/query/entry/confirm。
          //   ⚠ 它属于「生产计划」组,不随生产领料/工序报工迁到「手机扫码」。
          { code: 'procFlowCard', title: '工序流程追踪卡', path: '/prod/plan/procFlowCard', panelCode: 'PROC_FLOW_CARD', icon: 'Postcard' },
          // 工序任务(路线驱动,A 项 2026-10-05)菜单已按用户口径**撤下**(「把工序任务删除掉算了」,
          // 2026-10-05):工单详情只看"走到哪一步"(按报工统计),不再维护工序任务队列。
          // 页面组件/后端接口/表结构按可撤回要求保留但不再挂菜单;要恢复只需把下面一行注释去掉。
          // { code: 'processQueue', title: '工序任务', path: '/prod/plan/processQueue', icon: 'Sort' },
          // 生产线档案在 基础资料→生产(PROD_LINE,2026-09-23 归位);此处负荷看板按 生产线档案日产能 判超载
          { code: 'lineLoad', title: '产线排产负荷', path: '/panelx/list/LINE_LOAD', panelCode: 'LINE_LOAD', icon: 'DataLine' },
          // 2026-10-14 工单齐套表 WO_KIT 菜单下线:唯一数据源 v_wo_kit(基于自建物料的齐套视图)已随
          // MES 自建「物料清单(BOM)」功能整体删除(表 bs_bom / 视图 v_wo_kit / 面板 BOM、WO_KIT 同批下架)。
          // 2026-10-17 生产工单明细表/统计表(MANU_ORDER_DETAIL / MANU_ORDER_STATS)**下架**:
          //   两者是经典遗留那对表的报表面板(v_manu_order_detail / v_manu_order_stats ← bd_manu_order +
          //   bl_manu_order),而那两张表在正式库 **0 行** ⇒ 打开就是空表;真实工单走 plang + 订单结转 +
          //   自建工单列表页。取证:yj_usage_log 全库 7633 行里这两个面板 **一次都没被打开过**、
          //   后端 Java **零引用**、无任何视图/过程依赖这两个视图。
          //   ⇒ 视图 + 面板元数据 + 菜单项整体下架(migrate-drop-manu-order-report-panels-20261017.sql;
          //   底表 bd_manu_order/bl_manu_order **保留** —— MANU_ORDER 面板的处理器仍在用)。
    ],
  },
  // 生产过程(2026-10-18 用户口径「把生产制造模块里面的生产执行和生产记录合并一下改为生产过程」;
  //   2026-10-20 用户口径「把生产制造的生产计划和生产过程提成一级目录」⇒ 本组升为一级目录)
  // 合并前是两个并列二级目录:
  //   生产执行(五道工序:领料/报工)= 工序报工单 / 报工记录 / 完工明细 / 生产异常处理单
  //   生产记录(29份真实单据·家族面板)= 生产日报表 / 投料确认单 / 物料混合记录 / 造粒记录 / 无黑处理登记 / 封箱确认
  // 合并只动菜单分组:**10 个面板入口、面板码、路径、顺序一律不变**(执行 4 项在前、记录 6 项在后),
  // 所以路由/权限/面板元数据零改动,可随时按本段注释回滚成两组。
  //
  // ══════════ 2026-12-01 用户口径:「把我红框内的框选的模块内容都隐藏不显示,当前系统中这些无作用」 ══════════
  // 红框 7 项(全部摘除):
  //   生产异常处理单 PROD_ABN / 生产日报表 DAY_REPORT / 投料确认单 FEED_CONFIRM /
  //   物料混合记录 MIX_RECORD / 造粒记录 GRAN_RECORD / 无黑处理登记 WH_RECORD / 封箱确认 PACK_CONFIRM
  // 框外保留 4 项:工序报工单 WO_REPORT / 报工记录 WO_REPORT_LIST / 完工明细 WO_COMPLETION_LIST /
  //   混料记录 WO_MIXING_LIST(用户没框它 ⇒ 保留;它会代替「物料混合记录」承接混料数据)。
  // 走「轻路线」(先例:生产工单 WO_ORDER、样品管理、成型检验单下架那批):**只摘菜单入口**——
  //   yj_panel / yj_field / yj_role_panel 元数据、物理表、路由 /panelx/list/<CODE> 一个字节都不动,
  //   老收藏 / 外部链接 / 已授权角色仍可直达面板,数据一条不丢。
  // 恢复:取消下面 7 行注释即可(顺序沿用「执行 4 项在前、记录类在后」),同时把 menus.test.js
  //   里「生产过程组」那条用例的期望值改回 11 项。
  {
    code: 'prodProcess',
    title: '生产过程',
    icon: 'Notebook',
    children: [
      // ── 原「生产执行」4 项(2026-12-01 起现役 3 项,生产异常处理单已摘) ──
      { code: 'woReport', title: '工序报工单', path: '/panelx/list/WO_REPORT', icon: 'Promotion', panelCode: 'WO_REPORT', operationName: '新增流程' },
      { code: 'woReportList', title: '报工记录', path: '/panelx/list/WO_REPORT_LIST', panelCode: 'WO_REPORT_LIST', icon: 'List' },
      { code: 'woCompletionList', title: '完工明细', path: '/panelx/list/WO_COMPLETION_LIST', panelCode: 'WO_COMPLETION_LIST', icon: 'List' },
      // 生产异常闭环(生产部纪要 三:异常提出→分析→处理→结案;挂工单号/批次号按批追溯)
      // 【2026-12-01 隐藏】{ code: 'prodAbn', title: '生产异常处理单', path: '/panelx/list/PROD_ABN', panelCode: 'PROD_ABN', icon: 'Warning' },
      // ── 原「生产记录」6 项(2026-12-01 起只留「混料记录」WO_MIXING_LIST) ──
      // 【2026-12-01 隐藏】{ code: 'dayReport', title: '生产日报表', path: '/panelx/list/DAY_REPORT', panelCode: 'DAY_REPORT', operationName: '新增流程' },
      // 【2026-12-01 隐藏】{ code: 'feedConfirm', title: '投料确认单', path: '/panelx/list/FEED_CONFIRM', panelCode: 'FEED_CONFIRM', operationName: '新增流程' },
      // 【2026-12-01 隐藏】{ code: 'mixRecord', title: '物料混合记录', path: '/panelx/list/MIX_RECORD', panelCode: 'MIX_RECORD', operationName: '新增流程' },
      // 混料记录(2026-10-22 用户口径「数据库里有 wo_mixing_list 这个表,做个和报工记录一样的
      //   对这个表的显示查询面板,写在生产过程里面」):只读报表,形态对齐「报工记录」——
      //   flat + 报表,一行一条同表展开,面板码 WO_MIXING_LIST,数据源 = 服务端维护的 wo_mixing_list
      //   (表或视图均可;列结构由 tools/migrate-wo-mixing-list-20261022.sql 运行时自适应)。
      //   原先钉在「物料混合记录」之后(混料业务挨在一起);2026-12-01 物料混合记录摘除后它就成了本类唯一入口。
      { code: 'woMixingList', title: '混料记录', path: '/panelx/list/WO_MIXING_LIST', panelCode: 'WO_MIXING_LIST', icon: 'List' },
      // 半成品领料记录(2026-12-05 新增)。用户口径:「半成品领料:只要做一个记录就行……但是要有一个
      //   和混料记录一样的记录表在电脑端。」⇒ 与「混料记录」同一个位置、同一种形态(只读报表,flat 直连
      //   wo_semi_pick,面板码 SEMI_PICK_LIST);手机端「半成品领料」提交的记录就落在这张表里。
      { code: 'semiPickList', title: '半成品领料记录', path: '/panelx/list/SEMI_PICK_LIST', panelCode: 'SEMI_PICK_LIST', icon: 'List' },
      { code: 'productionTrace', title: '生产全流程追溯', path: '/prod/plan/productionTrace', panelCode: 'WORK_ORDER_LIST', icon: 'Connection' },
      // 【2026-12-01 云端隐藏(合并 origin/main 时保留其决定)】下列三项记录类面板不再占左栏菜单:
      //   { code: 'granRecord', title: '造粒记录', path: '/panelx/list/GRAN_RECORD', panelCode: 'GRAN_RECORD', operationName: '新增流程' },
      //   { code: 'whRecord', title: '无黑处理登记', path: '/panelx/list/WH_RECORD', panelCode: 'WH_RECORD', operationName: '新增流程' },
      //   { code: 'packConfirm', title: '封箱确认', path: '/panelx/list/PACK_CONFIRM', panelCode: 'PACK_CONFIRM', operationName: '新增流程' },
    ],
  },
  // 设备维护(点检记录 / 保养计划)2026-10-20 用户口径「把设备维护挪到系统管理平台」
  //   ⇒ 整组移到 base.children(见文件下方「系统管理平台」段),本处不再保留。
  // ══════════ 2026-10-16 下架:「样品管理」「经典单据」两组整体摘除 ══════════
      // 用户口径:「去除当前这两个菜单内的单据」。被摘的 5 个叶子 =
      //   样品管理:样品申请单 SAMPLE_REQ
      //   经典单据:工序派工单 DISPATCH / 委外加工单 OUTSOURCE_ORDER /
      //             工序派工单明细表 DISPATCH_DETAIL / 工序派工单统计表 DISPATCH_STATS
      // 两组各只有这几个叶子,摘完即空壳 —— 空分组违反本文件第 135 行那条测试
      // (二级目录一律是「带面板的分组」),所以连二级目录一起摘。
      //
      // 走的是「轻路线」(先例见 docs/development/面板老化盘点-品质管理与智能供应链.md §5):
      //   yj_panel / yj_field / yj_role_panel 元数据与物理表(sample_req / bd_dispatch /
      //   bl_dispatch / bd_outsource_order / bl_outsource_order / 两张 v_dispatch_* 视图)
      //   **原样保留**,只是不再挂菜单 ⇒ 随时可回滚。
      //   同批数据侧取证(两账套行数 / 操作留痕 / 参照 / DB 依赖)在
      //   tools/archive/_disp-sample-audit/(结论:4 张零数据零留痕,SAMPLE_REQ 只有 1 张
      //   2026-09-22 的草稿测试单 SP-2026-09-0001)。
      // 若要连元数据与物理表一起删(重路线),另立迁移脚本,不靠放开本段注释。
      // 恢复办法:取消下面这两段的注释即可(菜单项、权限行、译名都还在)。
      // {
      //   code: 'sample', title: '样品管理', children: [
      //     { code: 'sampleReq', title: '样品申请单', path: '/panelx/list/SAMPLE_REQ', panelCode: 'SAMPLE_REQ', operationName: '新增流程' },
      //   ],
      // },
      // {
      //   code: 'legacy', title: '经典单据', children: [
      //     // 生产工单已归位「生产计划」组(2026-09-24),此处不再重复入口
      //     { code: 'dispatch', title: '工序派工单', path: '/panelx/list/DISPATCH', icon: 'AlarmClock', panelCode: 'DISPATCH', operationName: '新增流程' },
      //     { code: 'outsourceOrder', title: '委外加工单', path: '/panelx/list/OUTSOURCE_ORDER', icon: 'Tickets', panelCode: 'OUTSOURCE_ORDER', operationName: '新增流程' },
      //     // 2026-10-14 同上:派工单的明细/统计表并回本域,取消二级「明细表/统计表」大类
      //     { code: 'dispatchDetail', title: '工序派工单明细表', path: '/panelx/list/DISPATCH_DETAIL', panelCode: 'DISPATCH_DETAIL', icon: 'List' },
      //     { code: 'dispatchStats', title: '工序派工单统计表', path: '/panelx/list/DISPATCH_STATS', panelCode: 'DISPATCH_STATS', icon: 'Histogram' },
      //   ],
      // },
  {
    code: 'qc',
    title: '品质管理',
    icon: 'CircleCheck',
    children: [
      {
        // 来料品质(流程图·采购支线:检验;暂收入库单已下线,暂收角色由「库存核算·送料暂收单」承接)
        // 不合格品处理单(来料)(2026-09-21 建为「特采单」,2026-10-19 曾迁到采购管理,2026-11-28 迁回本组并正名):
        // 独立面板 QC_TC_IN / 独立表 qc_tc_in / 前缀 TCI,同一张 YJ-QR-60 表单 ——
        // 用户口径「先将特采单改为不合格品处理单（来料），放在品质的来料检验里面」。
        // 待检验目录(2026-09-22 建为「检验目录」,2026-11-11 改名):QC_CATALOG 单单据面板(方式对照 RD_PROGRESS),
        // 《品质资料 2026.09.19.xlsx》检验目录页签一比一;改名后**只显示待检验(正在检验中)的行**,
        // 已完成检验的记录到下面的「检验数据记录明细表」查(面板编码/路径/权限一个字节没动)。
        code: 'incoming', title: '来料品质', children: [
          // 来料品质流程监控(2026-11-12 建,原名「品质流程监控」;2026-11-20 用户口径改名 —— 它只管来料这一条
          // 采购支线,叫「品质流程监控」会让人以为覆盖全部品质流程):
          // 页面级虚拟面板 QC_FLOW(定义见后端 PagePanelRegistry)⇒ 不进 flatMenus 自动路由,菜单/路由显式注册。
          // 一行 = 送料暂收单的一条物料行(= 一个来料批次),右侧 送料 →(来料检验单 ∥ 检验数据记录)→ 入库,
          // 节点带单号/状态/日期;点节点跳对应面板定位该单,**没有该面板查看权时只提示不跳**。
          { code: 'qcFlowMonitor', title: '来料品质流程监控', path: '/qc/flowMonitor', icon: 'DataLine', panelCode: 'QC_FLOW' },
          { code: 'qcInsp', title: '来料检验单', path: '/panelx/list/QC_INSP', icon: 'Search', panelCode: 'QC_INSP', operationName: '新增流程' },
          // 🔴 不合格品处理单(来料)曾挂在这里(2026-11-28 用户口径「放在品质的来料检验里面」);
          //   2026-12-08 用户口径「帮我将当前的不合格处理单移动到质量单据中」⇒ 入口搬到
          //   品质管理 > 质量单据 末尾(见下方 qcDoc 组)。面板 QC_TC_IN / 路径 / 表 qc_tc_in /
          //   前缀 TCI / 权限行仍然一个字节没动,只改导航父节点。
          { code: 'qcCatalog', title: '待检验目录', path: '/panelx/list/QC_CATALOG', icon: 'Notebook', panelCode: 'QC_CATALOG' },
          // 检验数据记录(2026-09-22):纸张式检验报告 YJ-QR-96,版式对照《品质资料 2026.09.19.xlsx》「检验数据记录模版」;
          // 待检验目录行上的批次号 📄 可按物料批次查阅本面板的报告。
          { code: 'qcInspRec', title: '检验数据记录', path: '/panelx/list/QC_INSP_REC', icon: 'Document', panelCode: 'QC_INSP_REC', operationName: '新增流程' },
          // 检验数据记录（自制）(2026-12-04 自制物料检验链路,SPEC §4.1):**紧跟来料那条**,同一张 YJ-QR-96
          // 纸面(QcInspRecSheet 的 variant='self'),独立面板 QC_SELF_INSP_REC / 独立表 qc_self_insp_rec /
          // 前缀 ZZJY。单子不是手工新建的 —— 保存「自制料-制程记录」时后端自动按主批次生成一张
          // (SelfmadeInspService.ensureRecord),这里给检验人员一个入口去打开/填检验项/审批。
          // 审批通过 → 产成品入库单(合格数量>0) / 不合格品处理单(自制物料)(检验结论=不合格)。
          { code: 'qcSelfInspRec', title: '检验数据记录（自制）', path: '/panelx/list/QC_SELF_INSP_REC', icon: 'Document', panelCode: 'QC_SELF_INSP_REC', operationName: '新增流程' },
          // 待检验目录（自制）(2026-12-04 用户口径:「检验数据记录（自制）也要增加一个待检验目录（自制）,
          // 不使用原有的待检验目录防止冲突」):独立只读面板 QC_SELF_CATALOG / 视图 v_qc_self_catalog,
          // 一行 = 一张仍在检验中的自制记录(草稿/审批中);已审核的到下面的「检验数据记录明细表（自制）」查。
          // 2026-12-05 改成**单据式只读纸张目录**(参照来料 QC_CATALOG):纸张 + 类别归块 + 单号 📄/↗ + 整张打印。
          { code: 'qcSelfCatalog', title: '待检验目录（自制）', path: '/panelx/list/QC_SELF_CATALOG', icon: 'Notebook', panelCode: 'QC_SELF_CATALOG' },
          // 检验数据记录明细表（自制）(2026-12-05 用户口径:「这个增加后需要一个数据记录表列表(自制)，
          // 同样参照当前的来料检验的列表实现」):平表只读报表,一行 = 一张 ZZJY 记录,
          // 数据来自视图 v_qc_self_insp_rec_detail(见 tools/migrate-selfmade-insp-rec-detail-20261205.sql)。
          { code: 'qcSelfInspRecDetail', title: '检验数据记录明细表（自制）', path: '/panelx/list/QC_SELF_INSP_REC_DETAIL', icon: 'Tickets', panelCode: 'QC_SELF_INSP_REC_DETAIL' },
          // 检验数据记录明细表(2026-11-11 用户口径):检验数据记录的可查询明细表 —— 一行 = 一条检验数据记录,
          // 带 来料检验单号+行号 / 检验数据记录单号 / 采购订单号+行号 / 送料暂收单号+行号 / 采购入库单号+行号;
          // 前两个可点跳转,后三组只显示不跳(「只有上面两个才用」),50 行一页。
          // 平表只读报表:视图 v_qc_insp_rec_detail,见 tools/migrate-qc-pending-detail-20261111.sql。
          { code: 'qcInspRecDetail', title: '检验数据记录明细表', path: '/panelx/list/QC_INSP_REC_DETAIL', icon: 'Tickets', panelCode: 'QC_INSP_REC_DETAIL' },
          // 来料检验要求(2026-09-22):《品质资料 2026.09.19.xlsx》折叠棉~PP棉 7 张检验要求表,
          // 档案式整表面板(规格书式页签+Excel 复刻表格,非翻页单据),行按物料类别分流 7 页签
          { code: 'qcInspReq', title: '来料检验要求', path: '/panelx/list/QC_INSP_REQ', icon: 'Grid', panelCode: 'QC_INSP_REQ' },
          // 来料检验要求(系列)(2026-10-04 用户口径):表太多不再挤在一个面板 ⇒ 拆出 10 张**全自定义**表
          // (阻垢系列/BK材料系列/除重金属系列/矿化(碱性)系列/抑菌系列/载银系列/炭粉/胶粉/矿化料/原料来料);
          // 与「来料检验要求」同构:每张表各自加自定义列(每表 20 个扩展位)、可带父字段(分组表头)、
          // 检验数据记录按物料编码一起带入(只带子字段)。页签集由 物料类别 词典决定,加页签只改词典。
          { code: 'qcInspReqSeries', title: '来料检验要求(系列)', path: '/panelx/list/QC_INSP_REQ_SERIES', icon: 'Grid', panelCode: 'QC_INSP_REQ_SERIES' },
        ],
      },
      {
        // 制程品质(流程图·品质泳道:工序质检数据)
        // 2026-10-09 下架:「工序质检单 QC_OP / 检验记录单 QC_RECORD」已随那批无用面板整体删除
        // (tools/migrate-drop-qc-unused-panels-20261009.sql),不是摘菜单,放开注释也恢复不了;
        // 🔴 2026-10-16 再下架两张:「成型检验单 QC_MOLD_INSP / 切炭检验单 QC_CUT_INSP」按用户口径
        // (「删除当前成型检验单和切炭检验单,以及成品检验规范」)**连面板元数据与物理表一起删**
        // (tools/migrate-drop-qc-mold-cut-finspec-20261016.sql),放开注释也恢复不了 ——
        // 回退抓手在 tools/archive/_qc-drop3/_backup-20261016-{prod,test}/。
        // 这两类的工序检验职能由「制程检验单 QC_PROC_INSP」(人工开单)与「首件检验单」
        // (报工审核自动出单)承接,故不再各留一张按工序切的检验单。
        code: 'qcProcess', title: '制程品质', children: [
          // 首件检验单(2026-10-15 新增,面板 QC_FIRST_INSP):按《生产相关品质检验.xlsx》Sheet1 第2步
          // 「车间生产(首批,每天一个生产批次)→ 首件检验」建,实现方式照成品检验单(QC_ASM_INSP)。
          // 本(工单号,批次号,工单行号)的**第一张报工**审核时自动出一张草稿,检验要求按
          // 《成型工艺清单》RD_MOLD_PROC 的检验要求区块预铺。置首位 = 流程上最早的一道检验。
          { code: 'qcFirstInsp', title: '首件检验单', path: '/panelx/list/QC_FIRST_INSP', icon: 'DocumentChecked', panelCode: 'QC_FIRST_INSP', operationName: '新增流程' },
          // 出货检验单功能(原制程检验单,2026-10-12 新增,面板 QC_PROC_INSP):按《生产相关品质检验.xlsx》第3步建。
          // 2026-11-08 用户口径:菜单/页签改名「出货检验单功能」,纸面标题改「出货检验记录表」
          // (重命名不改面板代号/表结构/单据编号前缀 ZC,历史数据与审批状态原样保留)。
          // 表样=截图「制程检验」页签:外观/尺寸/出货重量 三组 + 出货检验功能性测试组(用「表区」区分)。
          // 检验类别字段区分「首件检验(第2步)」与「制程检验(第3步)」。
          // 2026-11-20 用户口径「名字修改为出货检验（表观）/（功能）」:菜单/面板显示名带全角括号,
          //   面板代号 QC_PROC_INSP / 表 qc_proc_insp_* / 单号前缀 ZC / 历史数据与审批状态一律不动
          //   (改名=显示层;代数是数据键,动它等于全链路迁移 + 历史数据对不上)。
          { code: 'qcProcInsp', title: '出货检验（功能）', path: '/panelx/list/QC_PROC_INSP', icon: 'Checked', panelCode: 'QC_PROC_INSP', operationName: '新增流程' },
          // 组装成品检验单(9.29 批次④,2026-10-05):**组装**报工审核自动出单;含合格转库存/不合格待处理
          // 2026-11-11 用户口径「将当前的组装成品检验修改为出货检验表观」:菜单/页签只改**显示名**,
          //   面板代号 QC_ASM_INSP、物理表 qc_asm_insp_*、单号前缀 ZJ、菜单 code/route、历史数据与
          //   审批状态**全部不动**(改名=显示层,代号是数据键,动它等于全链路迁移+历史数据对不上)。
          { code: 'qcAsmInsp', title: '出货检验（表观）', path: '/panelx/list/QC_ASM_INSP', icon: 'Finished', panelCode: 'QC_ASM_INSP', operationName: '新增流程' },
          // 出货检验两张只读明细表(2026-11-23 用户口径「增加当前出货检验两个表的明细表，实现方式参考
          //   检验数据记录明细表」):一行 = 一个检验项目×内部批次，头表信息摊平，可查询/导出/打印。
          //   实现 = 视图 v_qc_proc_insp_detail / v_qc_asm_insp_detail + flat 报表面板
          //   (tools/migrate-qc-insp-detail-panels-20261123.sql)；本菜单只给入口。
          { code: 'qcProcInspDetail', title: '出货检验（功能）明细表', path: '/panelx/list/QC_PROC_INSP_DETAIL', icon: 'Tickets', panelCode: 'QC_PROC_INSP_DETAIL' },
          { code: 'qcAsmInspDetail', title: '出货检验（表观）明细表', path: '/panelx/list/QC_ASM_INSP_DETAIL', icon: 'Tickets', panelCode: 'QC_ASM_INSP_DETAIL' },
          // 出厂检验报告(2026-10-30 新增,面板 QC_OQC_REPORT,前缀 OQC):用户口径「出厂检验报告的内容
          // 就是首件/制程/成品三张单检验数据共同数据之上生成;在销售出库勾选货物时跳转到这个页面,
          // 然后走正常的审批形式」。一份报告=一个产品(勾选多行→多张单);行清单来自《出货检验计划表》
          // 的只读视图 v_oqc_std(不改该表任何一列),实测值按 qc_oqc_item_map 的优先级从三张单并集取。
          // 设计定稿 docs/design/出厂检验报告-从三张检验单并集生成.md。
          { code: 'qcOqcReport', title: '出厂检验报告', path: '/panelx/list/QC_OQC_REPORT', icon: 'Stamp', panelCode: 'QC_OQC_REPORT', operationName: '新增流程' },
          // 巡线检验(2026-11-14 用户口径「新增成型车间巡线记录表,巡线检验入口,设定在品质模块下面」+
          // 追问后「品质管理 → 制程品质(放在出厂检验报告下面)」):面板 QC_LINE_PATROL,
          // 纸面照用户给的第二张图(脱模检验记录表)样式,先可填即可。
          // 契约唯一真源 docs/design/成型车间巡线记录表-首版.md。
          { code: 'qcLinePatrol', title: '巡线检验', path: '/panelx/list/QC_LINE_PATROL', icon: 'Document', panelCode: 'QC_LINE_PATROL', operationName: '新增流程' },
        ],
      },
      // 2026-10-09 下架:「不良处理」整组(不良品处理单 QC_DISPOSAL / 炭棒不良退货登记 ROD_RETURN)、
      // 「品质追溯」组(批号追溯 LOT_TRACE)—— 用户口径「都是没有用到的吧」,
      // 实测:yj_usage_log 操作留痕 0、7 张业务表 0 行、单据状态 0 行 ⇒ 建好之后一张单都没录过。
      // 面板/字段/授权/视图 v_lot_trace/7 张物理表 已整体删除
      // (tools/migrate-drop-qc-unused-panels-20261009.sql),不是摘菜单,放开注释也恢复不了;
      // 回退:跑 tools/archive/_panel-age/_backup-20261009-qc/restore-metadata.sql + 重建 7 张表与 v_lot_trace。
      {
        // 质量单据(YJ-QR 体系;2026-09-22 起为七表 —— 特采申请单已整体下线)
        // 2026-09-22 下线:特采申请单(QC_TC)—— 与「来料品质·特采单」QC_TC_IN 同表同版式、重复,
        // 按用户口径删的就是这一个。注意:面板与业务表 qc_tc 已整体删除(tools/migrate-qc-tc-drop.sql),
        // 不是仅摘菜单,放开注释也恢复不了;特采单入口在 品质管理 > 来料品质 > 特采单。
        code: 'qcDoc', title: '质量单据', icon: 'DocumentChecked', children: [
          // 🔴 2026-10-16 下架「成品检验规范 QC_FIN_SPEC」:用户口径「删除当前成型检验单和切炭检验单,
          // 以及成品检验规范」。面板 + qc_fin_spec_head/_detail + 译名 + 报工审核自动出单钩子
          // (ButtonService.finSpecGenerate)已整体删除(tools/migrate-drop-qc-mold-cut-finspec-20261016.sql),
          // 放开注释也恢复不了;回退抓手 tools/archive/_qc-drop3/_backup-20261016-{prod,test}/。
          // 成品检验的纸面能力由「组装成品检验单 QC_ASM_INSP」承接(报表 qc_asm_insp.jrxml)。
          { code: 'qcNcrp', title: '不合格报告(制程)', path: '/panelx/list/QC_BHG', icon: 'CircleClose', panelCode: 'QC_BHG', operationName: '新增流程' },
          { code: 'qcNcdp', title: '不合格品处理单(制程)', path: '/panelx/list/QC_BHC', icon: 'Box', panelCode: 'QC_BHC', operationName: '新增流程' },
          // 2026-11-24:出货检验(表观)判不合格的去向(用户口径「表观就转向不合格处理(成品)」)。
          // 面板/表/字段见 tools/migrate-qc-bhcp-finished-20261124.sql;纸面与制程单同形(YJ-QR-59-成品占位编号)。
          { code: 'qcNcdpFin', title: '不合格品处理单(成品)', path: '/panelx/list/QC_BHCP', icon: 'Box', panelCode: 'QC_BHCP', operationName: '新增流程' },
          { code: 'qcNcdz', title: '不合格品处理单(自制物料)', path: '/panelx/list/QC_BHZ', icon: 'Files', panelCode: 'QC_BHZ', operationName: '新增流程' },
          { code: 'qcJjf', title: '紧急放行申请单', path: '/panelx/list/QC_JJF', icon: 'AlarmClock', panelCode: 'QC_JJF', operationName: '新增流程' },
          { code: 'qcScp', title: '试产材料使用申请单', path: '/panelx/list/QC_SCP', icon: 'DocumentChecked', panelCode: 'QC_SCP', operationName: '新增流程' },
          { code: 'qcLyb', title: '来料异常分析报告', path: '/panelx/list/QC_LYB', icon: 'DataAnalysis', panelCode: 'QC_LYB', operationName: '新增流程' },
          { code: 'qcScy', title: '生产异常分析报告', path: '/panelx/list/QC_SCY', icon: 'TrendCharts', panelCode: 'QC_SCY', operationName: '新增流程' },
          // 不合格品处理单(来料)(2026-09-21 建为「特采单」,2026-10-19 迁到采购管理,2026-11-28 迁回
          //   品质管理并正名为「不合格品处理单(来料)」,**2026-12-08 再迁到本组末尾**):
          //   用户口径「帮我将当前的不合格处理单移动到质量单据中」(现场截图:从「来料品质」列的红框
          //   箭头指向「质量单据」列的最后一行)⇒ 放进质量单据、排在最后。
          //   面板编码 QC_TC_IN / 表 qc_tc_in / 单号前缀 TCI / 路由 / 权限行一个字节没动,只改导航父节点;
          //   业务链路不变(发起口 = 检验数据记录「检验结论=不合格」审批通过自动生成,审批通过回填
          //   来料检验单明细「特采」,据此判断不合格数量进采购入库还是走暂收退料)。
          { code: 'qcTcIn', title: '不合格品处理单(来料)', path: '/panelx/list/QC_TC_IN', icon: 'DocumentAdd', panelCode: 'QC_TC_IN', operationName: '新增流程' },
        ],
      },
    ],
  },
  // 样品检验(2026-11-16 用户口径:「样品检验需要单独放在外面的位置,相当于单独一个模块实现了」)
  // ⇒ 从「品质管理」的二级分组**提升为一级模块**,位置紧跟品质管理
  //   (侧栏顺序:… 生产过程 → 品质管理 → 样品检验 → 数据建模 …;一级二级同一套导航层级)。
  // 两张单只互相引用、不与其他单据发生关系:
  //   · 送样登记表 SAMPLE_REG = 档案模式(内部检测目录),一行=一个可检验项目,
  //     是检验委托单「检验类别」的引用源(纸面点「选择检验项目」从这里带入);
  //   · 检验委托单 INSP_COMMISSION = 主要实际单据(头行式 + 纸面 + 基础单级审批),
  //     纸面照《水家电综合检测中心 检验委托单(委托检验合同)》YJ-QP-701-1-01 (00) 一比一。
  // 契约唯一真源 docs/design/检验委托单-首版.md;迁移 tools/migrate-sample-insp-20261115.sql
  // + tools/migrate-sample-insp-module-20261116.sql(yj_panel.module_group/权限矩阵分组 → 样品检验)。
  // 面板码 / 路由 / 权限行 / 表结构一个字节没动,只换导航层级。
  //
  // 2026-11-30 用户口径:「样品管理中增加新的列为样品管理,并将送样登记表和样品检验汇总表转移到
  //   样品管理列下面」⇒ 样品检验下**新增二级分组「样品管理」**,送样登记表 + 样品检验汇总表搬进去;
  //   检验委托单仍是样品检验的直接子项(用户只点了这两项)。
  //   同日订正(用户口径「那就不改名称了,把委托检验单放在左侧即可」):检验委托单**排在最前**,
  //   「样品管理」分组排它后面 —— 侧栏里先看到单据,再看到目录/汇总分组。
  //   ⚠ 同样只换导航层级:节点 code / path / panelCode / 权限行 / 面板与表结构一个字节没动。
  //     菜单覆盖层(yj_menu_node)按 code 认节点 ⇒ 老覆盖行里的标题/隐藏等设置继续生效。
  {
    code: 'qcSample',
    title: '样品检验',
    icon: 'Notebook',
    children: [
      { code: 'qcInspCommission', title: '检验委托单', path: '/panelx/list/INSP_COMMISSION', icon: 'Document', panelCode: 'INSP_COMMISSION', operationName: '新增流程' },
      {
        code: 'qcSampleMgmt', title: '样品管理', icon: 'Box', children: [
          { code: 'qcSampleReg', title: '送样登记表', path: '/panelx/list/SAMPLE_REG', icon: 'Notebook', panelCode: 'SAMPLE_REG' },
          // 样品检验汇总表(2026-11-17 用户口径:「为当前的样品检验增加汇总表,能够查看到一天或者一周,
          //   送好多个样品,测试啥的总表。要按一个时间范围,去导出有多少人送了啥样品测试啥,安排检测工作。」)
          // 页面级虚拟面板 INSP_SUMMARY(定义见后端 PagePanelRegistry)⇒ 专用路由 /qc/inspSummary,
          // 数据由 /api/px/inspSummary/summary 现算(只读),导出 Excel 在前端生成。
          { code: 'qcInspSummary', title: '样品检验汇总表', path: '/qc/inspSummary', icon: 'DataAnalysis', panelCode: 'INSP_SUMMARY' },
        ],
      },
    ],
  },
  // 2026-10-18 用户口径:「写一个数据建模目录」——其下依次放 字段管理 / 数据字典。
  //   · 字段管理(FIELDMGR):直接以 yj_field 元数据表为数据源的新面板 —— 全系统字段模型在一屏可见、
  //     可按面板筛、可就地改(顺序/列宽/必填/隐藏/字典SQL…),保存走通用档案保存的「只提交改动行」;
  //   · 数据字典(ZDGL):原在 系统管理平台·基础数据,按用户口径「还有写个数据字典」随本栏目一并摆到这里
  //     (面板/表/权限行一个字节没动,只换导航位置);
  //   · ERP导入日志(ERPLG)已于 2026-10-18 再次迁出:随用户口径移到新的一级目录「ERP系统集成」
  //     (yj_panel.category/module_group 同批改为「ERP系统集成」,见 tools/migrate-erp-integ-config-20261018.sql)。
  {
    code: 'dm',
    title: '数据建模',
    icon: 'SetUp',
    children: [
      {
        code: 'dmFields',
        title: '字段管理',
        icon: 'Grid',
        children: [
          { code: 'fieldMgr', title: '字段管理', path: '/panelx/list/FIELDMGR', icon: 'Grid', panelCode: 'FIELDMGR', operationName: '新增流程' },
        ],
      },
      {
        code: 'dmDict',
        title: '数据字典',
        icon: 'Collection',
        children: [
          { code: 'zdgl', title: '数据字典', path: '/panelx/list/ZDGL', icon: 'Collection', panelCode: 'ZDGL', operationName: '新增流程' },
        ],
      },
      // 2026-10-18 用户口径「把现在系统管理平台里面的面板全部挪到数据建模」:原「系统管理平台」的
      //   基础数据 / 物料及价格 / 生产 / 财务 四组(32 张面板)**整组搬到这里**,分组 code 不变
      //   (yj_panel.module_group 同批改为「数据建模」⇒ 权限矩阵里这 32 张也归到本模块组)。
      {
        code: 'bdata',
        title: '基础数据',
        icon: 'Collection',
        children: [
          { code: 'dept', title: '部门', path: '/panelx/list/DEPT', icon: 'OfficeBuilding', panelCode: 'DEPT', operationName: '新增流程' },
          { code: 'employee', title: '职员', path: '/panelx/list/EMP', icon: 'User', panelCode: 'EMP', operationName: '新增流程' },
          // 2026-10-18 迁出:「数据字典 ZDGL」「ERP导入日志 ERPLG」按用户口径移到一级目录「数据建模」
          //   (面板/表/权限行都不动,只换导航位置与 yj_panel.category)。
          { code: 'warehouse', title: '仓库', path: '/panelx/list/WH', icon: 'House', panelCode: 'WH', operationName: '新增流程' },
          // 仓位(2026-09-28 建为「库位」,2026-10-08 正名「仓位」对齐金蝶):仓库下货位档案,一仓多仓位、一仓位一仓;
          // 支持与商品同款「二维码标签」勾选即打
          { code: 'whloc', title: '仓位', path: '/panelx/list/WHLOC', icon: 'LocationInformation', panelCode: 'WHLOC', operationName: '新增流程' },
          { code: 'khda', title: '客户', path: '/panelx/list/KHDA', icon: 'User', panelCode: 'KHDA', operationName: '新增流程' },
          { code: 'gfda', title: '供应商', path: '/panelx/list/GFDA', icon: 'OfficeBuilding', panelCode: 'GFDA', operationName: '新增流程' },
          // 客户/供应商分类不占导航:从 客户/供应商 面板工具栏「分类管理」进入(金蝶同款交互)
          // 2026-09-17 下线:库存状况(STOCK_STATUS,旧kucun台账面板,报表口径由「库存管理·库存报表」承接)、
          // 往来单位(PARTNER,客户/供应商已独立档案)——菜单移除,面板配置保留(放开本注释即恢复)
          // { code: 'stockStatus', title: '库存状况', path: '/panelx/list/STOCK_STATUS', icon: 'Histogram', panelCode: 'STOCK_STATUS' },
          // { code: 'partner', title: '往来单位', path: '/panelx/list/PARTNER', icon: 'OfficeBuilding', panelCode: 'PARTNER', operationName: '新增流程' },
          { code: 'region', title: '地区', path: '/panelx/list/REGION', icon: 'Location', panelCode: 'REGION', operationName: '新增流程' },
          { code: 'proj', title: '项目', path: '/panelx/list/PROJ', icon: 'Flag', panelCode: 'PROJ', operationName: '新增流程' },
        ],
      },
      {
        code: 'bmat',
        title: '物料及价格',
        icon: 'Box',
        children: [
          { code: 'uom', title: '计量单位', path: '/panelx/list/UOM', icon: 'ScaleToOriginal', panelCode: 'UOM', operationName: '新增流程' },
          // 商品分类不占导航:从 商品 面板工具栏「分类管理」进入(与 客户/供应商 同款交互)
          { code: 'inventory', title: '商品', path: '/panelx/list/INV', icon: 'Grid', panelCode: 'INV', operationName: '新增流程' },
          // 2026-10-14 物料清单(BOM)菜单下线:MES 自建 BOM 功能整体删除
          // (表 bs_bom / 面板 BOM 及其正反向查询 BOM_FWD、BOM_REV 同批下架)。
          // ⚠ 2026-10-15 补回「物料清单」入口 —— 但**指向 WLBOM(mate 表),不是当年下架的 BOM(bs_bom)**:
          //   规格书「1.关键物料列表」引用的那份物料数据就是 WLBOM(面板与表都还在,yj_panel 里仍有登记),
          //   当年下线的只是另一套自建 BOM;用户报障「物料清单面板入口没有在基础档案里面」即指此。
          //   位置按 README §基础档案 的登记顺序:计量单位 / 商品 / 物料清单 / 存货价格本。
          { code: 'wlbom', title: '物料清单', path: '/panelx/list/WLBOM', icon: 'Files', panelCode: 'WLBOM', operationName: '新增流程' },
          { code: 'invPrice', title: '存货价格本', path: '/panelx/list/INV_PRICE', icon: 'PriceTag', panelCode: 'INV_PRICE', operationName: '新增流程' },
          // 混料物料清单(2026-11-18 用户口径「烧结工艺也要实现一个混料物料清单…」):
          //   烧结侧基础数据,与「组装物料清单」对称。数据由**已归档**的烧结工艺清单/X烧结工艺清单
          //   的配方表同步进来(归档入口 ButtonService.markArchived → ProcBomArchiveSyncService),
          //   面板本身也可手工维护;「烧结类型」区分两种烧结来源。
          //   位置:数据建模 → 物料及价格 → 存货价格本 之后(用户截图圈的就是这里)。
          { code: 'mixBom', title: '混料物料清单', path: '/panelx/list/MIX_BOM', icon: 'Files', panelCode: 'MIX_BOM', operationName: '新增流程' },
        ],
      },
      {
        code: 'bprod',
        title: '生产',
        icon: 'Cpu',
        children: [
          { code: 'equip', title: '设备', path: '/panelx/list/EQUIP', icon: 'Cpu', panelCode: 'EQUIP', operationName: '新增流程' },
          { code: 'team', title: '班组', path: '/panelx/list/TEAM', icon: 'User', panelCode: 'TEAM', operationName: '新增流程' },
          { code: 'wc', title: '工作中心', path: '/panelx/list/WC', icon: 'Odometer', panelCode: 'WC', operationName: '新增流程' },
          // 生产线档案(2026-09-23 归位基础资料):排产指派对象,日产能=负荷/超载基准;原「产线产能」(生产计划组)收编下线
          { code: 'prodLine', title: '生产线', path: '/panelx/list/PROD_LINE', icon: 'DCaret', panelCode: 'PROD_LINE', operationName: '新增流程' },
          { code: 'process', title: '工序', path: '/panelx/list/OP', icon: 'SetUp', panelCode: 'OP', operationName: '新增流程' },
          { code: 'routing', title: '工艺路线', path: '/panelx/list/ROUTE', icon: 'Guide', panelCode: 'ROUTE', operationName: '新增流程' },
          // 工序工时:参考库 gxgs——按 客户×物料×工序 维护 换线/标准·最快·最慢·平均时间与加工单价(排产产能/计件依据)
          { code: 'opTime', title: '工序工时', path: '/panelx/list/OP_TIME', icon: 'Timer', panelCode: 'OP_TIME', operationName: '新增流程' },
          // 组装物料清单(2026-10-30 用户口径「组装物料清单需要单独分出来放在数据建模中生产部分」):
          //   新表 bs_asm_bom(单表 doc 模式,按 BOM编号 分组),工序 是 BOM 的维度(本期只有「组装」,
          //   成型/切炭后续同表追加);数据由 migrate-asm-bom-data-20261030.sql 从金蝶 BOM 引出表导入
          //   (在产工单涉及的 236 个产品)。扫码领料端将来按「产品编码+工序」取清单、页面选工序。
          { code: 'asmBom', title: '组装物料清单', path: '/panelx/list/ASM_BOM', icon: 'Files', panelCode: 'ASM_BOM', operationName: '新增流程' },
          { code: 'reject', title: '不合格原因', path: '/panelx/list/REJECT', icon: 'CircleClose', panelCode: 'REJECT', operationName: '新增流程' },
          // 2026-10-09 摘除「检验项目 QC_ITEM」「检验方案 QC_PLAN」两个菜单入口(用户口径:维护入口收敛到
          // 检验单工具栏那一个按钮,弹窗两用=勾选带入 + 就地维护)。⚠ 只摘菜单:**面板与数据表保留不动**
          // (bs_qc_plan/bs_qc_item 仍被维护弹窗读写,面板元数据留作历史/备份),放开注释即可恢复入口。
        ],
      },
      {
        code: 'bfin',
        title: '财务',
        icon: 'Money',
        children: [
          { code: 'finTax', title: '税别资料', path: '/panelx/list/FIN_TAX', icon: 'Ticket', panelCode: 'FIN_TAX', operationName: '新增流程' },
          { code: 'settle', title: '结算方式', path: '/panelx/list/SETTLE', icon: 'Tickets', panelCode: 'SETTLE', operationName: '新增流程' },
          { code: 'cur', title: '币别', path: '/panelx/list/CUR', icon: 'Money', panelCode: 'CUR', operationName: '新增流程' },
          { code: 'finExp', title: '费用类别', path: '/panelx/list/FIN_EXP', icon: 'Wallet', panelCode: 'FIN_EXP', operationName: '新增流程' },
          { code: 'finAcc', title: '会计科目', path: '/panelx/list/FIN_ACC', icon: 'Notebook', panelCode: 'FIN_ACC', operationName: '新增流程' },
        ],
      },
    ],
  },
  // 2026-10-18 用户口径:「在系统左侧菜单写一个 erp 系统集成的目录,目录下把 erp 导入日志移动到他下方。
  //   再写一个 erp 集成配置清单,分为导入与转出两种面板,每个面板再分类,把 api 接口、对应的设备、
  //   字段间的映射,做成一个可视化、可以统一配置编辑的面板。」
  //   · ERP集成配置清单 = 页面级虚拟面板 ERP_INTEG(自定义视图 views/erp/ErpIntegConfig.vue,
  //     数据源 erp_integ_api/_field/_device 三张配置表;不插 yj_panel 行,授权落 yj_role_panel);
  //   · ERP导入日志 = 原「数据建模 / ERP集成」下的 ERPLG(批次级),行级明细 ERPLG_ROW 从批次行进入。
  {
    code: 'erpInteg',
    title: 'ERP系统集成',
    icon: 'Connection',
    children: [
      // 二级必须是「带面板的分组」(导航层级同构:不出现裸叶子,见 menus.test.js)
      {
        code: 'erpManage',
        title: '集成管理',
        icon: 'SetUp',
        children: [
          { code: 'erpIntegCfg', title: 'ERP集成配置清单', path: '/erp/integConfig', icon: 'SetUp', panelCode: 'ERP_INTEG' },
          { code: 'erpImpLog', title: 'ERP导入日志', path: '/panelx/list/ERPLG', icon: 'Download', panelCode: 'ERPLG' },
        ],
      },
    ],
  },
  // 2026-10-18 新增「数采平台」:面向后续硬件(电子秤已确定,先补看板/扫码枪等)接入的配置与监控入口。
  //   三个页面都是**页面级叶子**(不是 yj_panel 面板 ⇒ 无 panelCode/operationName),
  //   路由在 router/index.js 显式注册,并已从 flatMenus 自动路由里排除;菜单侧不参与面板权限过滤。
  {
    code: 'dc',
    title: '数采平台',
    icon: 'Cpu',
    children: [
      { code: 'dcConfig', title: 'IOT设备配置', path: '/dc/config', panelCode: 'DC_CONFIG', icon: 'SetUp' },
      { code: 'dcMonitor', title: '数据监控', path: '/dc/monitor', panelCode: 'DC_MONITOR', icon: 'Monitor' },
      { code: 'dcStats', title: '状态统计', path: '/dc/stats', panelCode: 'DC_STATS', icon: 'DataAnalysis' },
    ],
  },
  // 2026-10-15 用户要求「把侧边栏的财务管理与设备管理删掉」——
  //   这两栏从建起来就是**空的占位分组**(children: []),里面没有任何菜单项,
  //   侧边栏却会渲染出两个点不开的空分类,徒增噪音。删除不影响任何面板入口
  //   (财务类面板本就走「系统管理平台 → 财务」栏,设备类走「生产」栏的 设备/设备维护)。
  // 2026-10-18 用户口径:「将基础档案改名为系统管理平台」。
  //   **只改显示标题**,一级目录 code 仍为 'base'(路由/展开态/页签/权限都不按标题走)。
  //   同日第二轮:原二级分组(基础数据/物料及价格/生产/财务)共 32 张面板整组移到「数据建模」,
  //   本目录只剩「系统功能」一组入口 —— 详见下方 sysFunc 注释。
  {
    code: 'base',
    title: '系统管理平台',
    icon: 'Setting',
    children: [
      {
        // 2026-10-18 用户口径:「把现在系统管理平台里面的面板全部挪到数据建模,然后把这个做成入口写到系统管理平台里面」
        //   ⇒ 原四组(基础数据/物料及价格/生产/财务)共 32 张面板**整组**移到一级目录「数据建模」
        //   (menus.js dm 末尾,分组 code 与原题目一个没改;yj_panel.module_group 同批改为「数据建模」,
        //   见 tools/migrate-sysadmin-panels-to-dm-20261018.sql)。
        //   本目录不再挂任何业务面板,只做**系统功能入口**(顶栏用户下拉里那几个系统功能都收在这一页);
        //   组织架构/使用权限查看 = 管理员专属(adminOnly ⇒ filterMenuTree 只对 isAdmin 放行,
        //   路由侧 meta.requireAdmin 双保险)。
        code: 'sysFunc',
        title: '系统功能',
        icon: 'Monitor',
        children: [
          { code: 'sysConsole', title: '系统管理', path: '/sys/console', icon: 'Monitor' },
          { code: 'sysOrg', title: '组织架构', path: '/sys/org', icon: 'OfficeBuilding', adminOnly: true },
          { code: 'sysUsage', title: '使用权限查看', path: '/sys/usage', icon: 'View', adminOnly: true },
          // 数据安全 · 数据库备份(2026-10-19 用户口径「系统管理模块加一个面板,设置数据库数据的
          //   主动备份和自动备份的时间」):自动备份开关/时间/保留份数/备份目录 + 立即备份 + 备份记录。
          //   管理员专属(adminOnly),页面见 views/sys/DbBackup.vue。
          { code: 'sysBackup', title: '数据备份', path: '/sys/backup', icon: 'Download', adminOnly: true },
          // 菜单设计(2026-10-23 用户口径「给系统管理模块加上一个菜单命名的功能,就是可以编辑各个面板的
          //   位置与一级模块与二级模块的分支和名字,就不需要每次修改都要重新打包部署」):
          //   改的是**本树的显示层**(名称/上级/排序/隐藏),覆盖行存 yj_menu_node,见 stores/menu.js
          //   与 views/sys/MenuDesigner.vue。管理员专属(改一处 = 全公司导航一起变)。
          { code: 'sysMenuDesign', title: '菜单设计', path: '/sys/menuDesign', icon: 'Operation', adminOnly: true },
        ],
      },
      {
        // 设备维护(2026-10-20 用户口径「把设备维护挪到系统管理平台」):整组从生产域搬来 ——
        //   设备点检记录 / 保养计划。面板码、权限词、路由原样不变,只换导航位置;
        //   权限矩阵的分组同步由 yj_panel.module_group='系统管理平台' 驱动。
        code: 'device',
        title: '设备维护',
        icon: 'Tools',
        children: [
          { code: 'equipCheck', title: '设备点检记录', path: '/panelx/list/EQUIP_CHECK', panelCode: 'EQUIP_CHECK', operationName: '新增流程' },
          { code: 'maintPlan', title: '保养计划', path: '/panelx/list/MAINT_PLAN', panelCode: 'MAINT_PLAN', operationName: '新增流程' },
          // 生产模具表（2026-10-30 用户口径）：「在设备维护下边加上一个新面板，叫生产模具表…
          //   不需要审批，就是一个维护表，不需要多单据，就放一张表就行，根据现在系统上有的进行设计」。
          // 面板 PROD_MOLD（mode='archive'，维护表形态）复用已有的 rd_sinter_tolerance
          // （烧结尺寸表那 60 行模具数据），只补了「模具数量」一列 —— 见
          // tools/migrate-prod-mold-panel-20261030.sql 头部说明。车间按现有数据原样保留（1/1-3/3/4…）。
          { code: 'prodMold', title: '生产模具表', path: '/panelx/list/PROD_MOLD', panelCode: 'PROD_MOLD', icon: 'Setter', operationName: '新增流程' },
        ],
      },
    ],
  },
]

function walk(node, fn) {
  fn(node)
  if (node.children) node.children.forEach((c) => walk(c, fn))
}

export function flatMenus(tree) {
  const out = []
  walk({ children: tree || menuTree }, (n) => {
    if (n.path) out.push(n)
  })
  return out
}

export function findMenuByPath(path) {
  let hit = null
  walk({ children: menuTree }, (n) => {
    if (n.path === path) hit = n
  })
  return hit
}

export function filterTree(nodes, keyword) {
  const k = keyword.trim()
  if (!k) return nodes
  return nodes
    .map((n) => {
      if (n.children) {
        const children = filterTree(n.children, k)
        return children.length ? { ...n, children } : null
      }
      return n.title.includes(k) ? n : null
    })
    .filter(Boolean)
}

// 角色权限过滤：仅保留 visiblePanels 内的面板叶子；分组节点在子项全不可见时隐藏；admin 返回全量
export function filterMenuTree(tree, visiblePanels, isAdmin, user) {
  if (isAdmin) return tree
  const vis = Array.isArray(visiblePanels) ? visiblePanels : []
  const filterNode = (nodes) => {
    const out = []
    for (const n of nodes) {
      // adminOnly:整枝只对管理员可见(如「系统功能 → 组织架构 / 使用权限查看」)。
      //   这类叶子没有 panelCode 却带 path,原来会在下面那条 if (n.path) 里被判成有权而放行。
      if (n.adminOnly) continue
      // permKey(2026-10-25):按登录用户身上的布尔位判显隐 —— 如「供应商权限配置」不是 adminOnly,
      //   而是由组织架构授权(supplier 词)决定的 canConfigSupplierAccount。判定与路由守卫、后端闸门同源。
      //   未传 user(单测/旧调用)时该项不显示,避免把未授权入口渲染出来。
      if (n.permKey && !(user && user[n.permKey])) continue
      if (n.panelCode) {
        if (vis.includes(n.panelCode)) out.push({ ...n })
        continue
      }
      if (n.children && n.children.length) {
        const c = filterNode(n.children)
        if (c.length) out.push({ ...n, children: c })
        continue
      }
      if (n.path) out.push({ ...n })
    }
    return out
  }
  return filterNode(tree)
}
