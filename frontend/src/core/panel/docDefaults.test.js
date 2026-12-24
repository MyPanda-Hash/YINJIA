import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  lockedPersonLabel, applyDocDefaults, todayStr, docNoFromDate,
} from './docDefaults.js'

/**
 * 这组断言守的是 2026-09-11 用户报的问题:
 * 「这两个文件面板(立项申请/项目实施计划)的申请立项人,新增单据时默认为当前操作用户的姓名」。
 *
 * 背景(实查得出,别退回旧写法):
 *  · RD_APPROVAL/RD_PLAN 都在 DOC_ARCHIVE_PANELS 里——新增保存后管理员是「已归档」、
 *    普通用户是「审批中」,**都不经过草稿态**;所以旧代码把默认值挂在 PanelxList 那个
 *    要求 draftEditable 的 watch 上,等于永不执行。
 *  · 新增真正经过的界面是 NewVoucherDialog,默认值必须在那里、保存之前带出。
 *  · RD_PLAN **没有**「申请立项人」字段,它的人是「负责人」。
 *
 * ⚠ 2026-10-08 变更(研发流程图③④,m01625 用户口径):
 *   RD_PLAN「负责人」**不再锁定当前登录人**。定级后先在立项申请表上「分发对接人」,
 *   对接人签核并「确认责任人」,该责任人经 REF_SYNONYMS(项目责任人 → 负责人)在
 *   选「文档编号」参照时带入 RD_PLAN.负责人(该字段 yj_field.editable=0,不带入就永远空)。
 *   所以「新增实施计划 ⇒ 负责人=当前用户」是**错误行为**,本文件改成反向断言守着。
 */

const USER = { realName: '彭于晏', userName: 'glm53' }
const T = '2026-09-11'

test('锁定字段:立项申请=申请立项人;实施计划不再锁定(负责人来自「项目责任人」带入)', () => {
  assert.equal(lockedPersonLabel('RD_APPROVAL'), '申请立项人')
  assert.equal(lockedPersonLabel('RD_PLAN'), null)
  assert.equal(lockedPersonLabel('RD_PROGRESS'), null)
  assert.equal(lockedPersonLabel('RD_FILTER_EFF'), null)
})

test('新增立项申请:申请立项人=当前用户姓名', () => {
  const form = {}
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: true, today: T })
  assert.equal(form['申请立项人'], '彭于晏')
})

test('新增实施计划:负责人**不**填当前用户(2026-10-08 起由「项目责任人」参照带入)', () => {
  const form = {}
  applyDocDefaults('RD_PLAN', form, USER, { isNew: true, today: T })
  // 反例守卫:若哪天有人把 RD_PLAN:'负责人' 加回 LOCKED_PERSON,这条会红。
  assert.equal('负责人' in form, false)
})

test('实施计划不该凭空多出「申请立项人」键(该面板没有这个字段,多余键会在保存时静默丢弃)', () => {
  const form = {}
  applyDocDefaults('RD_PLAN', form, USER, { isNew: true, today: T })
  assert.equal('申请立项人' in form, false)
})

test('新增:锁定字段以当前用户为准,即使表单里已有别的值也覆盖(该字段用户不可改)', () => {
  const form = { 申请立项人: '别人' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: true, today: T })
  assert.equal(form['申请立项人'], '彭于晏')
})

test('新增立项申请:申请立项日期=今天、文件管理人=陈秀丽(仅空值时带出)', () => {
  const form = {}
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: true, today: T })
  assert.equal(form['申请立项日期'], T)
  assert.equal(form['文件管理人'], '陈秀丽')
})

test('新增:非锁定默认值不覆盖已填内容(用户可改)', () => {
  const form = { 文件管理人: '张三', 申请立项日期: '2026-01-01' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: true, today: T })
  assert.equal(form['文件管理人'], '张三')
  assert.equal(form['申请立项日期'], '2026-01-01')
})

test('打开既有草稿(isNew=false):锁定字段保留原值——弃审后打开单据不能把申请人改成操作人', () => {
  const form = { 申请立项人: '张三' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: false, today: T })
  assert.equal(form['申请立项人'], '张三')
  assert.equal('负责人' in form, false)
})

test('打开既有草稿且申请人为空:也不补当前用户(操作人≠申请人)', () => {
  const form = { 申请立项人: '' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: false, today: T })
  assert.equal(form['申请立项人'], '')
})

test('打开既有草稿:非锁定默认值仍按空值补(保持原有行为)', () => {
  const form = { 文件管理人: '' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: false, today: T })
  assert.equal(form['文件管理人'], '陈秀丽')
})

test('当前用户姓名为空:不写入空串,也不新增空键', () => {
  const form = {}
  applyDocDefaults('RD_APPROVAL', form, { realName: '', userName: '' }, { isNew: true, today: T })
  assert.equal('申请立项人' in form, false)
})

test('当前用户只有账号没有姓名:退回账号(与 user store 的 realName getter 同口径)', () => {
  const form = {}
  applyDocDefaults('RD_APPROVAL', form, { realName: '', userName: 'glm53' }, { isNew: true, today: T })
  assert.equal(form['申请立项人'], 'glm53')
})

test('其它面板的既有默认值不变:进度查询=工程技术中心,数据记录表=密级/适用范围/测试主题', () => {
  const prog = {}
  applyDocDefaults('RD_PROGRESS', prog, USER, { isNew: true, today: T })
  assert.equal(prog['文件使用范围'], '工程技术中心')
  assert.equal('申请立项人' in prog, false)

  const rec = {}
  applyDocDefaults('RD_FILTER_EFF', rec, USER, { isNew: true, today: T })
  assert.equal(rec['密级'], '保密')
  assert.equal(rec['适用范围'], '银嘉内部')
  assert.equal(rec['测试主题'], '伊可普需求2炭棒除VOC测试')
  assert.equal('负责人' in rec, false)
})

test('未知面板:不做任何写入', () => {
  const form = {}
  // 2026-10-28:MANU_ORDER 已下架,改用确定不在默认表里的面板码
  applyDocDefaults('LEGACY_UNKNOWN', form, USER, { isNew: true, today: T })
  assert.deepEqual(form, {})
})

/**
 * 产品信息表两级审批人固定填写(2026-09-18 第二轮首次引入)。
 * 口径:走"默认值"(仅空时填、可人工改),不是"锁定只读" —— 与 文件管理人=陈秀丽 同款。
 * 若将来要收紧成不可改,改 yj_field.editable=0 即可(那时这条测试要改成断言 lockedPersonLabel)。
 *
 * ⚠ 2026-10-13 修正:断言值从物理列名 '审核人一级'/'审核人二级' 改为**字段标签**
 *   「审核人（一级审批人）」/「审核人（二级审批人）」。
 *   原断言跟着错误的生产代码一起写错了 —— 两边都用列名,测试全绿而功能全坏:
 *   纸面格子按 label 取值 ⇒ 显示为空;保存时后端 labelsToCols 按 label 取 ⇒ 静默丢弃、落库恒 NULL
 *   (实测 测试账套 PI-2026-10-0013 两列皆 NULL)。
 *   **这条测试此前测的是错的行为,不是漏测 —— 断言照抄了生产代码的键名。**
 *
 * ⚠ 2026-10-29 曾把一级改成「冯总」;⚠ 2026-11-11 用户口径**再次变更**:
 *   「产品信息表的一级审核人名字改为：陈秀丽，这个是固定的
 *    二级审核人是分配的产品责任人（规格书的责任人）是谁就回填显示谁的名字
 *    这三个都是只读的，但是都要有对应的数据回填进去」
 *   追问后确认:① 一级只读恒显示陈秀丽、**一级审批权限不变**;② 二级**一级选人之后才回填**、
 *   选之前为空;③ 产品负责人同②。⇒ 一级默认=陈秀丽;二级**不给默认值**(留空,等一级选人时由
 *   ButtonService.writeBackL2Approver 回填到 rd_prod_info_head.审核人二级)。
 *   三格同时改为只读(recordSheetConfigs ro:true + yj_field.editable=0,见
 *   tools/migrate-prodinfo-approver-cells-20261111.sql)。
 */
test('产品信息表:两级审核人都不给默认值(审批后才填进去)', () => {
  // 2026-11-19 用户口径：「审批人没有默认显示名字，在审批之后才填进去」
  //   ⇒ 一级不再默认「陈秀丽」，两格新建时都是空；值由审批动作写入。
  const form = {}
  applyDocDefaults('RD_PROD_INFO', form, USER, { isNew: true, today: T })
  assert.equal(form['审核人（一级审批人）'] ?? '', '', '一级不再给默认值')
  // 二级不得有默认值:有默认值就会在"一级还没选人"时显示一个假签核人
  assert.equal(form['审核人（二级审批人）'] ?? '', '', '二级审核人选择前必须为空，不能给默认值')
  // 防回归:绝不能再退回物理列名做键(那两个名字在 yj_field.label 里不存在 ⇒ 两头都丢)
  assert.equal(form['审核人一级'], undefined, '键不能是物理列名「审核人一级」')
  assert.equal(form['审核人二级'], undefined, '键不能是物理列名「审核人二级」')
  // 不是锁定字段(不在 LOCKED_PERSON 里):用户可改 ⇒ 已填值时不再覆盖
  const filled = { '审核人（一级审批人）': '张三' }
  applyDocDefaults('RD_PROD_INFO', filled, USER, { isNew: true, today: T })
  assert.equal(filled['审核人（一级审批人）'], '张三', '已有值不应被默认值覆盖')
  assert.equal(filled['审核人（二级审批人）'] ?? '', '', '二级仍不给默认值')
})

test('todayStr:按本地时区给 YYYY-MM-DD(不能因 UTC 偏移差一天)', () => {
  assert.match(todayStr(new Date(2026, 8, 11, 0, 30, 0)), /^2026-09-11$/)
  assert.match(todayStr(new Date(2026, 8, 11, 23, 30, 0)), /^2026-09-11$/)
})

/* ────────── 批次号(2026-10-04 口径变更:由服务端在生单时取号,前端不再预设) ──────────
 * 用户口径:「在采购入库生单的时候就要有批次号,不需要之前的回填机制;
 *   生单时预填一个由供应商编码(YJ- 后面的数据)+ 当天日期构成的批次号,
 *   如 YJ-TX + 2026.9.10 = TX-20260910」。
 *
 * 因此:
 *  · 采购入库单的**前端预设已删除** —— 号由服务端在生单那一刻按同一公式写进单头与全部明细行
 *    (后端 BatchService.buildBatchNo / PushGenerateHandler.generateBatch;有后端单测);
 *  · 「单据日期 → 批次号」联动(syncBatchNoWithDocDate)随之删除 —— 该导出不再存在;
 *  · docNoFromDate 保留,但只服务**打印层对口径上线前老单的批次兜底展示**(纯出参,不写库)。
 */

test('采购入库单不再由前端预设批次号(号归服务端在生单时取)', () => {
  const form = { 单据日期: '2026-09-25' }
  applyDocDefaults('PURCHASE_IN', form, USER, { isNew: true, today: T })
  assert.equal('批次号' in form, false, '前端不应再写批次号:那是生单那一跳的职责,预设会与继承来的号打架')
})

test('「单据日期 → 批次号」联动已下线:模块不再导出 syncBatchNoWithDocDate', async () => {
  const mod = await import('./docDefaults.js')
  assert.equal(mod.syncBatchNoWithDocDate, undefined, '该联动随 2026-10-04 口径一并删除')
})

test('docNoFromDate:各种日期写法都归一为 8 位,不足 8 位给空串(打印层老单兜底仍在用)', () => {
  assert.equal(docNoFromDate('2026-09-21'), '20260921')
  assert.equal(docNoFromDate('2026/09/21'), '20260921')
  assert.equal(docNoFromDate('20260921'), '20260921')
  assert.equal(docNoFromDate('2026092101'), '20260921')  // 旧 10 位号截前 8 位合规
  assert.equal(docNoFromDate(''), '')
  assert.equal(docNoFromDate(null), '')
  assert.equal(docNoFromDate('2026-09'), '')
})

/**
 * 2026-09-22:立项申请表 / 项目实施计划补「密级」默认值。
 * 依据:两份设计纸的右上信息表印的就是「密级 = 保密」
 *   (立项申请表.xlsx G3 / 项目实施计划.xlsx G4);
 * 同族面板(RD_FILTER_EFF / RD_PROD_DOCLIST)早就带该默认值,
 * 唯独这两张漏了 ⇒ 新建单据时密级是空的,与纸面对不上。
 * 口径与 文件管理人=陈秀丽 一致:走"默认值"(仅空时填、可人工改),不是锁定只读。
 */
test('新增立项申请/实施计划:密级默认带出「保密」(设计纸面印的固定值)', () => {
  for (const code of ['RD_APPROVAL', 'RD_PLAN']) {
    const form = {}
    applyDocDefaults(code, form, USER, { isNew: true, today: T })
    assert.equal(form['密级'], '保密', `${code} 的密级应默认保密(设计 G3/G4)`)
  }
})

test('密级默认不得覆盖用户已选值(仅空时填)', () => {
  const form = { 密级: '内部' }
  applyDocDefaults('RD_APPROVAL', form, USER, { isNew: true, today: T })
  assert.equal(form['密级'], '内部', '已有值不应被默认值覆盖')
})

/**
 * 2026-09-22:项目进度查询(控制列表)纸面右上印的是「密级=绝密 / 适用范围=工程技术中心」
 * (设计 P2/Q2、P3/Q3)。适用范围早就带了默认值,密级漏了 ⇒ 补上。
 */
test('项目进度查询:密级默认「绝密」+ 适用范围默认「工程技术中心」', () => {
  const form = {}
  applyDocDefaults('RD_PROGRESS', form, USER, { isNew: true, today: T })
  assert.equal(form['密级'], '绝密', '设计 P2/Q2 印的是绝密')
  assert.equal(form['文件使用范围'], '工程技术中心', '设计 P3/Q3 印的是工程技术中心')
})

/**
 * 2026-10-15:成型工艺清单 / 成型配方 / 组装工艺清单补「表单管理人 + 版本号」默认值。
 *
 * 用户报障原文:「审批通过后无法做到自动录入管理人及文件版本号,需要提前手动输入」。
 * 同族面板(RD_INSP_PLAN)早有这两项,这三张漏了 ⇒ 新建单据时两格都是空的。
 * 口径与 RD_INSP_PLAN 逐字一致:表单管理人=冯敏、版本号 = 'V' + 当天(设计原文「V + 按照日期来」),
 * 走"默认值"(仅空时填、可人工改),**不是**锁定只读。
 *
 * ⚠ 键必须是**字段 label**:两张账套 yj_field 实测这三张表的 label 都是「表单管理人」/「版本号」;
 *   同族的规格书那条 label 是**「版本」** —— 写成「版本号」会被 labelsToCols 静默丢弃。
 *
 * 🔴 2026-10-27 用户口径变更(1027系统使用-产品工艺文件问题点待改善 #7):
 *   「表单管理人:默认为刘磊,密级默认保密;使用范围默认银嘉内部」
 *   ⇒ 表单管理人 冯敏 → **刘磊**;使用范围 全公司 → **银嘉内部**;密级 保密(不变)。
 *   本测试随口径更新,并**额外钉住** 密级/使用范围 两条(此前只断言了管理人+版本号,
 *   所以 2026-10-15 加的 密级/使用范围 一直没被测到 —— 口径再变就没人守)。
 */
test('成型工艺清单/成型配方:表单管理人=刘磊、密级=保密、使用范围=银嘉内部、版本号=V+当天', () => {
  for (const code of ['RD_MOLD_PROC', 'RD_MOLD_FORMULA']) {
    const form = {}
    applyDocDefaults(code, form, USER, { isNew: true, today: T })
    assert.equal(form['表单管理人'], '刘磊', `${code} 的表单管理人应默认刘磊`)
    assert.equal(form['密级'], '保密', `${code} 的密级应默认保密`)
    assert.equal(form['使用范围'], '银嘉内部', `${code} 的使用范围应默认银嘉内部`)
    assert.equal(form['版本号'], 'V2026-09-11', `${code} 的版本号应展开成 V+当天(@today 占位)`)
  }
})

/**
 * 2026-10-28 用户口径变更:「组装工艺的表单管理人修改为编辑人的账号姓名」。
 * ⇒ RD_ASM_PROC 的表单管理人不再写死刘磊,而是当前登录人姓名;其余三门(密级/使用范围/版本号)不动。
 * 这条测试必须能在「有人把 ASM 改回固定人名」时变红。
 */
test('组装工艺清单:表单管理人固定「柴善银」（2026-11-17 用户改口径）', () => {
  // 2026-10-28 曾是「=当前登录人姓名」；2026-11-17（1117问题 #6）用户点名：
  //   「表单管理人：柴善银 / 增加一个审核人：产品负责人审核后自动填充」
  //   ⇒ 覆盖旧口径，改回**固定人名**。本条测试会在"有人又改回动态"时变红。
  const form = {}
  applyDocDefaults('RD_ASM_PROC', form, USER, { isNew: true, today: T })
  assert.equal(form['表单管理人'], '柴善银', '表单管理人应固定为柴善银')
  assert.equal(form['密级'], '保密', '密级仍默认保密')
  assert.equal(form['使用范围'], '银嘉内部', '使用范围仍默认银嘉内部')
  assert.equal(form['版本号'], 'V2026-09-11', '版本号仍按当天展开')
})

/**
 * 2026-10-28 用户口径:「产品信息表的编辑自动填入当前的对应账号姓名」。
 * 编辑人走 LOCKED_PERSON(新增即带当前用户),且 yj_field 在迁移里改成 editable=0;
 * 落库另有后端 ButtonService 每次保存回写真名(前端值只保证纸面显示)。
 */
test('产品信息表:新增时编辑人=当前登录人姓名;既有单据不被改写', () => {
  const form = {}
  applyDocDefaults('RD_PROD_INFO', form, USER, { isNew: true, today: T })
  assert.equal(form['编辑人'], USER.realName, '新增时应带当前登录人姓名')
  assert.equal(lockedPersonLabel('RD_PROD_INFO'), '编辑人', '编辑人应登记为锁定字段')

  const existing = { 编辑人: '冯敏' }
  applyDocDefaults('RD_PROD_INFO', existing, USER, { isNew: false, today: T })
  assert.equal(existing['编辑人'], '冯敏', '打开既有单据不得改写编辑人(冒名)')
})

test('三张表的默认值不得覆盖用户已填内容(仅空时填)', () => {
  // ⚠ 已填值必须与默认值**不同**(2026-10-27:原用「刘磊」,而它现在是默认值 ——
  //   继续用会让这条断言"永远成立"却守不住"不覆盖已有值"这件事)
  const form = { 表单管理人: '张伟', 密级: '公开', 使用范围: '公司内', 版本号: 'V9.9' }
  applyDocDefaults('RD_MOLD_PROC', form, USER, { isNew: true, today: T })
  assert.equal(form['表单管理人'], '张伟', '已有值不应被默认值覆盖')
  assert.equal(form['密级'], '公开', '已有值不应被默认值覆盖')
  assert.equal(form['使用范围'], '公司内', '已有值不应被默认值覆盖')
  assert.equal(form['版本号'], 'V9.9', '已有值不应被默认值覆盖')
})

test('版本号占位符只认「版本号」这个 label —— 规格书那条叫「版本」,不该被本批默认值碰到', () => {
  const spec = {}
  applyDocDefaults('RD_SPEC_DOC', spec, USER, { isNew: true, today: T })
  assert.deepEqual(spec, {}, '本批默认值不得落到规格书(那边 label 是「版本」不是「版本号」)')
})

// ── 声明式默认值(yj_panel.config.headDefaults,2026-10-29) ──
test('headDefaults:只填空格，已有值不覆盖（默认值不是锁死的）', () => {
  const form = { 密级: '公开' }
  applyDocDefaults('RD_DOM_TEST', form, USER, {
    isNew: true,
    today: T,
    headDefaults: { 密级: '保密', 文件使用范围: '银嘉内部' },
  })
  assert.equal(form['密级'], '公开', '用户已选的密级不能被抢回默认值')
  assert.equal(form['文件使用范围'], '银嘉内部', '空格要填默认值')
})

test('headDefaults:都能填时两个都写进去（新增单的初始状态）', () => {
  const form = {}
  applyDocDefaults('RD_DOM_TEST', form, USER, {
    isNew: true,
    today: T,
    headDefaults: { 密级: '保密', 文件使用范围: '银嘉内部' },
  })
  assert.equal(form['密级'], '保密')
  assert.equal(form['文件使用范围'], '银嘉内部')
})

test('headDefaults:不传/为空串时行为与改造前一致（不给别的面板添乱）', () => {
  const a = {}
  applyDocDefaults('RD_DOM_TEST', a, USER, { isNew: true, today: T })
  assert.deepEqual(a, {}, '没声明默认值 ⇒ 不写任何东西')

  const b = { 密级: '公开' }
  applyDocDefaults('RD_DOM_TEST', b, USER, { isNew: true, today: T, headDefaults: { 密级: '', 文件使用范围: null } })
  assert.equal(b['密级'], '公开', '空串/null 默认值不得覆盖或写入')
  assert.ok(!('文件使用范围' in b), 'null 默认值不应写入空键')
})

test('出货检验计划的表单管理人默认崔晓云（2026-11-18 用户口径）', () => {
  // 用户：「出货控制计划的表单管理员默认写崔晓云」——覆盖原默认「冯敏」，
  // 与《流程》表行24「崔晓云制作 出货控制计划」一致。
  const form = {}
  applyDocDefaults('RD_INSP_PLAN', form, USER, { isNew: true, today: T })
  assert.equal(form['表单管理人'], '崔晓云', '默认应为崔晓云')
  assert.notEqual(form['表单管理人'], '冯敏', '不得再回落成旧默认冯敏')
  assert.equal(form['审核人'], '冯敏')
  // 其余默认值不受影响
  assert.equal(form['标题'], '出货检验项目控制计划')
  assert.equal(form['密级'], '保密')
})

/**
 * 2026-12-04 用户口径:「这个日期设成默认为填单当天」(不合格品处理单(来料) 纸面最下一行
 *   「申请人：　年　月　日」那一格 = 字段 label「特采理由日期」)。
 *
 * 守三件事:
 *  ① 新增空白单 ⇒ 日期 = 当天(格式 'YYYY-MM-DD',纸面三段输入才拆得开);
 *  ② 已有日期(老草稿 / 用户手改)⇒ 不覆盖 —— 否则打开历史单会把签名日期改成今天;
 *  ③ 键必须是「特采理由日期」:纸面 dateKey 读的就是这个 label,
 *     写成物理列名以外的东西(如「申请日期」)纸面还是空。
 */
test('不合格品处理单(来料):申请人签名日期默认填单当天(仅空值时带出、可改)', () => {
  const blank = {}
  applyDocDefaults('QC_TC_IN', blank, USER, { isNew: true, today: T })
  assert.equal(blank['特采理由日期'], T, '空白单应带出当天 YYYY-MM-DD')

  const filled = { 特采理由日期: '2026-11-20' }
  applyDocDefaults('QC_TC_IN', filled, USER, { isNew: false, today: T })
  assert.equal(filled['特采理由日期'], '2026-11-20', '已填日期不得被改成今天')

  // 纸面读的键与这里写的键必须是同一个 label(见 docSheetConfigs.QC_TC_IN 的 dateKey)
  assert.ok('特采理由日期' in blank, '键必须是字段 label「特采理由日期」')
})
