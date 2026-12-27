import test from 'node:test'
import assert from 'node:assert/strict'
import { menuTree, filterMenuTree } from './menus.js'

/** 完工明细(2026-10-20 起「生产过程」升为一级目录,不再是 mfg 下的二级) */
test('完工明细为生产过程下的独立通用列表', () => {
  const proc = menuTree.find((n) => n.code === 'prodProcess')
  const entry = proc.children.find((n) => n.panelCode === 'WO_COMPLETION_LIST')
  assert.equal(entry?.title, '完工明细')
  assert.equal(entry?.path, '/panelx/list/WO_COMPLETION_LIST')
})

const rd = menuTree.find((node) => node.code === 'rd')
const group = (code) => (rd.children || []).find((node) => node.code === code)
const leafCodes = (node) => (node.children || []).map((child) => child.panelCode || child.code)

/**
 * 2026-11-06 用户口径：「现在要加新面板，这个单独做一个二级目录：样品就在研发管理里面」
 * ⇒ 二级分组由 4 个变 5 个，「样品」插在「项目管理」之后、「测试记录」之前
 *   （研发流程顺序：立项 → 打样 → 测试 → 出文件）。
 */
test('研发管理六个二级分组,顺序=项目管理/样品/自制料/测试记录/产品文件/共享文件', () => {
  // 2026-11-19 用户口径：「新建「自制料」分组，和样品平级」
  assert.deepEqual((rd.children || []).map((c) => c.code), ['rdProject', 'rdSample', 'rdSelfmade', 'rdTest', 'rdFiles', 'rdShare'])
  assert.deepEqual((rd.children || []).map((c) => c.title), ['项目管理', '样品', '自制料', '测试记录', '产品文件', '共享文件'])
})

test('样品组：两张单 + 进度页（外部-开发 / 外部-非开发 / 样品进度跟踪）', () => {
  // 2026-11-17 Excel #14：复制外部开发样品单 → 外部-非开发样品申请单
  // 2026-11-18 Excel #9：新增页面「样品进度跟踪 /rd/sampleFlow」（panelCode 复用 RD_SAMPLE_EXT，
  //   权限就是那张单的查看权；它是**页面入口**不是新面板 —— 去重后仍是 3 张单的码）
  assert.deepEqual(leafCodes(group('rdSample')),
    ['RD_SAMPLE_EXT', 'RD_SAMPLE_ND', 'RD_SAMPLE_EXT'])
  const flow = group('rdSample').children.find((c) => c.code === 'rdSampleFlow')
  assert.ok(flow, '要有样品进度跟踪入口')
  assert.equal(flow.path, '/rd/sampleFlow', '是独立页面，不是 /panelx/list 引擎列表')
  assert.equal(flow.panelCode, 'RD_SAMPLE_EXT', '权限复用外部开发样品单')
  const ext = group('rdSample').children.find((c) => c.panelCode === 'RD_SAMPLE_EXT')
  assert.equal(ext.title, '外部-开发样品')
  assert.equal(ext.path, '/panelx/list/RD_SAMPLE_EXT')
  // 非开发单是**独立面板**（不是复用 RD_SAMPLE_EXT 的 view），有自己面板码与路由
  const nd = group('rdSample').children.find((c) => c.panelCode === 'RD_SAMPLE_ND')
  assert.equal(nd.title, '外部-非开发样品')
  assert.equal(nd.path, '/panelx/list/RD_SAMPLE_ND')
})

/**
 * 2026-10-20 用户口径:「填完立项申请提交审批后不知道文件到哪个流程了……在项目管理里面加上一个项目流程管控,
 *   通过立项申请表的编号查流程走到哪里」。⇒ 项目管理组多一张只读盯单页 PROJECT_FLOW(排最后)。
 */
test('项目管理组保留原有四个入口，项目汇总表复用立项申请的查看权', () => {
  assert.deepEqual(leafCodes(group('rdProject')), ['RD_APPROVAL', 'RD_PLAN', 'RD_PROGRESS', 'PROJECT_FLOW', 'RD_APPROVAL'])
  const summary = group('rdProject').children.find(c => c.code === 'rdProjectSummary')
  assert.equal(summary.title, '项目汇总表')
  assert.equal(summary.path, '/rd/projectSummary')
  assert.deepEqual(filterMenuTree([summary], ['RD_PLAN', 'PROJECT_FLOW'], false), [])
  assert.deepEqual(filterMenuTree([summary], ['RD_APPROVAL'], false), [summary])
  const flow = group('rdProject').children.find((c) => c.panelCode === 'PROJECT_FLOW')
  assert.equal(flow.title, '项目进度查询')   // 2026-11-19 销售问题汇总 P13：项目流程管控 → 项目进度查询
  assert.equal(flow.path, '/rd/projectFlow', '页面级虚拟面板走专用路由,不是 /panelx/list')
  // 2026-11-11 用户口径「新的流程管控面板应该放在产品文件列表」⇒ 产品文件流程管控**不占菜单**:
  // 入口是产品文件列表侧栏那颗「流程管控」按钮(PanelxList),路由 /rd/productFlow 仍存在。
  assert.ok(!group('rdProject').children.some((c) => c.code === 'rdProductFlow'), '不挂菜单项')
})

test('测试记录组 = 数据记录表 9 张 + 实验室使用记录表 4 张 + 使用记录汇总表 4 张', () => {
  const test1 = group('rdTest')
  // 2026-12-10 用户口径:「为当前的三个试验记录汇总表增加一个分类(数据记录表和实验室使用记录表
  //   这种分类)」⇒ 三张汇总页从「实验室使用记录表」抽出,单独成一组(名称按后续口径=「使用记录汇总表」)。
  assert.deepEqual((test1.children || []).map((c) => c.code), ['rdData', 'rdLab', 'rdSummary'])
  const data = test1.children.find((c) => c.code === 'rdData')
  const lab = test1.children.find((c) => c.code === 'rdLab')
  const summary = test1.children.find((c) => c.code === 'rdSummary')
  // 2026-11-17 用户口径：「在数据记录表列下边…新设计一个面板，可以上传一些比较特殊的数据记录表」
  //   ⇒ 8 → 9（第 9 个是「特殊数据记录表」/rd/extraRecFile，页面级视图，不是 PanelxList 引擎面板）
  assert.equal((data.children || []).length, 9)
  assert.ok((data.children || []).some((c) => c.code === 'rdExtraRecFile'), '特殊数据记录表必须挂在数据记录表下')
  assert.equal((data.children || []).filter((c) => c.code !== 'rdExtraRecFile').length, 8, '原有 8 张记录表一个不少')
  // 2026-09-30:RD_DOM_TEST 由「内部委托测试申请单」升级为**一张单三个页签**的「测试申请单」
  // (面板编码不变 ⇒ 权限行/单据表/单据编号前缀全沿用);菜单名必须跟着改,否则用户找不到。
  // 2026-12-10:实验室使用记录表回到 4 张登记表(汇总页已迁到 rdSummary)。
  assert.equal((lab.children || []).length, 4)
  assert.deepEqual((lab.children || []).map((c) => c.title), [
    '加标水配置记录表', '测试申请单', '设备使用登记表', '仪器使用记录表',
  ])
  // 保留前三项顺序，追加加标水配置记录汇总表
  assert.equal(summary.title, '使用记录汇总表')
  assert.deepEqual((summary.children || []).map((c) => c.title), [
    '测试申请汇总表', '设备使用汇总表', '仪器使用汇总表', '加标水配置记录汇总表',
  ])
  assert.deepEqual((summary.children || []).map((c) => c.path), [
    '/qc/testApplySummary', '/rd/equipSummary', '/rd/instrSummary', '/rd/spikeWaterSummary',
  ], '四张汇总表都走专用路由')
  assert.deepEqual((summary.children || []).map((c) => c.panelCode), [
    'RD_DOM_TEST', 'EQUIP_SUMMARY', 'INSTR_SUMMARY', 'RD_SPIKE_WATER',
  ], '测试申请与加标水各自复用原单据权限，设备/仪器汇总是页面级虚拟面板')
  assert.ok(!JSON.stringify(menuTree).includes('内部委托测试申请单'), '旧菜单名不应残留')
})

test('产品文件组 7 张面板 + 1 个页面(2026-10-30 X烧结并入烧结工艺清单的双模板 Tab,不单独占菜单)', () => {
  // 2026-11-12:新增「产品文件流程管控」/rd/productFlow。它是**页面级只读视图**
  //   （数据源 GET /px/rdDevOverview，与产品文件列表同源），不是新面板，
  //   故 panelCode **刻意复用 RD_PROD_DOCLIST** —— 看得到产品文件列表的人才该看到它，
  //   不必新造一套授权，也不用动后端 PagePanelRegistry 与 yj_role_panel。
  //   ⇒ 叶子项 +1，但面板仍是 7 张，所以下面按"去重后的面板码"断言。
  const leaves = leafCodes(group('rdFiles'))
  assert.deepEqual(leaves, [
    'RD_PROD_INFO', 'RD_MOLD_PROC', 'RD_SPEC_DOC', 'RD_ASM_PROC', 'RD_INSP_PLAN',
    'RD_PROD_DOCLIST', 'RD_PROD_DOCLIST', 'RD_CHANGE',
  ], '产品文件流程管控复用 RD_PROD_DOCLIST 权限，作为第 8 个叶子项')
  assert.equal(new Set(leaves).size, 7, '去重后仍是 7 张面板')
  // 页面入口必须真的指向独立路由，别写成同一个 path
  const flowLeaf = group('rdFiles').children.find((c) => c.code === 'rdProductFlow')
  assert.ok(flowLeaf, '缺 rdProductFlow 菜单项')
  assert.equal(flowLeaf.path, '/rd/productFlow')
  // 下线面板不得从别处溜回导航(RD_MOLD_FORMULA/RD_ASM_BOM 仍是合法面板,只是没有菜单入口)
  const all = JSON.stringify(menuTree)
  assert.ok(!all.includes('RD_MOLD_FORMULA'), '菜单树里不应再有 RD_MOLD_FORMULA 入口')
  assert.ok(!all.includes('RD_ASM_BOM'), '菜单树里不应再有 RD_ASM_BOM 入口')
  // 2026-09-30 用户口径「样品编号表删掉」:面板已下架(元数据同批清理),
  // 菜单里不得再有它的入口或标题残留。
  assert.ok(!all.includes('RD_SAMPLE_NO'), '菜单树里不应再有 RD_SAMPLE_NO 入口')
  assert.ok(!all.includes('样品编号表'), '菜单树里不应再有「样品编号表」标题')
})

test('共享文件组:共享文件库(专用视图,path 非 panelx)', () => {
  const share = group('rdShare')
  assert.deepEqual(leafCodes(share), ['RD_SHARE_FILE'])
  assert.ok(!share.children[0].path.includes('/panelx/'), '共享文件库走专用路由 /rd/shareFile')
})

test('二级目录里不再出现"叶子项与分组混排"', () => {
  for (const node of rd.children || []) {
    assert.ok(Array.isArray(node.children) && node.children.length > 0, `${node.title} 应为分组`)
  }
})

/**
 * 2026-10-18 用户口径:「为采购订单补齐,采购订单明细表与采购订单统计表」。
 * 照「销售管理」同款三段式:单据 → 明细表 → 统计表。
 * 面板与视图由 tools/migrate-pu-order-detail-stats-20261018.sql 建,这里钉住**菜单入口**不丢。
 */
test('采购管理 = 采购订单 → 明细表 → 统计表(与销售管理同款三段式)', () => {
  const scm = menuTree.find((n) => n.code === 'scm')
  const purchase = (scm.children || []).find((c) => c.code === 'purchase')
  assert.ok(purchase, '应有 采购管理 分组')
  // 顺序即菜单顺序:单据 → 明细表 → 统计表(照抄 销售管理);2026-10-24 追加第四组「供应商门户」
  // ⚠ 组 code 以远端改版为准(purchaseDoc/purchaseDetail/purchaseStats,2026-10-25 合并时对齐)
  assert.deepEqual((purchase.children || []).map((c) => c.code), ['purchaseDoc', 'purchaseDetail', 'purchaseStats', 'supplier'])
  const codesOf = (node) => {
    if (Array.isArray(node)) return node.flatMap(codesOf)
    if (!node || typeof node !== 'object') return []
    return (node.panelCode ? [node.panelCode] : []).concat(codesOf(node.children))
  }
  // 2026-11-28 用户口径「先将特采单改为不合格品处理单（来料），放在品质的来料检验里面」:
  // QC_TC_IN 从 采购管理 > 单据 **迁回** 品质管理,并正名为不合格品处理单(来料)。
  // 2026-12-08 用户口径「帮我将当前的不合格处理单移动到质量单据中」⇒ 再迁到 品质管理 > 质量单据。
  assert.deepEqual(codesOf(purchase),
    ['PU_ORDER', 'PU_ORDER_DETAIL', 'PU_ORDER_STATS', 'SUPPLIER_PU_ORDER', 'SUPPLIER_ACCOUNT'])
  // 只能有一个入口:挂在 品质管理 > 质量单据,采购管理下不能再有
  const qc = menuTree.find((n) => n.code === 'qc')
  const qcCodes = JSON.stringify(qc)
  assert.ok(qcCodes.includes('QC_TC_IN'), '品质管理下必须挂不合格品处理单(来料)')
  assert.ok(!JSON.stringify(purchase).includes('QC_TC_IN'), '采购管理下不应再挂该单')
  for (const code of ['incoming', 'qcDoc']) {
    const grp = (qc.children || []).find((c) => c.code === code)
    assert.ok(grp, `应有「${code}」分组`)
    const hits = (grp.children || []).filter((x) => x.panelCode === 'QC_TC_IN')
    // 用户截图里箭头从「来料品质」的红框指向「质量单据」列最后一行
    assert.equal(hits.length, code === 'qcDoc' ? 1 : 0,
      code === 'qcDoc' ? '质量单据组里应有且只有一个不合格品处理单(来料)入口' : '来料品质组里不应再有不合格品处理单(来料)')
  }
  const qcDoc = (qc.children || []).find((c) => c.code === 'qcDoc')
  const tcinLeaf = (qcDoc.children || []).find((x) => x.panelCode === 'QC_TC_IN')
  assert.ok(tcinLeaf, '质量单据组里应有不合格品处理单(来料)')
  assert.equal(tcinLeaf.title, '不合格品处理单(来料)')
  assert.equal(tcinLeaf.path, '/panelx/list/QC_TC_IN')
  // 用户截图里箭头指向「质量单据」列最后一行 ⇒ 排在组末尾
  assert.equal((qcDoc.children || []).at(-1).panelCode, 'QC_TC_IN')
  // 两个报表都要能点进去(path 指向 panelx 列表),且标题就是「统计表」口径
  const leaf = (p) => (purchase.children || []).flatMap((c) => c.children || []).find((x) => x.panelCode === p)
  assert.equal(leaf('PU_ORDER_DETAIL').path, '/panelx/list/PU_ORDER_DETAIL')
  assert.equal(leaf('PU_ORDER_STATS').path, '/panelx/list/PU_ORDER_STATS')
  assert.equal(leaf('PU_ORDER_STATS').title, '采购订单统计表')
})

/**
 * 2026-10-24 起(2026-10-25 第三次澄清定稿;同日晚「放在供应商门户下面」调整):
 *   ·「供应商采购打印」= **独立面板 SUPPLIER_PU_ORDER**(采购订单的元数据副本,同一张表),
 *     工具栏只有 查询 + 打印(见后端 PANDA_BUTTONS),放在 采购管理 → 供应商门户 组;
 *   ·「供应商权限配置」= 页面级面板 SUPPLIER_ACCOUNT,同在该组,
 *     管理员 ∪ 组织架构里勾了「配置供应商账号」的角色可进(permKey 判)。
 * 用户口径(2026-10-25):「是多做一个和采购订单一样的供应商面版,只有打印按钮和查询
 *   (查询必须只能查供应商关联的数据)按钮的」+「放在供应商门户下面」。
 */
test('采购管理 = 单据 / 明细表 / 统计表 / 供应商门户(采购打印 + 权限配置)', () => {
  const scm = menuTree.find((n) => n.code === 'scm')
  const purchase = (scm.children || []).find((c) => c.code === 'purchase')
  assert.ok(purchase, '应有 采购管理 分组')
  assert.deepEqual((purchase.children || []).map((c) => c.code), ['purchaseDoc', 'purchaseDetail', 'purchaseStats', 'supplier'])

  // ① 供应商门户组:采购打印 + 权限配置(都在这一组下,用户口径「放在供应商门户下面」)
  const group = purchase.children.find((c) => c.code === 'supplier')
  assert.equal(group.title, '供应商门户')
  // 2026-12-15 用户口径「供应商打印的时候,对应有个历史送货单打印」⇒ 组里多一页(同一个面板权限 SUPPLIER_PU_ORDER)
  // 2026-12-15 第二轮:历史送货单打印改成「供应商采购打印」工具栏按钮跳转 ⇒ 菜单仍是两叶
  assert.deepEqual((group.children || []).map((c) => c.panelCode), ['SUPPLIER_PU_ORDER', 'SUPPLIER_ACCOUNT'])
  const printLeaf = group.children[0]
  assert.equal(printLeaf.title, '供应商采购打印')
  assert.equal(printLeaf.panelCode, 'SUPPLIER_PU_ORDER', '它是独立面板(采购订单的只读副本)')
  assert.equal(printLeaf.path, '/scm/supplierPrint')
  assert.ok(!printLeaf.adminOnly, '供应商采购打印不能是管理员专属 —— 供应商自己就要用它')

  const accountLeaf = group.children[1]
  assert.equal(accountLeaf.title, '供应商权限配置')
  assert.equal(accountLeaf.path, '/scm/supplierAccount')
  assert.ok(!accountLeaf.adminOnly, '供应商权限配置不再是管理员专属')
  assert.equal(accountLeaf.permKey, 'canConfigSupplierAccount')

  // ② 「单据」组里**不得**再重复挂一份采购打印(避免两处入口)
  const docGroup = purchase.children.find((c) => c.code === 'purchaseDoc')
  assert.ok(!(docGroup.children || []).some((c) => c.panelCode === 'SUPPLIER_PU_ORDER'),
    '供应商采购打印只能有一个入口(供应商门户),单据组里不应再挂')

  // ③ 供应商会话(visiblePanels 只含 SUPPLIER_PU_ORDER)看到的整棵树 = 一个叶子
  const supplierTree = filterMenuTree(menuTree, ['SUPPLIER_PU_ORDER'], false)
  const leaves = []
  const walk = (n) => { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object') return; if (n.panelCode) leaves.push(n.panelCode); (n.children || []).forEach(walk) }
  walk(supplierTree)
  // 2026-12-15:门户两页(采购打印 + 历史送货单打印),两页共用同一面板权限
  assert.deepEqual(leaves, ['SUPPLIER_PU_ORDER'], '供应商账号登录后菜单只剩「供应商采购打印」(历史送货单打印走工具栏按钮)')
  // ④ 没有 permKey 授权 ⇒ 权限配置不显示;授权后出现
  const noPerm = filterMenuTree([scm], ['SUPPLIER_PU_ORDER', 'SUPPLIER_ACCOUNT'], false, { canConfigSupplierAccount: false })
  const np = noPerm[0].children.find((c) => c.code === 'purchase').children.find((c) => c.code === 'supplier')
  assert.deepEqual((np?.children || []).map((c) => c.panelCode), ['SUPPLIER_PU_ORDER'],
    '未授权时供应商门户下只有采购打印')
  const authorized = filterMenuTree([scm], ['SUPPLIER_PU_ORDER', 'SUPPLIER_ACCOUNT'], false, { canConfigSupplierAccount: true })
  const ag = authorized[0].children.find((c) => c.code === 'purchase').children.find((c) => c.code === 'supplier')
  assert.deepEqual((ag?.children || []).map((c) => c.panelCode), ['SUPPLIER_PU_ORDER', 'SUPPLIER_ACCOUNT'],
    '被授权「配置供应商账号」的角色,菜单里应出现「供应商权限配置」')
})

/**
 * 2026-10-14 用户拍板:MES 自建「物料清单(BOM)」功能整体删除
 * (数据库 DROP TABLE bs_bom / DROP VIEW v_wo_kit,面板 BOM、BOM_FWD、BOM_REV、WO_KIT 同批下架)。
 * 菜单是被删的第一层入口 —— 这里钉住"不得从别处溜回导航",否则用户点进去就是空表/报错。
 */
test('自建 BOM 下线:菜单树里不得再有 物料清单(BOM)/工单齐套表(WO_KIT) 入口', () => {
  const all = JSON.stringify(menuTree)
  assert.ok(!all.includes('/panelx/list/BOM'), '菜单树里不应再有 物料清单 入口(或 BOM_FWD/BOM_REV 变体)')
  assert.ok(!all.includes('WO_KIT'), '菜单树里不应再有 工单齐套表 入口(v_wo_kit 已删)')
  assert.ok(!all.includes('工单齐套表'), '菜单树里不应再有「工单齐套表」标题')
  // ⚠ 2026-10-15 修正判据:原来这里断言"菜单树里不得出现「物料清单」标题" —— **判宽了**。
  //   当天下架的是**自建 BOM 那套**(表 bs_bom / 面板 BOM、BOM_FWD、BOM_REV),它们绝不能回来;
  //   而 **WLBOM(物料清单,表 mate)是另一个面板** —— 它一直都在库里(yj_panel 仍登记、mode=doc、
  //   line_table=mate、mate 表有数据),规格书「1.关键物料清单」引用的就是它,只是当天连菜单一起下线了。
  //   用户报障「物料清单面板入口没有在基础档案里面」⇒ 已按 README 的栏目顺序(计量单位/商品/物料清单/
  //   存货价格本)把 **WLBOM** 入口补回「物料及价格」栏。故本测试改为**按 panelCode 精确禁止**,
  //   仍能钉住"自建 BOM 不得溜回导航",同时不再误伤那个仍然在用的 WLBOM。
  const collectCodes = (node) => {
    if (Array.isArray(node)) return node.flatMap(collectCodes)
    if (!node || typeof node !== 'object') return []
    const self = node.panelCode ? [node.panelCode] : []
    return self.concat(collectCodes(node.children))
  }
  const codes = collectCodes(menuTree)
  for (const dead of ['BOM', 'BOM_FWD', 'BOM_REV', 'WO_KIT']) {
    assert.ok(!codes.includes(dead), `菜单树里不应再有已下架面板 ${dead} 的入口`)
  }
  assert.ok(codes.includes('WLBOM'), 'WLBOM(物料清单,表 mate)仍在用 —— 入口应在「物料及价格」栏里')
})

/**
 * 2026-09-18:新增 产品文件列表 与 样品编号表(设计对照的 2 张新面板)⇒ 21 → 23 张。
 * 2026-09-21:新增 产品变更申请单 RD_CHANGE ⇒ 23 → 24 张。
 * 2026-09-30:下架 样品编号表 RD_SAMPLE_NO(用户口径「样品编号表删掉」)⇒ 24 → 23 张。
 * 2026-10-20:新增 项目流程管控 PROJECT_FLOW(只读盯单页)⇒ 23 → 24 张。
 * 计数断言保留价值:防止面板被误删/误加而不自知。
 */
test('研发管理 30 个面板一个不少(含新增 项目流程管控 与两张样品单)', () => {
  const collect = (node) => (node.children || []).flatMap((child) => (child.children ? collect(child) : [child.panelCode]))
  const codes = collect(rd).filter(Boolean)
  // 2026-11-12:叶子项 26 → 27（新增「产品文件流程管控」页面入口，panelCode 复用 RD_PROD_DOCLIST）
  //   ⇒ **面板仍是 26 张**，叶子项 27。这里两个数都钉住，避免"多一个入口"被误当成"多一张面板"。
  // 2026-11-17:叶子项 27 → 28、面板 26 → 27（新增「特殊数据记录表」RD_EXTRA_REC_FILE，
  //   挂在「数据记录表」下；它是页面级视图 + 独立表，**算一张真面板**，与该面板的权限矩阵同名）。
  // 2026-11-17 Excel #14：再 +1（新增「外部-非开发样品 RD_SAMPLE_ND」，独立面板 + 独立入口）
  // 2026-11-18 Excel #9：样品组多一个「样品进度跟踪」页面入口（panelCode 复用 RD_SAMPLE_EXT）
  //   ⇒ 叶子项 29 → 30，**去重后面板数不变（仍 28 张）**。
  // 2026-11-20：实验室使用记录表下新增「仪器使用汇总表」INSTR_SUMMARY（页面级虚拟面板，
  //   与样品检验汇总表同构）⇒ 叶子项 30 → 31…累计到 33，去重面板 29 → 30。
  // 2026-11-19:叶子项 32 → 33（新增「测试申请汇总表」页面入口，panelCode 复用 RD_DOM_TEST）
  //   ⇒ 合并两侧后：叶子项 34、去重面板仍 30（INSTR_SUMMARY 新码 +1，测试申请汇总表复用不增）。
  // 2026-12-10：实验室使用记录表下新增「设备使用汇总表」EQUIP_SUMMARY（页面级虚拟面板）
  //   ⇒ 叶子项 35、去重面板 31。
  assert.equal(codes.length, 36, '叶子项 36 个，项目汇总表沿用立项申请权限')
  assert.equal(new Set(codes).size, 30, '去重后 30 张面板（+ RD_SELFMADE + INSTR_SUMMARY + EQUIP_SUMMARY）')
  assert.ok(codes.includes('RD_SELFMADE'), '自制料面板必须登记面板码（权限矩阵同源）')
  assert.ok(codes.includes('RD_SAMPLE_EXT'), '样品进度跟踪复用 RD_SAMPLE_EXT 的权限')
  assert.ok(codes.includes('RD_EXTRA_REC_FILE'), '特殊数据记录表必须登记面板码（权限矩阵同源）')
  assert.ok(codes.includes('PROJECT_FLOW'), '项目流程管控必须挂在研发管理下')
  // 2026-10-30:X烧结工艺清单(RD_X_SINTER)是 RD_MOLD_PROC 页面内的第二个 Tab,
  // 由 @core/views/MoldProcPanel.vue 承载 ⇒ **不占菜单项**,这里也不该出现。
  assert.ok(!codes.includes('RD_X_SINTER'), 'X烧结工艺清单不单独占菜单入口（已并入烧结工艺清单页）')
})

/**
 * 2026-10-20 用户口径:「把生产制造的生产计划和生产过程提成一级目录,生产制造这个一级目录不要了;
 *   把设备维护挪到系统管理平台」。
 * ⇒ 一级目录里不再有「生产制造」(mfg);生产计划 / 生产过程 各成一级;设备维护整组挂到「系统管理平台」。
 * 只动菜单分组:面板码/路由/权限词不变(可随时按本段回滚)。
 */
test('生产制造已拆:生产计划 / 生产过程 升为一级,设备维护移到系统管理平台', () => {
  const topCodes = menuTree.map((n) => n.code)
  assert.ok(!topCodes.includes('mfg'), '不应再有「生产制造」一级目录')
  const plan = menuTree.find((n) => n.code === 'plan')
  const proc = menuTree.find((n) => n.code === 'prodProcess')
  assert.equal(plan?.title, '生产计划')
  assert.equal(proc?.title, '生产过程')
  // 一级目录顺序:生产计划在生产过程之前(原 mfg 内顺序)
  assert.ok(topCodes.indexOf('plan') >= 0 && topCodes.indexOf('plan') < topCodes.indexOf('prodProcess'),
    '生产计划应在生产过程之前')
  // 设备维护:从生产域挪到「系统管理平台」(base),且不再挂在 plan/prodProcess 下
  const base = menuTree.find((n) => n.code === 'base')
  const device = (base.children || []).find((c) => c.code === 'device')
  assert.equal(device?.title, '设备维护')
  // 2026-10-30 追加「生产模具表」PROD_MOLD（维护表，复用 rd_sinter_tolerance）
  assert.deepEqual((device.children || []).map((c) => c.panelCode), ['EQUIP_CHECK', 'MAINT_PLAN', 'PROD_MOLD'])
  assert.ok(!(plan.children || []).some((c) => c.code === 'device'), '生产计划下不应再有设备维护')
  assert.ok(!(proc.children || []).some((c) => c.code === 'device'), '生产计划下不应再有设备维护')
})

/**
 * 2026-10-30 用户口径:「把生产领料和工序报工这两个 app 的面版重新放在一个新的『手机扫码』
 *   (和生产计划平级)导航下。工序报工不变。生产领料重写。」
 *
 * 2026-11-09 用户口径(本轮):「手机扫码下面原来的四个面版对加一个父目录叫生产扫码登记。
 *   和实验室手机登记在同一级。」+「研发图片上的 3 个面版也要对应的做手机端,在手机扫码下面,
 *   叫实验室记录手机登记。」
 *   ⇒ 手机扫码下变成两个**同级分组**:
 *       · 生产扫码登记 prodScanReg = 原来那 4 项(code/panelCode/path/顺序一个字节没动);
 *       · 实验室记录手机登记 labMobile = 研发那三张记录表的手机版(面板码复用 PC 那三份)。
 *
 * 钉住四件事:
 *   ① 一级目录里有「手机扫码」(code=mobileScan),且与「生产计划」平级(同在 menuTree 顶层);
 *   ② 它的二级 = 生产扫码登记 / 实验室记录手机登记(顺序即菜单顺序);
 *   ③ 生产扫码登记下仍是原来那 4 项,面板码/地址不变(旧入口不挪窝,只多包一层);
 *   ④ 实验室记录手机登记下是 加标水/设备使用/仪器使用 三张,**面板码就是研发管理里那三张**
 *      (手机端存同一张单 ⇒ 数据回填到同一面板),且旧位置不得残留第二个入口。
 */
test('手机扫码:二级 = 生产扫码登记(原 4 项)+ 实验室记录手机登记(研发 3 张)', () => {
  const scan = menuTree.find((n) => n.code === 'mobileScan')
  assert.ok(scan, '应有一级目录 mobileScan(手机扫码)')
  assert.equal(scan.title, '手机扫码')
  // 平级:同在顶层,且顺序在生产计划之前(用户按「先扫码、后排产」的现场顺序找菜单)
  const topCodes = menuTree.map((n) => n.code)
  assert.ok(topCodes.includes('plan'), '生产计划应仍是一级目录')
  assert.ok(topCodes.indexOf('mobileScan') < topCodes.indexOf('plan'),
    '手机扫码应排在生产计划之前')

  // ② 同级分组(2026-11-09:原 4 项包进「生产扫码登记」,与「实验室记录手机登记」同级)
  //   2026-12-05:再插入「自制料制程拍照」—— 与实验室记录同一套骨架,但对象是研发管理·自制料的制程记录
  assert.deepEqual((scan.children || []).map((c) => c.code), ['prodScanReg', 'labMobile', 'selfmadePhoto', 'mobileMoldQuality'])
  assert.deepEqual((scan.children || []).map((c) => c.title),
    ['生产扫码登记', '实验室记录手机登记', '自制料制程拍照', '成型品质'])

  // ③ 生产扫码登记 = 原来那 4 项,面板码/标题/地址/顺序一律不变
  //   (2026-11-16:在「生产领料」后插入「其他领料 / 其他退料」两页,原有 4 项的相对顺序不变)
  //   (2026-11-18:再插入「生产退料」—— 退料从生产领料里独立成面板,紧跟生产领料之后)
  //   (2026-12-05:混料之后插入「半成品打印 / 半成品领料」—— 混料提交直接跳半成品打印)
  //   (2026-12-06:「半成品打印」并入「扫码混料」不再单独占菜单 —— 混料提交后自动进那一单的称重/打标页)
  const prod = scan.children.find((c) => c.code === 'prodScanReg')
  assert.deepEqual((prod.children || []).map((c) => c.code),
    ['mobilePickCreate', 'mobilePick', 'mobileReturn', 'mobileOtherPickCreate', 'mobileOtherPick', 'mobileOtherRet', 'mobileReceipt',
      'mobileMixScan', 'mobileMixConfirm', 'mobileMixQuery', 'mobileFrameLabel', 'mobileWoBomSheet', 'mobileSemiPick', 'mobileReport', 'mobileFinishPick', 'mobileFinishMove', 'mobileFinishLabel', 'printStation'])
  assert.deepEqual((prod.children || []).map((c) => c.panelCode),
    ['MOBILE_PICK_CREATE', 'MOBILE_PICK', 'MOBILE_RETURN', 'MOBILE_OTHER_PICK_CREATE', 'MOBILE_OTHER_PICK', 'MOBILE_OTHER_RET', 'MOBILE_RECEIPT',
      'MIX_SCAN', 'MOBILE_MIX_CONFIRM', 'MOBILE_MIX_QUERY', 'MOBILE_FRAME_LABEL', 'MOBILE_WO_BOM_SHEET', 'SEMI_PICK', 'MOBILE_REPORT', 'FINISH_PICK', 'FINISH_MOVE', 'FINISH_LABEL', 'PRINT_STATION'])
  assert.deepEqual((prod.children || []).map((c) => c.title),
    ['生产领料申请', '仓库发料', '生产退料', '其他领料申请', '其他领料', '其他退料', '仓库收货确认',
      '扫码混料', '混料完成确认', '混料记录扫码', '灌料打标', '工单物料表', '半成品领料', '工序报工', '成品扫码出库', '扫码调拨仓位', '成品打码', '自动打印'])
  assert.deepEqual((prod.children || []).map((c) => c.path), [
    '/panelx/list/MOBILE_PICK_CREATE', '/panelx/list/MOBILE_PICK', '/panelx/list/MOBILE_RETURN',
    '/panelx/list/MOBILE_OTHER_PICK_CREATE', '/panelx/list/MOBILE_OTHER_PICK', '/panelx/list/MOBILE_OTHER_RET',
    '/panelx/list/MOBILE_RECEIPT', '/panelx/list/MOBILE_MIX_SCAN',
    '/panelx/list/MOBILE_MIX_CONFIRM', '/panelx/list/MOBILE_MIX_QUERY',
    '/panelx/list/MOBILE_FRAME_LABEL', '/panelx/list/MOBILE_WO_BOM_SHEET',
    '/panelx/list/MOBILE_SEMI_PICK',
    '/panelx/list/MOBILE_REPORT', '/panelx/list/MOBILE_FINISH_PICK', '/panelx/list/MOBILE_FINISH_MOVE', '/panelx/list/MOBILE_FINISH_LABEL', '/sys/printStation',
  ])
  // 2026-11-16:其他领料 = 其他出库单(扣库存);其他退料 = 生产退料单(业务类型仍写「生产退料」)
  const OTHER = prod.children.find((c) => c.code === 'mobileOtherPick')
  const OTHERRET = prod.children.find((c) => c.code === 'mobileOtherRet')
  assert.equal(OTHER.panelCode, 'MOBILE_OTHER_PICK')
  assert.equal(OTHERRET.panelCode, 'MOBILE_OTHER_RET')
  // 2026-11-18:生产退料紧跟仓库发料(退料从领料里独立成面板),其他领料/退料再跟在后面
  const RETURN = prod.children.find((c) => c.code === 'mobileReturn')
  assert.equal(RETURN.panelCode, 'MOBILE_RETURN', '生产退料是独立的面板码')
  assert.equal(prod.children.indexOf(RETURN), prod.children.indexOf(
    prod.children.find((c) => c.code === 'mobilePick')) + 1, '生产退料紧跟仓库发料')
  const REQUEST = prod.children.find((c) => c.code === 'mobileOtherPickCreate')
  assert.equal(prod.children.indexOf(REQUEST), prod.children.indexOf(RETURN) + 1, '其他领料申请紧跟生产退料')
  assert.equal(prod.children.indexOf(OTHER), prod.children.indexOf(REQUEST) + 1, '其他领料紧跟其他领料申请')
  assert.equal(prod.children.indexOf(OTHERRET), prod.children.indexOf(OTHER) + 1, '其他退料紧跟其他领料')

  // ④ 实验室记录手机登记 = 研发那三张记录表(独立授权，数据回填到同一面板)
  const lab = scan.children.find((c) => c.code === 'labMobile')
  assert.equal(lab.title, '实验室记录手机登记')
  assert.deepEqual((lab.children || []).map((c) => c.title),
    ['加标水配置记录表', '设备使用登记表', '仪器使用记录表'])
  assert.deepEqual((lab.children || []).map((c) => c.panelCode),
    ['MOBILE_LAB_SPIKE_WATER', 'MOBILE_LAB_EQUIP_USE', 'MOBILE_LAB_INSTR_USE'])
  assert.deepEqual((lab.children || []).map((c) => c.path), [
    '/panelx/list/MOBILE_LAB_SPIKE_WATER',
    '/panelx/list/MOBILE_LAB_EQUIP_USE',
    '/panelx/list/MOBILE_LAB_INSTR_USE',
  ])
  // 测试申请单是三页签的申请单据,不属于「实验室记录」手机端范围
  assert.ok(!(lab.children || []).some((c) => c.panelCode === 'RD_DOM_TEST'))
  // 三张记录表在研发管理里**仍保留电脑端入口**(手机端是并列入口,不是搬家)
  const rdTest = (rd.children || []).find((c) => c.code === 'rdTest')
  const rdLab = rdTest.children.find((c) => c.code === 'rdLab')
  const rdSummary = rdTest.children.find((c) => c.code === 'rdSummary')
  // 2026-12-10:汇总页从「实验室使用记录表」抽出成「使用记录汇总表」分组
  //   ⇒ 实验室使用记录表恢复 4 张登记表，四张汇总页在 rdSummary，手机端只做登记。
  assert.deepEqual(leafCodes(rdLab),
    ['RD_SPIKE_WATER', 'RD_DOM_TEST', 'RD_EQUIP_USE', 'RD_INSTR_USE'])
  assert.deepEqual(leafCodes(rdSummary),
    ['RD_DOM_TEST', 'EQUIP_SUMMARY', 'INSTR_SUMMARY', 'RD_SPIKE_WATER'])
  assert.ok(!(lab.children || []).some((c) => c.panelCode === 'INSTR_SUMMARY'),
    '手机端「实验室记录手机登记」只做登记,不放汇总页')
  assert.ok(!(lab.children || []).some((c) => c.panelCode === 'EQUIP_SUMMARY'),
    '手机端「实验室记录手机登记」只做登记,不放设备使用汇总页')

  // ⑤ 自制料制程拍照(2026-12-05):一个分组一张叶子;
  //   2026-12-17 改为**独立页面码 MOBILE_SELFMADE_PHOTO**(组织架构「手机扫码」里才有这一项)
  const smp = scan.children.find((c) => c.code === 'selfmadePhoto')
  assert.equal(smp.title, '自制料制程拍照')
  assert.deepEqual((smp.children || []).map((c) => c.panelCode), ['MOBILE_SELFMADE_PHOTO'])
  assert.deepEqual((smp.children || []).map((c) => c.path), ['/panelx/list/MOBILE_SELFMADE_PHOTO'])

  // 旧位置不得再残留(生产计划组里) —— 否则侧栏两个「生产领料」入口
  const plan = menuTree.find((n) => n.code === 'plan')
  assert.ok(!(plan.children || []).some((c) => c.code === 'prodPick' || c.code === 'prodReport'),
    '生产计划组里不应再有 prodPick/prodReport(已迁到手机扫码)')
  assert.ok(!JSON.stringify(plan).includes('"PROD_PICK"') && !JSON.stringify(plan).includes('"PROD_REPORT"'),
    '生产计划组里不应再有 PROD_PICK/PROD_REPORT 面板码')
  // 叶子 code 必须全树唯一(Vue key / el-tree node-key / 菜单覆盖表主键都按 code)
  const allLeafCodes = []
  const walk2 = (n) => {
    if (Array.isArray(n)) return n.forEach(walk2)
    if (!n || typeof n !== 'object') return
    if (!n.children) allLeafCodes.push(n.code)
    ;(n.children || []).forEach(walk2)
  }
  walk2(scan)
  assert.equal(new Set(allLeafCodes).size, allLeafCodes.length, '手机扫码内叶子 code 不得重复')
})

/**
 * 2026-10-18 用户口径「把生产制造模块里面的生产执行和生产记录合并一下改为生产过程」。
 * 合并只改菜单分组,面板入口与顺序保持原样:原生产执行 4 项在前、原生产记录 6 项在后。
 * 顺序被钉住是为了防止合并时不小心丢项或重排(用户按现有位置找菜单)。
 * 2026-10-22:新增只读报表「混料记录」WO_MIXING_LIST,按用户口径插在「物料混合记录」之后
 *   (原 6 项 → 7 项),其余 10 项顺序不动。
 *
 * 2026-12-01 用户口径「把我红框内的框选的模块内容都隐藏不显示,当前系统中这些无作用」:
 *   红框 7 项(生产异常处理单 / 生产日报表 / 投料确认单 / 物料混合记录 / 造粒记录 / 无黑处理登记 /
 *   封箱确认)只摘菜单入口 ⇒ 本组现役 4 项(红框外的 工序报工单/报工记录/完工明细/混料记录)。
 *   走轻路线(yj_panel/yj_field/yj_role_panel 元数据、物理表、/panelx/list/<CODE> 路由原样保留),
 *   所以这里钉「菜单树里不得再有这 7 张面板的入口/标题」,不是「面板已删」——
 *   恢复 = 放开 menus.js 里那 7 行 `【2026-12-01 隐藏】` 注释,届时本用例改回 11 项。
 */
test('生产过程组保留五项原有记录，新增只读全流程追溯并复用生产工单权限', () => {
  const proc = menuTree.find((n) => n.code === 'prodProcess')
  // 2026-12-01 云端把 7 张记录类面板摘出菜单(PROD_ABN/DAY_REPORT/FEED_CONFIRM/MIX_RECORD/GRAN_RECORD/WH_RECORD/PACK_CONFIRM),
  // 合并 origin/main 时保留该决定;本地 2026-12-05 新增的「半成品领料记录」SEMI_PICK_LIST 照旧紧跟混料记录之后。
  assert.deepEqual((proc.children || []).map((c) => c.panelCode), [
    'WO_REPORT', 'WO_REPORT_LIST', 'WO_COMPLETION_LIST', 'WO_MIXING_LIST', 'SEMI_PICK_LIST', 'WORK_ORDER_LIST',
  ])
  assert.deepEqual((proc.children || []).map((c) => c.title), [
    '工序报工单', '报工记录', '完工明细', '混料记录', '半成品领料记录', '生产全流程追溯',
  ])
  // 摘的是菜单入口,不是面板 ⇒ 全树范围内都不得再出现这 7 个面板码/标题
  const all = JSON.stringify(menuTree)
  for (const p of ['PROD_ABN', 'DAY_REPORT', 'FEED_CONFIRM', 'MIX_RECORD', 'GRAN_RECORD', 'WH_RECORD', 'PACK_CONFIRM']) {
    assert.ok(!all.includes(`"${p}"`), `菜单树里不应再有 ${p} 入口`)
  }
  for (const t of ['生产异常处理单', '生产日报表', '投料确认单', '物料混合记录', '造粒记录', '无黑处理登记', '封箱确认']) {
    assert.ok(!all.includes(t), `菜单树里不应再有「${t}」标题`)
  }
})

/**
 * 2026-10-16 用户口径「去除当前这两个菜单内的单据」:
 * 样品管理(样品申请单 SAMPLE_REQ)与经典单据(工序派工单 DISPATCH / 委外加工单 OUTSOURCE_ORDER /
 * 工序派工单明细表 DISPATCH_DETAIL / 工序派工单统计表 DISPATCH_STATS)两组整体摘除。
 * 走轻路线(元数据与物理表保留可回滚)⇒ 钉住的是「菜单里不得再有入口」,不是「面板已删」。
 * 恢复 = 放开 menus.js 里那两段的注释,届时本测试必须同步改回。
 *
 * 2026-11-30 订正:用户口径「样品管理中增加新的列为样品管理,并将送样登记表和样品检验汇总表转移到
 *   样品管理列下面」⇒ 标题「样品管理」被**新分组 qcSampleMgmt**(样品检验 › 样品管理)重新使用。
 *   下架口径不变:老分组 code='sample' 与 5 张老面板仍不得出现 ⇒ 标题黑名单只留「经典单据」,
 *   改按 code 钉(标题可复用,code 不复用)。
 */
test('样品管理(老分组) / 经典单据 两组下架:菜单树里不得再有这 5 张面板的入口或分组', () => {
  // 2026-10-20:「生产制造」一级目录已拆,故改为在全树范围内钉(原来只看 mfg.children)
  const allGroups = []
  const collect = (nodes) => nodes.forEach((n) => { allGroups.push(n); if (n.children) collect(n.children) })
  collect(menuTree)
  for (const code of ['sample', 'legacy']) {
    assert.ok(!allGroups.some((c) => c.code === code), `不应再有 ${code} 二级分组`)
  }
  // 「样品管理」标题自 2026-11-30 起由 qcSampleMgmt 持有(见上方说明),故不再按标题钉它
  for (const title of ['经典单据']) {
    assert.ok(!allGroups.some((c) => c.title === title), `不应再有「${title}」分组`)
  }
  const all = JSON.stringify(menuTree)
  for (const p of ['SAMPLE_REQ', 'DISPATCH', 'OUTSOURCE_ORDER', 'DISPATCH_DETAIL', 'DISPATCH_STATS']) {
    assert.ok(!all.includes(`"${p}"`), `菜单树里不应再有 ${p} 入口`)
  }
})

test('生产计划(2026-10-20 起为一级目录)的明细/统计表挂在所属业务对象下(与销售管理同款)', () => {
  const plan = menuTree.find((n) => n.code === 'plan')
  const group = () => plan
  // 域内顺序 = 单据 → 明细表 → 统计表(照抄 智能供应链·销售管理)
  // 2026-10-16:生产计划域的四个看板页面(订单结转/生产工单/快速排产/工单排产)新增了
  // **页面级虚拟面板码**(权限化,定义见后端 PagePanelRegistry),故也进入本断言 ——
  // 顺序即 menus.js 里的菜单顺序,改菜单必须同步这里。
  // 2026-10-17:生产工单明细表/统计表(MANU_ORDER_DETAIL/MANU_ORDER_STATS)**下架**
  //   —— 载体视图读的是正式库 0 行的 bd_manu_order/bl_manu_order,打开即空表,且从未被打开过
  //   (migrate-drop-manu-order-report-panels-20261017.sql),故从本断言里移除。
  // 2026-10-22 补:2026-10-20/21 新增的两张页面级面板(生产领料 PROD_PICK / 工序报工 PROD_REPORT)
  //   当时只改了 menus.js,没同步本断言 ⇒ 这里长期红着;按现有菜单顺序补回来。
  // 2026-10-30:**生产领料 / 工序报工 两张已迁到新一级目录「手机扫码」(MOBILE_PICK / MOBILE_REPORT)**,
  //   不再属于生产计划;本断言同步移除,改由下方「手机扫码」用例另钉。
  // 2026-10-29 补(合并远端):工序流程追踪卡 PROC_FLOW_CARD 仍留在「生产计划」组,紧跟工单排产。
  // 2026-11-08 补:生产工序进度看板 WORK_ORDER_PROGRESS 紧跟「生产工单」,只读,动作 view/query。
  assert.deepEqual((group().children || []).map((c) => c.panelCode).filter(Boolean),
    ['ORDER_CONVERT', 'WORK_ORDER_LIST', 'WORK_ORDER_LIST', 'WO_BOM_SHEET', 'WORK_ORDER_PROGRESS', 'SCHEDULE_BOARD', 'WORK_ORDER_BOARD', 'PROC_FLOW_CARD', 'LINE_LOAD'])
  assert.deepEqual(plan.children.filter(c => c.panelCode === 'WORK_ORDER_LIST').map(c => [c.title, c.path]), [
    ['生产工单', '/prod/plan/workOrderList'],
    ['已结案工单', '/prod/plan/workOrderClosed'],
  ])
  // 下架后不该再出现在菜单树里:防"删了数据库却漏删菜单",反之亦然
  const all = JSON.stringify(plan)
  for (const p of ['MANU_ORDER_DETAIL', 'MANU_ORDER_STATS']) {
    assert.equal(all.split(`"${p}"`).length - 1, 0, `${p} 已下架,不该再出现在生产计划菜单里`)
  }
})

// 2026-10-18:数采平台(dc)的二级项是**页面级叶子**——三页是 Vue 页面,不是 yj_panel 面板,
//   因此没有 panelCode、也不该再套一层分组。这里不是"放宽断言",而是对它单独钉更严的口子:
//   必须带 /dc/ 路由前缀、不带 panelCode/operationName、code 与 path 一一对应。
// 2026-10-20:生产计划 / 生产过程 由「生产制造」下的二级目录升为一级目录 ⇒ 它们的一级子项是
//   带 panelCode 的**面板叶子**(不是再套一层分组),与 dc 同款但必须挂面板码。
const PAGE_LEAF_GROUPS = new Set(['dc'])
// 2026-10-30:新一级目录「手机扫码」曾是「带面板码的页面级叶子」(不是再套一层分组)。
// 2026-11-09 用户口径「手机扫码下面原来的四个面版对加一个父目录叫生产扫码登记。和实验室手机登记在同一级」
//   ⇒ 手机扫码改为**带面板的二级分组**(生产扫码登记 / 实验室记录手机登记),走下面通用分支;
//   分组内的叶子仍是带面板码的页面(断言在「手机扫码:二级 = …」那条用例里)。
// 2026-11-16:样品检验(qcSample)由「品质管理」的二级分组提升为**一级模块**(用户口径
//   「样品检验需要单独放在外面的位置,相当于单独一个模块实现了」) ⇒ 它的一级子项是带
//   面板码的**面板叶子**(送样登记表 SAMPLE_REG / 检验委托单 INSP_COMMISSION)。
// 2026-11-17:新增第三个叶子「样品检验汇总表」INSP_SUMMARY(用户口径「按一个时间范围,去导出
//   有多少人送了啥样品测试啥,安排检测工作」)—— 页面级虚拟面板,专用路由 /qc/inspSummary。
// 2026-11-30:用户口径「样品管理中增加新的列为样品管理,并将送样登记表和样品检验汇总表转移到
//   样品管理列下面」⇒ qcSample 的二级目录**混排**:「样品管理」分组(两个叶子)+「检验委托单」叶子,
//   故从 PANEL_LEAF_GROUPS 移出,登记进 MIXED_LEVEL_GROUPS(层级同构断言按"分组 / 面板叶子"二选一校验)。
const PANEL_LEAF_GROUPS = new Set(['plan', 'prodProcess'])
/** 二级目录允许"分组 + 面板叶子"混排的一级模块(分组必须有子项,叶子必须带面板码) */
const MIXED_LEVEL_GROUPS = new Set(['qcSample'])
test('样品检验为独立一级模块,紧跟品质管理(样品管理[送样登记表/汇总表] + 检验委托单)', () => {
  const topCodes = menuTree.map((n) => n.code)
  const qcAt = topCodes.indexOf('qc')
  const sampleAt = topCodes.indexOf('qcSample')
  const dmAt = topCodes.indexOf('dm')
  assert.ok(qcAt >= 0, '应有品质管理一级目录')
  assert.equal(sampleAt, qcAt + 1, '样品检验应紧随品质管理之后(一级模块)')
  assert.ok(sampleAt < dmAt, '样品检验应在数据建模之前')
  const node = menuTree[sampleAt]
  assert.equal(node.title, '样品检验')
  // 2026-11-30:二级 = 检验委托单(叶子) + 样品管理(分组);送样登记表/汇总表挪进「样品管理」
  //   同日用户订正「那就不改名称了,把委托检验单放在左侧即可」⇒ 检验委托单排在**最前**
  assert.deepEqual((node.children || []).map((c) => c.code), ['qcInspCommission', 'qcSampleMgmt'])
  assert.deepEqual((node.children || []).map((c) => c.title), ['检验委托单', '样品管理'])
  const mgmt = node.children.find((c) => c.code === 'qcSampleMgmt')
  assert.equal(mgmt.title, '样品管理')
  assert.deepEqual((mgmt.children || []).map((c) => c.code), ['qcSampleReg', 'qcInspSummary', 'qcSampleCode'])
  assert.deepEqual((mgmt.children || []).map((c) => c.title), ['送样登记表', '样品检验汇总表', '送样代码'])
  assert.deepEqual((mgmt.children || []).map((c) => c.panelCode), ['SAMPLE_REG', 'INSP_SUMMARY', 'SAMPLE_CODE'])
  assert.equal(node.children.find((c) => c.code === 'qcInspCommission').panelCode, 'INSP_COMMISSION')
  // 汇总表是页面级虚拟面板:走专用路由,不能写成 /panelx/list(否则会落进通用面板)
  const summary = mgmt.children.find((c) => c.panelCode === 'INSP_SUMMARY')
  assert.equal(summary.path, '/qc/inspSummary')
  // 迁移而非复制:品质管理下不得残留旧分组/旧面板入口
  const qcJson = JSON.stringify(menuTree.find((n) => n.code === 'qc'))
  assert.ok(!qcJson.includes('qcSample'), '品质管理下不应再有 qcSample 分组')
  assert.ok(!qcJson.includes('SAMPLE_REG') && !qcJson.includes('INSP_COMMISSION') && !qcJson.includes('INSP_SUMMARY'),
    '品质管理下不应再挂样品检验的面板')
})

test('送样代码独立授权，查看汇总表不会附带送样代码权限', () => {
  const entries = (panels) => filterMenuTree(menuTree, panels, false)
    .find(n => n.code === 'qcSample').children.find(n => n.code === 'qcSampleMgmt').children
  assert.deepEqual(entries(['SAMPLE_CODE']).map(n => n.path), ['/panelx/list/SAMPLE_CODE'])
  assert.deepEqual(entries(['INSP_SUMMARY']).map(n => n.panelCode), ['INSP_SUMMARY'])
})

test('导航层级同构:一级模块的二级目录一律是"带面板的分组",不出现裸叶子/空壳层', () => {
  for (const g of menuTree) {
    if (!g.children || !g.children.length) continue // 我的桌面 等暂无二级
    if (PAGE_LEAF_GROUPS.has(g.code)) {
      for (const c of g.children) {
        assert.ok(typeof c.path === 'string' && c.path.startsWith('/dc/'), `${g.title} > ${c.title} 应是 /dc/ 下的页面级路由`)
        // 2026-10-20:三页挂上页面级虚拟面板码(DC_CONFIG/DC_MONITOR/DC_STATS),才能在
        //   组织架构「角色与面板权限」里授权 —— 口径与订单结转等四个看板一致。
        assert.ok(/^DC_[A-Z]+$/.test(String(c.panelCode)), `${g.title} > ${c.title} 应带 DC_* 页面面板码`)
        assert.equal(c.children, undefined, `${g.title} > ${c.title} 是页面级叶子,不该再套分组`)
      }
      continue
    }
    if (PANEL_LEAF_GROUPS.has(g.code)) {
      for (const c of g.children) {
        assert.ok(typeof c.panelCode === 'string' && c.panelCode.length > 0, `${g.title} > ${c.title} 应带面板编码`)
        assert.equal(c.children, undefined, `${g.title} > ${c.title} 是面板叶子,不该再套分组`)
      }
      continue
    }
    if (MIXED_LEVEL_GROUPS.has(g.code)) {
      // 2026-11-30:允许"分组 + 面板叶子"混排(样品检验 = 样品管理分组 + 检验委托单叶子)。
      //   仍然逐项校验:是分组就必须有子项,是叶子就必须带面板码 —— 不许出现空壳层或裸叶子。
      for (const c of g.children) {
        if (Array.isArray(c.children)) {
          assert.ok(c.children.length > 0, `${g.title} > ${c.title} 是空壳分组`)
        } else {
          assert.ok(typeof c.panelCode === 'string' && c.panelCode.length > 0, `${g.title} > ${c.title} 应带面板编码`)
        }
      }
      continue
    }
    for (const c of g.children) {
      assert.ok(Array.isArray(c.children) && c.children.length > 0, `${g.title} > ${c.title} 应是"带面板的分组"`)
    }
  }
})

/**
 * 2026-10-18 用户口径:「智能供应链里面的库存核算,库存明细,库存统计和库存报表。单独提出来写在一个
 * 和智能供应链同一级下的目录下(新建为)库存管理」。
 * 终态 = 「库存管理」是与「智能供应链」同级的**独立一级目录**,四个分组整体搬过去(顺序不变);
 *       「智能供应链」只剩 销售管理 / 采购管理。
 * 判定口径 = 面板编码集合:同一张面板不得在两个一级目录里各挂一次,也不得从「智能供应链」溜回来。
 */
test('WMS管理 = 与智能供应链同级的一级目录,含 库存核算/库存明细/库存统计/库存报表 四组', () => {
  const topCodes = menuTree.map((n) => n.code)
  assert.ok(topCodes.includes('inv'), '应有一级目录 WMS管理(inv)')
  const inv = menuTree.find((n) => n.code === 'inv')
  assert.equal(inv.title, 'WMS管理')
  const scm = menuTree.find((n) => n.code === 'scm')
  assert.equal(topCodes.indexOf('inv'), topCodes.indexOf('scm') + 1, 'WMS管理紧随智能供应链(同级)')

  // 五个分组:code 保持原值(权限/页签/展开记忆都按 code 走),顺序 = 核算 → 明细 → 统计 → 报表 → 条码管理
  // (条码管理 2026-10-18 并入库存管理:它与库存报表同属 WMS 域,合并在「库存管理」下比留在智能供应链更顺)
  assert.deepEqual((inv.children || []).map((c) => c.code), ['invAcct', 'invDetail', 'invStats', 'invReports', 'barcode'])
  assert.deepEqual((inv.children || []).map((c) => c.title), ['库存核算', '库存明细', '库存统计', '库存报表', '条码管理'])

  // 智能供应链:四个库存分组一个都不该留下
  assert.deepEqual((scm.children || []).map((c) => c.code), ['sales', 'purchase'])

  const codesOf = (node) => {
    if (Array.isArray(node)) return node.flatMap(codesOf)
    if (!node || typeof node !== 'object') return []
    const self = node.panelCode ? [node.panelCode] : []
    return self.concat(codesOf(node.children))
  }
  const invCodes = codesOf(inv)
  // 库存核算 10 张单据 + 明细 8 + 统计 8 + 报表 4 + 条码管理 3 = 33 张面板,另加 2026-10-20
  //   给「扫码领料」挂的页面级面板码 BARCODE_SCAN_PICK(此前无码 ⇒ 任何人可进,也不在权限矩阵里)
  //   ⇒ 34。2026-10-18 的增项:调拨单 TRANSFER / 盘点单 STOCKTAKE 及其明细表/统计表。
  // 2026-10-22:库存核算新增只读报表「生产领料」PROD_PICK_LIST(数据源 dbo.outh 的 src=6 材料出库)
  // 2026-10-21:再加「工单扫码领料」页面级面板码 WORK_ORDER_PICK(按工单+BOM 作业);
  //   「扫码领料记录」复用同一个面板码(同一作业的留痕查询,不另开权限码)
  //   ⇒ 合并后挂点 37、唯一 36(重复的只有 WORK_ORDER_PICK,这是共用面板码的**预期**)。
  // 2026-11-13 新增两张退货类单据(销售退货单 SALE_IN / 生产退料单 MATERIAL_RET)+ 各自明细表/统计表,
  //   6 个新挂点全唯一 ⇒ 挂点 37+6=43、唯一 36+6=42。
  // 2026-11-16 新增只读报表「生产退料明细表」PROD_RET_LIST(与生产领料明细表成对,数据源 = 生产退料单)
  //   ⇒ 挂点 43+1=44、唯一 42+1=43。
  // 2026-11-18 用户口径「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除」:
  //   三个挂点一并撤除(BARCODE_SCAN_PICK 1 + WORK_ORDER_PICK 2)⇒ 挂点 44-3=41、唯一 43-2=41
  //   (撤掉那对重复挂点后,挂点数与唯一数相等)。
  assert.equal(invCodes.length, 45, `WMS管理应有 45 个面板码挂点,实际 ${invCodes.length}`)
  assert.equal(new Set(invCodes).size, 45, 'WMS管理内唯一面板码应为 45（含成品分仓、仓位明细及两张记录）')
  // 生产领料明细表 / 生产退料明细表:2026-11-17 用户口径「图二红框的两个明细表要放在库存明细里面」
  //   ⇒ 由「库存核算 > 单据」移到「库存明细」组(只换导航位置,面板码/路径/权限都不动),
  //   位置紧挨 生产领料单明细表 / 生产退料单明细表(领料↔材料出库、退料↔退料单,本是一体两面)。
  const invAcct = (inv.children || []).find((c) => c.code === 'invAcct')
  // ⚠ 子组 code 以远端改版为准:invAcctDoc(原 doc)
  const docGroup = (invAcct.children || []).find((c) => c.code === 'invAcctDoc')
  const detailGroup = (inv.children || []).find((c) => c.code === 'invDetail')
  const docCodes = (docGroup.children || []).map((c) => c.panelCode)
  const detailCodes = (detailGroup.children || []).map((c) => c.panelCode)
  assert.ok(!docCodes.includes('PROD_PICK_LIST'), '生产领料明细表已移出「库存核算 > 单据」')
  assert.ok(!docCodes.includes('PROD_RET_LIST'), '生产退料明细表已移出「库存核算 > 单据」')
  const pickLeaf = (detailGroup.children || []).find((c) => c.panelCode === 'PROD_PICK_LIST')
  // 2026-11-16:显示名由「生产领料」改为「生产领料明细表」(面板码与路径都不动)
  assert.equal(pickLeaf?.title, '生产领料明细表')
  assert.equal(pickLeaf?.path, '/panelx/list/PROD_PICK_LIST')
  // 2026-11-13:生产领料单后面紧跟「生产退料单」(MATERIAL_RET,领/退成对)
  assert.equal(docCodes.indexOf('MATERIAL_RET'), docCodes.indexOf('MATERIAL_OUT') + 1,
    '生产退料单应紧跟生产领料单')
  // 2026-11-17:领料明细紧跟生产领料单明细表,退料明细紧跟生产退料单明细表(领/退两张明细表成对)
  assert.equal(detailCodes.indexOf('PROD_PICK_LIST'), detailCodes.indexOf('MATERIAL_OUT_DETAIL') + 1,
    '生产领料明细表应紧跟生产领料单明细表')
  const retLeaf = (detailGroup.children || []).find((c) => c.panelCode === 'PROD_RET_LIST')
  assert.equal(retLeaf?.title, '生产退料明细表')
  assert.equal(retLeaf?.path, '/panelx/list/PROD_RET_LIST')
  assert.equal(detailCodes.indexOf('PROD_RET_LIST'), detailCodes.indexOf('MATERIAL_RET_DETAIL') + 1,
    '生产退料明细表应紧跟生产退料单明细表')
  // 销售退货单紧跟销售出库单(一出一进配成对)
  assert.equal(docCodes.indexOf('SALE_IN'), docCodes.indexOf('SALE_OUT') + 1,
    '销售退货单应紧跟销售出库单')
  // 2026-11-18:两个扫码页(BARCODE_SCAN_PICK / WORK_ORDER_PICK)随用户口径下架 ——
  //   作业能力改由「手机扫码 → 扫码混料」(MIX_SCAN)承接,故这里**断言它们不在了**
  //   (留着断言"应该在"会让回归闸失去意义:菜单删了测试还绿)。
  assert.ok(!invCodes.includes('BARCODE_SCAN_PICK'), '扫码领料入口已于 2026-11-18 下架,不该再挂面板码')
  assert.ok(!invCodes.includes('WORK_ORDER_PICK'), '工单扫码领料入口已于 2026-11-18 下架,不该再挂面板码')
  assert.ok(invCodes.includes('STOCK_DETAIL') && invCodes.includes('STOCK_BALANCE'), '库存明细/报表入口应在WMS管理')
  // 调拨单 / 盘点单:库存核算里唯二「审核即改 kucun」的新单据 —— 单据 + 明细表 + 统计表 入口钉死
  for (const p of ['TRANSFER', 'TRANSFER_DETAIL', 'TRANSFER_STATS',
                   'STOCKTAKE', 'STOCKTAKE_DETAIL', 'STOCKTAKE_STATS']) {
    assert.ok(invCodes.includes(p), `WMS管理下应有 ${p} 入口`)
  }
  const scmCodes = codesOf(scm)
  for (const p of invCodes) {
    assert.ok(!scmCodes.includes(p), `${p} 已在WMS管理下,不应再从智能供应链暴露`)
  }
})

/**
 * 2026-10-18 用户口径:「将基础档案改名为系统管理平台」;同日第二轮:「把现在系统管理平台里面的面板
 * 全部挪到数据建模,然后把这个做成入口写到系统管理平台里面」(顶栏用户下拉那几项收成一页)。
 * 终态 = 一级目录 code 仍是 'base'(路由/展开态/页签/权限都不按标题走),但**不挂任何业务面板**,
 *       只剩一个「系统功能」分组:系统管理(入口页 sys/console) / 组织架构 / 使用权限查看。
 */
test('系统管理平台(base)= 系统功能入口 + 设备维护(2026-10-20 从生产域搬来)', () => {
  const base = menuTree.find((n) => n.code === 'base')
  assert.equal(base.title, '系统管理平台')
  assert.deepEqual((base.children || []).map((c) => c.code), ['sysFunc', 'device'])
  const sysFunc = base.children[0]
  assert.equal(sysFunc.title, '系统功能')
  // 2026-10-19 追加「数据备份」(sysBackup,管理员专属的数据安全页:数据库主动/自动备份);
  // 2026-10-23 追加「菜单设计」(sysMenuDesign,管理员专属:改导航名称/分组/顺序/隐藏)
  assert.deepEqual((sysFunc.children || []).map((c) => c.code), ['sysConsole', 'sysOrg', 'sysUsage', 'sysBackup', 'sysMenuDesign'])
  // 组织架构 / 使用权限查看 / 数据备份 / 菜单设计 = 管理员专属(adminOnly,filterMenuTree 只对 isAdmin 放行)
  assert.deepEqual((sysFunc.children || []).filter((c) => c.adminOnly).map((c) => c.code), ['sysOrg', 'sysUsage', 'sysBackup', 'sysMenuDesign'])
  const topTitles = menuTree.map((n) => n.title)
  assert.ok(!topTitles.includes('基础档案'), '一级菜单不应再有「基础档案」')
  // 迁出后只剩 sysFunc(无面板)+ device(设备维护:点检记录 / 保养计划 / 生产模具表)
  assert.deepEqual((base.children[1].children || []).map((c) => c.panelCode), ['EQUIP_CHECK', 'MAINT_PLAN', 'PROD_MOLD'])
  // 32 张基础资料面板仍不许回来(口径见下一条测试),整枝只允许 device 这三个码
  const panelCodes = [...JSON.stringify(base).matchAll(/"panelCode":"([A-Z0-9_]+)"/g)].map((m) => m[1])
  assert.deepEqual([...new Set(panelCodes)].sort(), ['EQUIP_CHECK', 'MAINT_PLAN', 'PROD_MOLD'])
})

/**
 * 2026-10-18 第二轮落点:原「基础数据/物料及价格/生产/财务」四组 32 张面板整组进「数据建模」。
 * 菜单侧只挂出其中一部分(库存状况 STOCK_STATUS / 往来单位 PARTNER 早在 2026-09-17 就下线;
 * 客户分组 CUSGRP / 物料分组 MATGRP / 供应商分组 SUPGRP / 检验项目 QC_ITEM / 检验计划 QC_PLAN /
 * 烧结公差 RD_SINTER_TOL 与明细面板 ERPLG_ROW 本就没有菜单项),
 * 故 28 = 字段管理 + 数据字典 + 迁来的 25 张 + 组装物料清单(2026-10-30 新增,挂「生产」组)。
 * ⚠ 「ERP导入日志 ERPLG」已按 2026-10-18 后续口径迁到一级目录「ERP系统集成」,不再计入数据建模。
 * 2026-11-18:混料物料清单 MIX_BOM 挂「物料及价格」组(烧结侧基础数据)⇒ 28 → **29**。
 * 2026-12-16:成型配方物料替代表 MIX_SUBSTITUTE 紧跟 MIX_BOM，合计 30 张。
 */
test('数据建模(dm)接住系统管理平台迁来的四组面板(整树里每张只挂一次)', () => {
  const dm = menuTree.find((n) => n.code === 'dm')
  const codesOf = (node) => {
    if (Array.isArray(node)) return node.flatMap(codesOf)
    if (!node || typeof node !== 'object') return []
    const self = node.panelCode ? [node.panelCode] : []
    return self.concat(codesOf(node.children))
  }
  const dmCodes = codesOf(dm)
  const moved = ['DEPT', 'EMP', 'WH', 'WHLOC', 'KHDA', 'GFDA', 'REGION', 'PROJ', 'UOM',
    'INV', 'WLBOM', 'INV_PRICE', 'MIX_BOM', 'EQUIP', 'TEAM', 'WC', 'PROD_LINE', 'OP', 'ROUTE', 'OP_TIME',
    'REJECT', 'FIN_TAX', 'SETTLE', 'CUR', 'FIN_EXP', 'FIN_ACC']
  for (const code of moved) {
    assert.ok(dmCodes.includes(code), `系统管理平台迁来的面板 ${code} 应在数据建模下`)
  }
  assert.equal(dmCodes.length, 30, `数据建模应有 30 张面板入口,实际 ${dmCodes.length}`)
  assert.equal(new Set(dmCodes).size, 30, '数据建模内不应有重复面板')
  const material = dm.children.find(n => n.code === 'bmat')
  const substitute = material.children.find(n => n.panelCode === 'MIX_SUBSTITUTE')
  assert.equal(substitute.title, '成型配方物料替代表')
  assert.equal(substitute.path, '/panelx/list/MIX_SUBSTITUTE')
  assert.equal(material.children.indexOf(substitute), material.children.findIndex(n => n.panelCode === 'MIX_BOM') + 1)
  assert.equal(codesOf(menuTree).filter(code => code === 'MIX_SUBSTITUTE').length, 1)
  // 2026-10-20:设备维护整组搬进系统管理平台 ⇒ base 下允许 EQUIP_CHECK / MAINT_PLAN 两张,
  //   基础资料那 32 张仍不许回来
  const baseCodes = codesOf(menuTree.find((n) => n.code === 'base'))
  assert.deepEqual([...new Set(baseCodes)].sort(), ['EQUIP_CHECK', 'MAINT_PLAN', 'PROD_MOLD'],
    '系统管理平台只应挂设备维护三张(2026-10-20 迁入两张 + 2026-10-30 生产模具表)')
})

/**
 * 2026-10-30 用户口径:「组装物料清单需要单独分出来放在数据建模中生产部分」。
 * 落点 = 数据建模(dm) → 生产(bprod) 组,面板码 ASM_BOM,地址 /panelx/list/ASM_BOM;
 * 全树只挂一次(不许在基础档案/WMS 里再挂一份),否则同一张单会出现两个入口。
 */
test('组装物料清单 ASM_BOM 挂在「数据建模 → 生产」且全树只挂一次', () => {
  const dm = menuTree.find((n) => n.code === 'dm')
  const prod = (dm.children || []).find((n) => n.code === 'bprod')
  assert.ok(prod, '数据建模下应有「生产」分组')
  const leaf = (prod.children || []).find((c) => c.panelCode === 'ASM_BOM')
  assert.ok(leaf, '「生产」组下应有组装物料清单 ASM_BOM')
  assert.equal(leaf.path, '/panelx/list/ASM_BOM')
  assert.equal(leaf.title, '组装物料清单')
  const acc = []
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!n || typeof n !== 'object') return
    if (n.panelCode) acc.push(n.panelCode)
    ;(n.children || []).forEach(walk)
  }
  walk(menuTree)
  assert.equal(acc.filter((c) => c === 'ASM_BOM').length, 1, 'ASM_BOM 在菜单树里只应挂一次')
})

/**
 * 2026-11-18 用户口径(截图圈的是「数据建模 → 物料及价格 → 存货价格本」下面那一格):
 * 「烧结工艺也要实现一个混料物料清单能被这里两种烧结工艺清单中的bom表填入进去」。
 * 落点 = 数据建模(dm) → 物料及价格(bmat) 组,面板码 MIX_BOM,地址 /panelx/list/MIX_BOM;
 * 全树只挂一次(与组装物料清单 ASM_BOM 同一套规矩)。
 */
test('混料物料清单 MIX_BOM 挂在「数据建模 → 物料及价格」且全树只挂一次', () => {
  const dm = menuTree.find((n) => n.code === 'dm')
  const bmat = (dm.children || []).find((n) => n.code === 'bmat')
  assert.ok(bmat, '数据建模下应有「物料及价格」分组')
  const leaf = (bmat.children || []).find((c) => c.panelCode === 'MIX_BOM')
  assert.ok(leaf, '「物料及价格」组下应有混料物料清单 MIX_BOM')
  assert.equal(leaf.path, '/panelx/list/MIX_BOM')
  assert.equal(leaf.title, '混料物料清单')
  // 顺序:紧跟 存货价格本(用户截图圈的就是那一格)
  const codes = (bmat.children || []).map((c) => c.panelCode)
  assert.equal(codes.indexOf('MIX_BOM'), codes.indexOf('INV_PRICE') + 1,
    '混料物料清单应紧跟在 存货价格本 之后')
  const acc = []
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!n || typeof n !== 'object') return
    if (n.panelCode) acc.push(n.panelCode)
    ;(n.children || []).forEach(walk)
  }
  walk(menuTree)
  assert.equal(acc.filter((c) => c === 'MIX_BOM').length, 1, 'MIX_BOM 在菜单树里只应挂一次')
})

/**
 * adminOnly 叶子(没 panelCode 却带 path)以前会被 filterMenuTree 的 if (n.path) 当"有权限"放行,
 * 非管理员因此能在侧边栏点到组织架构/使用权限查看。这里钉住修正后的行为。
 */
test('filterMenuTree:非管理员看不到 adminOnly 叶子,管理员全量可见', () => {
  const base = menuTree.find((n) => n.code === 'base')
  const vis = () => []
  const filtered = filterMenuTree([base], vis(), false)[0]
  const codes = (filtered?.children || []).flatMap((g) => (g.children || []).map((c) => c.code))
  assert.ok(codes.includes('sysConsole'), '非管理员应仍能用「系统管理」入口页')
  assert.ok(!codes.includes('sysOrg'), '非管理员不应看到组织架构')
  assert.ok(!codes.includes('sysUsage'), '非管理员不应看到使用权限查看')
  assert.ok(!codes.includes('sysBackup'), '非管理员不应看到数据备份(备份文件=全库数据拷贝)')
  const admin = filterMenuTree([base], vis(), true)[0]
  // 2026-10-20:base 下多了「设备维护」组(设备点检记录 / 保养计划),按组拆开断言
  const adminGroups = (admin.children || []).map((g) => ({ code: g.code, kids: (g.children || []).map((c) => c.code) }))
  // 2026-10-19:数据安全 · 数据库备份(sysBackup)接在系统功能组末尾,管理员专属
  // 2026-10-23:菜单设计(sysMenuDesign)再往后接一格,同样管理员专属
  assert.deepEqual(adminGroups, [
    { code: 'sysFunc', kids: ['sysConsole', 'sysOrg', 'sysUsage', 'sysBackup', 'sysMenuDesign'] },
    { code: 'device', kids: ['equipCheck', 'maintPlan', 'prodMold'] },
  ])
})

/**
 * 2026-10-18 用户口径(第二版):「在系统左侧菜单写一个 erp 系统集成的目录,目录下把 erp 导入日志
 * 移动到他下方;再写一个 erp 集成配置清单…」。
 * 终态 = 一级目录「ERP系统集成」(erpInteg) → ERP集成配置清单(ERP_INTEG,页面级虚拟面板) / ERP导入日志(ERPLG);
 *       数据建模只保留 字段管理 / 数据字典;系统管理平台两份都不得再挂(防两边各挂一份)。
 */
test('ERP系统集成 = 一级目录,含 配置清单 / ERP导入日志', () => {
  const erp = menuTree.find((n) => n.code === 'erpInteg')
  assert.ok(erp, '应有一级目录 ERP系统集成(erpInteg)')
  assert.equal(erp.title, 'ERP系统集成')
  // 二级是「集成管理」分组(导航层级同构:一级下面不出现裸叶子),两个面板都挂在该组下
  const grp = (erp.children || [])[0]
  assert.ok(grp?.children?.length, 'ERP系统集成 下应是「带面板的分组」')
  assert.deepEqual((grp.children || []).map((c) => c.panelCode), ['ERP_INTEG', 'ERPLG'])
  assert.equal(grp.children[0].path, '/erp/integConfig')

  // 数据建模 = 字段管理 / 数据字典 + 系统管理平台迁来的四组(ERP集成分组已随用户口径迁出)
  const dm = menuTree.find((n) => n.code === 'dm')
  assert.deepEqual((dm.children || []).map((c) => c.title),
    ['字段管理', '数据字典', '基础数据', '物料及价格', '生产', '财务'])
  // 系统管理平台迁来的 32 张面板必须真的挂在数据建模下(与 merge 前本地口径一致)
  const dmPanels = (() => {
    const acc = []
    const walk = (n) => { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object') return; if (n.panelCode) acc.push(n.panelCode); (n.children || []).forEach(walk) }
    walk(dm)
    return acc
  })()
  for (const p of ['DEPT', 'EMP', 'WH', 'INV', 'PROD_LINE', 'FIN_ACC']) {
    assert.ok(dmPanels.includes(p), `数据建模下应有 ${p}`)
  }

  const codesOf = (node) => {
    if (Array.isArray(node)) return node.flatMap(codesOf)
    if (!node || typeof node !== 'object') return []
    const self = node.panelCode ? [node.panelCode] : []
    return self.concat(codesOf(node.children))
  }
  const erpCodes = codesOf(erp)
  for (const p of ['ERP_INTEG', 'ERPLG']) {
    assert.ok(erpCodes.includes(p), `ERP系统集成下应有 ${p}`)
  }
  const dmCodes = codesOf(dm)
  for (const p of ['FIELDMGR', 'ZDGL']) {
    assert.ok(dmCodes.includes(p), `数据建模下应有 ${p}`)
  }
  assert.ok(!dmCodes.includes('ERPLG'), 'ERPLG 已迁到 ERP系统集成,数据建模里不应再有入口')
  // 迁移而非复制:系统管理平台里不得再出现这两个面板
  const baseCodes = codesOf(menuTree.find((n) => n.code === 'base'))
  for (const p of ['ZDGL', 'ERPLG']) {
    assert.ok(!baseCodes.includes(p), `${p} 已迁出,系统管理平台里不应再有入口`)
  }
  // 整棵树里每张面板只挂一次
  const all = codesOf(menuTree)
  for (const p of ['FIELDMGR', 'ZDGL', 'ERPLG', 'ERP_INTEG']) {
    assert.equal(all.filter((c) => c === p).length, 1, `${p} 在整个菜单树里应恰好出现一次`)
  }
})

/**
 * 2026-10-16 用户口径:「删除当前成型检验单和切炭检验单,以及成品检验规范。」
 * 走的是**重路线**(与上一批 5 张只摘菜单不同):面板元数据、译名、报工自动出单钩子与物理表
 * (qc_mold_insp_head/_detail、qc_cut_insp_head/_detail、qc_fin_spec_head/_detail)全部删除,
 * 见 tools/migrate-drop-qc-mold-cut-finspec-20261016.sql。这里钉住「菜单里不得再有入口」——
 * 面板都没了,放开注释也恢复不了;要回退得先跑备份里的建表/元数据脚本。
 */
test('成型检验单 / 切炭检验单 / 成品检验规范 已下架:菜单树里不得再有入口', () => {
  const all = JSON.stringify(menuTree)
  for (const p of ['QC_MOLD_INSP', 'QC_CUT_INSP', 'QC_FIN_SPEC']) {
    assert.ok(!all.includes(`"${p}"`), `菜单树里不应再有 ${p} 入口`)
  }
  for (const t of ['成型检验单', '切炭检验单', '成品检验规范']) {
    assert.ok(!all.includes(t), `菜单树里不应再有「${t}」标题`)
  }
  // 制程品质组现役 = 首件 / 制程 / 组装成品 / 出厂检验报告 / 巡线检验 五张(2026-10-30 增 QC_OQC_REPORT;
  // 2026-11-14 增 QC_LINE_PATROL「巡线检验」——用户口径「设定在品质模块下面,放在出厂检验报告后面」);质量单据组现役 = 7 张
  // (2026-10-23:该组 code 由 'process' 改为 'qcProcess' —— 与「工序 OP」叶子重名,菜单覆盖表要求 code 全树唯一)
  const qc = menuTree.find((n) => n.code === 'qc')
  const group = (code) => (qc.children || []).find((c) => c.code === code)
  // 2026-11-23 用户口径「增加当前出货检验两个表的明细表」⇒ 制程品质组在两张单之后各加一张只读明细表
  //   (QC_PROC_INSP_DETAIL / QC_ASM_INSP_DETAIL)，其余顺序不变。
  assert.deepEqual((group('qcProcess').children || []).map((c) => c.panelCode),
    ['QC_FIRST_INSP', 'QC_PROC_INSP', 'QC_ASM_INSP', 'QC_PROC_INSP_DETAIL', 'QC_ASM_INSP_DETAIL',
      'QC_OQC_REPORT', 'QC_LINE_PATROL'])
  // 2026-11-24 用户口径「表观就转向不合格处理(成品)」⇒ 质量单据组 7 → 8 张(不合格品处理单(成品) QC_BHCP)
  // 2026-12-08 用户口径「帮我将当前的不合格处理单移动到质量单据中」⇒ 来料处理单从「来料品质」并进来,8 → 9 张
  const testSheet = group('qcDoc').children.find(c => c.code === 'qcMaterialTest')
  assert.equal(testSheet.title, '委托测试单')
  assert.equal(testSheet.path, '/panelx/list/QC_MATERIAL_TEST')
  assert.deepEqual((group('qcDoc').children || []).map((c) => c.panelCode),
    ['QC_BHG', 'QC_BHC', 'QC_BHCP', 'QC_BHZ', 'QC_JJF', 'QC_SCP', 'QC_MATERIAL_TEST', 'QC_LYB', 'QC_SCY', 'QC_TC_IN'])
  assert.ok((group('qcDoc').children || []).some((c) => c.panelCode === 'QC_BHCP'), '质量单据组应有「不合格品处理单(成品)」')
})

/**
 * 2026-10-18 用户口径(附件一 WMS 三条「条码管理」):三个只读报表面板,一批一码,
 * 半成品先走「报工数据派生视图」。这里钉住入口与形态:
 *   · 三个 panelCode 必须在导航里且各自独立(不能挤成一张面板);
 *   · 走的必须是通用面板路由 /panelx/list/<code>(后端 flat 面板,前端零页面)。
 */
test('条码管理组(库存管理下):只剩材料/半成品/成品 三个只读面板', () => {
  const inv = menuTree.find((n) => n.code === 'inv')
  const bc = (inv.children || []).find((c) => c.code === 'barcode')
  assert.ok(bc, '库存管理下应有「条码管理」分组')
  assert.equal(bc.title, '条码管理')
  const panelLeaves = (bc.children || []).filter((c) => c.panelCode && c.path.startsWith('/panelx/list/'))
  assert.deepEqual(panelLeaves.map((c) => c.panelCode),
    ['BARCODE_MAT', 'BARCODE_WIP', 'BARCODE_FIN'])
  assert.deepEqual(panelLeaves.map((c) => c.title),
    ['材料仓条码管理', '半成品仓条码管理', '成品仓条码管理'])
  for (const leaf of panelLeaves) {
    assert.equal(leaf.path, '/panelx/list/' + leaf.panelCode)
  }
  // 2026-11-18 用户口径:「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除」
  //   ⇒ 本组**只留三个只读条码面板**;三个扫码叶子(code / path / panelCode)一个都不该在。
  const codes = (bc.children || []).map((c) => c.code)
  assert.deepEqual(codes, ['barcodeMat', 'barcodeWip', 'barcodeFin'],
    '条码管理下只应有三个只读条码面板(扫码领料/工单扫码领料/扫码领料记录已于 2026-11-18 删除)')
  for (const gone of ['BARCODE_SCAN_PICK', 'WORK_ORDER_PICK']) {
    assert.ok(!(bc.children || []).some((c) => c.panelCode === gone), `${gone} 不该再出现在条码管理里`)
  }
})

/**
 * 2026-11-18:扫码混料(用户口径「在手机扫码里面加一个扫码混料的面版」)。
 * 钉住:① 在「手机扫码 → 生产扫码登记」组内;② 页面级面板码 MIX_SCAN;
 * ③ 地址走 /panelx/list/MOBILE_MIX_SCAN(与其它手机扫码页同形态,router 里有静态路由)。
 */
test('手机扫码:生产扫码登记里有「扫码混料」入口(MIX_SCAN)', () => {
  const ms = menuTree.find((n) => n.code === 'mobileScan')
  assert.ok(ms, '应有「手机扫码」一级目录')
  const reg = (ms.children || []).find((c) => c.code === 'prodScanReg')
  assert.ok(reg, '手机扫码下应有「生产扫码登记」分组')
  const mix = (reg.children || []).find((c) => c.code === 'mobileMixScan')
  assert.ok(mix, '生产扫码登记下应有「扫码混料」入口')
  assert.equal(mix.title, '扫码混料')
  assert.equal(mix.panelCode, 'MIX_SCAN', '扫码混料应挂页面级面板码 MIX_SCAN')
  assert.equal(mix.path, '/panelx/list/MOBILE_MIX_SCAN')
  const codes = (reg.children || []).map((c) => c.code)
  assert.equal(codes.indexOf('mobileReceipt'), codes.indexOf('mobileOtherRet') + 1)
  assert.equal(codes.indexOf('mobileMixScan'), codes.indexOf('mobileReceipt') + 1)
})
