/**
 * rdChangeConfig.test.js —— 产品变更申请单版式 + 文书归档面板「反审核」入口的钉子
 *
 * 【用户口径 2026-10-16】
 *   「第三张是产品变更申请表,把表头改为可自由编辑的模式而不是固定的,在没有填写数据的时候
 *    可以不要压这么扁,可以适当拉长看起来协调一点,现在有一点宽和有一点短了,修改一下」
 *   「加上可反审核的机制,方便申请修改」
 *
 * 实测(1600×1200,新增一张空白 CHG 单):表头每行只有 **31~33px**,而这张纸横跨 1963px
 * (设计 B..G 列宽之和)⇒ 空白单据"又宽又扁"。故逐行给最小行高 h、大填写区给 rows:2。
 *
 * 单测跑不了 CSS 与模板分支,按仓库既有做法读源码钉住(同 docSheetConfigs.test.js)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'
import { pageOfKeyIn } from './recordSheetFocus.js'

const panelx = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
const devTask = readFileSync(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/DevTaskService.java', import.meta.url), 'utf8')

// ── 一、变更申请单:每行都要有明确的最小行高,大填写区至少两行;纸要"窄而长" ──
test('RD_CHANGE 每个表格行都给最小行高 h(>=55),大填写区 rows>=2', () => {
  const cfg = recordSheetConfigs.RD_CHANGE
  assert.ok(cfg, 'RD_CHANGE 配置必须存在')
  const rowsOf = (secs) => (secs || []).flatMap((s) => (s.rows || []).map((r) => ({ bar: s.bar, r })))
  const all = [...rowsOf(cfg.sections), ...rowsOf(cfg.tailSections)]
  assert.ok(all.length >= 12, `行数异常:${all.length}`)
  const noH = all.filter((x) => !(Number(x.r.h) >= 55)).map((x) => x.bar)
  assert.deepEqual(noH, [], '这些行没给足行高(空白时会被压扁):' + noH.join(' / '))
  const areas = all.filter((x) => (x.r.grid || []).some((c) => c.area))
  assert.ok(areas.length > 0, '应当存在大填写区行')
  for (const { bar, r } of areas) {
    for (const c of r.grid.filter((x) => x.area)) {
      assert.ok(Number(c.rows) >= 2, `${bar} 的「${c.key || c.label}」大填写区要至少两行(rows>=2),否则空白时只有一行高`)
    }
  }
})

test('RD_CHANGE 纸宽:按用户口径收窄(设计 1963 → 1242),表格列宽与之对齐,行高拉长', () => {
  const cfg = recordSheetConfigs.RD_CHANGE
  const sum = (a) => a.reduce((x, y) => x + y, 0)
  const gridW = sum(cfg.grid)
  // 2026-10-16 用户口径「看起来怎么那么宽整张表,窄一点,最好是宽比长是 1:1.6」
  assert.ok(gridW <= 1300, `网格总宽应显著小于设计原宽 1963(现 ${gridW})`)
  const dt = cfg.dataTables[0]
  const dtW = sum(dt.cols.filter((c) => !c.hiddenCol).map((c) => c.w || 0))
  assert.equal(dtW, gridW, `部门评审意见表宽(${dtW})必须等于网格宽(${gridW}),否则上下竖线错位`)
  assert.ok(Number(dt.rowH) >= 55, '数据表行高也要拉长')
})

test('RD_CHANGE 系统自管字段在纸面上只读展示(2026-10-16「这个字段怎么能修改了」)', () => {
  const cfg = recordSheetConfigs.RD_CHANGE
  const cells = [...cfg.sections, ...cfg.tailSections].flatMap((s) => (s.rows || []).flatMap((r) => r.grid || []))
  for (const key of ['单据编号']) {
    const c = cells.find((x) => x.key === key)
    assert.ok(c, `配置里应有 ${key} 格`)
    assert.equal(c.ro, true, `${key} 是系统自管的(yj_field editable=0),纸面上必须 ro:true 只读展示`)
  }
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /v-else-if="editable && c\.key && !c\.ro"/, '网格格渲染要认 c.ro(否则配置里写了也不生效)')
})

test('RD_CHANGE 的数据表行也要有最小行高 rowH(空表时别压扁)', () => {
  const dt = (recordSheetConfigs.RD_CHANGE.dataTables || [])[0]
  assert.ok(dt && Number(dt.rowH) >= 40, '部门评审意见表要给 rowH(≥40)')
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /:style="dt\.rowH \? \{ height: dt\.rowH \+ 'px' \} : null"/, '数据表行渲染要读 dt.rowH')
})

// ── 表尾段(四、库存产品处理方式 / 批准)──
// 2026-12-02 用户口径:「相关变更这一段去掉，换成库存产品处理方式」——
//   旧「四、相关变更」(单行长文本)整段下线，改 3 行 ×(勾选框+物料类型 / 数量 / 处理方式)。
/**
 * 2026-10-16 用户口径:「这个产品变更申请表的这个位置的格子要大一点,现在有点窄了,
 *   每个格子竖向加长到原来的 1.5 倍」。
 *
 * 实测根因(探针量活体 DOM):尾段走的是**简化渲染**(只认 {label,key} 单键行)——
 *   RD_CHANGE 的 {h, grid:[…]} 行被渲成「一个空标签格 + 一个大格」,行高掉到**自然行高 31px**,
 *   配置里的 h(74/92)从来没生效过。所以两件事必须同批:①渲染侧认 row.grid/row.h ②配置侧 h ×1.5。
 */
test('表尾段渲染必须认 row.grid 与 row.h(否则调 h 也不生效,行高永远 31px)', () => {
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /<tr v-for="\(row, ri\) in sec\.rows" :key="'tr' \+ ri" :style="row\.h \? \{ height: row\.h \+ 'px' \} : null">/,
    '尾段行要读 row.h 设最小行高')
  assert.match(rec, /<template v-if="row\.grid">[\s\S]{0,400}?v-for="\(c, ci\) in row\.grid"/,
    '尾段要按 row.grid 逐格渲染(不能只认单键行)')
  assert.match(rec, /v-else-if="editable && c\.key && !c\.ro"[\s\S]{0,300}?c\.area[\s\S]{0,200}?minRows: c\.rows/,
    '尾段网格格要支持 area(c.rows 控制最小行数)')
  // 旧式单键行(成型配方「配料要求」等)必须保留,别把别的面板带崩
  assert.match(rec, /<td class="rs-td rs-label" :class="\{ 'rs-focus': isFocus\(row\.key\) \}">\{\{ tt\(row\.label\) \}\}<\/td>/,
    '旧式 {label,key} 尾行仍要渲染')
})

test('RD_CHANGE 尾段换成「四、库存产品处理方式」:3 行 ×(勾选框/数量/处理方式),旧「相关变更」下线', () => {
  const tail = recordSheetConfigs.RD_CHANGE.tailSections || []
  const byBar = Object.fromEntries(tail.map((s) => [s.bar, s]))
  // ① 旧段必须整段下线（用户口径 2026-12-02 第 6 条；物理列与历史值仍保留在库里）
  assert.equal(byBar['四、相关变更'], undefined, '「四、相关变更」按用户口径已下线')
  // ② 新段在，且正好三行：原料 / 半成品 / 成品
  const sec = byBar['四、库存产品处理方式']
  assert.ok(sec, '尾段应有「四、库存产品处理方式」')
  assert.deepEqual((sec.rows || []).map((r) => r.stock?.label), ['原料', '半成品', '成品'],
    '三行依次是 原料 / 半成品 / 成品（设计图顺序）')
  // 每行：勾选框键 / 数量键 / 处理方式键 三者齐全且互不相同
  const keys = new Set()
  for (const r of sec.rows) {
    for (const k of [r.stock.checkKey, r.stock.qtyKey, r.stock.wayKey]) {
      assert.ok(k, `第「${r.stock.label}」行缺 checkKey/qtyKey/wayKey`)
      assert.ok(!keys.has(k), `数据键重复:${k}`)
      keys.add(k)
    }
    assert.equal(r.stock.qtyKey, `${r.stock.label}数量`, '数量键沿用已有字段「<类型>数量」')
    assert.equal(r.stock.wayKey, `${r.stock.label}处理方式`, '处理方式键沿用已有字段「<类型>处理方式」')
    assert.ok(Number(r.h) >= 55, '行高沿用尾段口径（h>=55，空白时不至于被压扁）')
  }
  // ③ 列标题行与列宽：3 列(382/430/430)之和必须等于纸宽，否则上下竖线错位
  assert.deepEqual(sec.stockHead, ['数量', '处理方式'], '段内列标题 = 数量 / 处理方式（首格留白）')
  const sum = (a) => a.reduce((x, y) => x + y, 0)
  assert.equal(sum(sec.cols), sum(recordSheetConfigs.RD_CHANGE.grid),
    `本段列宽之和(${sum(sec.cols)})必须等于纸宽(${sum(recordSheetConfigs.RD_CHANGE.grid)})`)
  // ④ 「批准」段仍在，行高不变
  const ok = byBar['批准']
  assert.ok(ok, '「批准」段必须保留')
  for (const r of ok.rows) assert.equal(r.h, 92, '批准段每行 h 应为 92(74 与 111 的中点)')
  // ⑤ 2026-11-11 删掉的「五、其它」不得回流
  assert.equal(byBar['五、其它'], undefined, '「五、其它」仍按 2026-11-11 口径删除')
})

test('库存产品处理方式:数据键与迁移脚本登记的字段**逐个对齐**(配置写了库里没有=静默丢值)', () => {
  const sql = readFileSync(new URL('../../../../tools/migrate-rd-change-stock-disposal-20261202.sql', import.meta.url), 'utf8')
  const sec = (recordSheetConfigs.RD_CHANGE.tailSections || []).find((s) => s.bar === '四、库存产品处理方式')
  assert.ok(sec, '尾段缺失')
  for (const r of sec.rows) {
    // 勾选框是 3 个**新增** bit 列：必须由迁移脚本建列 + 登记（label 与 col_name 同名）
    assert.ok(sql.includes(`COL_LENGTH('dbo.rd_change_head', N'${r.stock.checkKey}')`),
      `勾选框列 ${r.stock.checkKey} 没有在建列脚本里(纸面勾了也落不了库)`)
    assert.ok(sql.includes(`(N'${r.stock.checkKey}',`), `字段 ${r.stock.checkKey} 没有在 yj_field 登记清单里`)
    // 数量/处理方式是**已有**字段：迁移脚本只做"在册自检"，不该重复建
    for (const k of [r.stock.qtyKey, r.stock.wayKey]) {
      assert.ok(sql.includes(k), `自检里应点名既有字段 ${k}(防它被谁删掉还看不出来)`)
    }
  }
  // 3 个勾选框字段必须按 hidden + 不进列表登记(纸面自定义渲染;进通用表单会出现第二个输入口)
  assert.match(sql, /data_type, place, seq, editable, required, hidden, visible\)[\s\S]{0,200}?N'是否', N'header', f\.seq, 1, 0, 1, 0/,
    '新增勾选框字段应登记为「是否/header/可编/非必填/hidden=1/visible=0」')
  // 旧「相关变更」必须显式下线(hidden+visible 同开同关)
  assert.match(sql, /SET hidden = 1, visible = 0[\s\S]{0,200}?label = N'相关变更'/,
    '迁移脚本必须把「相关变更」置 hidden=1/visible=0（否则表单/列表里又冒出来）')
})

test('库存产品处理方式:渲染侧认 row.stock / sec.stockHead,勾选写 1|0(隐藏字段"空值不清库")', () => {
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  // ① 行渲染分支
  assert.match(rec, /<template v-if="row\.stock">/, '尾段要渲染 row.stock 三格')
  assert.match(rec, /@change="\(v\) => setStockOn\(row\.stock\.checkKey, v\)"/, '勾选框要落 head[checkKey]')
  assert.match(rec, /v-model="head\[row\.stock\.qtyKey\]"/, '数量格绑 qtyKey')
  assert.match(rec, /v-model="head\[row\.stock\.wayKey\]"/, '处理方式格绑 wayKey(下拉)')
  assert.match(rec, /v-for="o in selectOptions\(row\.stock\.wayKey\)"/, '处理方式选项仍走 yj_field.dict_sql')
  // ② 列标题行
  assert.match(rec, /<tr v-if="sec\.stockHead" class="rs-stock-head">/, '段内列标题行要按 sec.stockHead 渲染')
  // ③ 勾选值必须显式写 1/0：这 3 个字段是 hidden，后端 labelsToCols 对隐藏字段"空值不清库"
  //    ⇒ 取消勾选若提交空串，库里的 1 永远清不掉
  assert.match(rec, /props\.head\[key\] = val \? 1 : 0/, '取消勾选必须显式提交 0，不能提交空串')
  // ④ 表尾列宽必须读 secCols(sec)：本段自带 3 列网格，按面板 6 列切会与设计图对不上
  assert.match(rec, /<colgroup><col v-for="\(w, i\) in secCols\(sec\)"/, '表尾 colgroup 要读 secCols(sec)')
  assert.match(rec, /<td :colspan="secCols\(sec\)\.length" class="rs-sectionbar">/, '分段标题的 colspan 也要跟着本段列数')
})

test('会签人 → 部门评审行:配置声明 + 组件接线 + 只读/未就绪时不动行', () => {
  const cfg = recordSheetConfigs.RD_CHANGE
  assert.equal(cfg.deptRowsFromSigner?.signerKey, '会签人', '会签人字段是重建的触发键')
  assert.equal(cfg.deptRowsFromSigner?.sectionVal, '部门评审意见', '只重建「三、部门评审意见」表区的行')
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  // 选了人 ⇒ 重建
  assert.match(rec, /if \(changeDeptCfg\.value\?\.signerKey === key\) rebuildSignerDeptRows\(props\.head\[key\]\)/,
    'setPickList 后要按所选账号重建部门行')
  // 映射来自后端接口（前端不自己造 yj_user.dept_id → 部门 的映射）
  assert.match(rec, /request\.get\('\/px\/rdChange\/userDepts'\)/, '要调只读接口 /px/rdChange/userDepts')
  assert.match(rec, /import \{ deptRowsBySigners, parkRemovedRows, rebuildDeptRows \} from '\.\/changeDeptRows\.js'/,
    '纯计算必须复用 changeDeptRows.js（有单测）')
  // 三条"宁可不做"的边界：只读 / 映射未就绪 / 会签人清空
  assert.match(rec, /if \(!c \|\| !props\.head \|\| !props\.editable\) return/, '只读态不得重建（会改写库里的行集）')
  assert.match(rec, /if \(!signUserDepts\.value\) return/, '映射未就绪不得重建（会清掉用户刚填的意见）')
  assert.match(rec, /const list = splitSigners\(signers\)\s+if \(!list\.length\) return/, '会签人清空时保持现状')
})


test('「批准」段下方三格：审批通过时回填、纸面只读（2026-11-11 口径变更）', () => {
  const sec = (recordSheetConfigs.RD_CHANGE.tailSections || []).find((s) => s.bar === '批准')
  assert.ok(sec, '批准段在')
  const labelRow = sec.rows[0].grid
  assert.deepEqual(labelRow.map((c) => c.label), ['批准', '签字', '日期'], '第一行是三个静态标签')
  const signRow = sec.rows[1].grid
  assert.equal(signRow.length, 3, '第二行三格')
  // ⚠ 2026-11-11 口径变更：原来是「不留 key 的手签空白区」；用户要求
  //   「审批的时候弹出弹窗，审批人可以进行批准，还有签字，把信息回填进这里面，还有日期…打印出来也是有数据的」
  //   ⇒ 三格改为绑字段（批准人/批准签字/批准日期，落在 备用2/3/4，yj_field.editable=0），
  //   纸面仍标 ro:true ⇒ 任何状态下都只渲染纯文本，人手改不进来；真源只有「审批通过」动作。
  //   旧断言（key 必须 undefined）已按新口径替换，改为钉住"有 key 且只读"。
  assert.deepEqual(signRow.map((c) => c.key), ['批准人', '批准签字', '批准日期'], '三格绑审批回填字段')
  for (const c of signRow) {
    assert.equal(c.ro, true, '三格必须 ro:true（只读，值只有审批动作写得进去）')
  }
  // 渲染侧:不带 key 的格必须落到只读文本(AnnotatedText),不能落进可编辑分支
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  // 窗口 600 → 1200(2026-10-19):`editable && c.key` 与末尾只读渲染之间**多插了一支**
  //   「变更文件只读态 → 跳转入口」的分支(见 openLinkedFile),原 600 字符窗口装不下。
  //   断言意图不变:这条可编辑分支之后**必须**落到 AnnotatedText 只读渲染,不能没有出口。
  //   2026-11-20:只读文案改为 `tt(c.fixed)` —— 烧结工艺清单的「实际灌料重量计算公式」用
  //   fixed 承载固定公式,词条在 10 个语言文件里都有,不翻译会把中文带到英文/日文界面。
  //   改的只是**文案取值表达式**,"必须落到只读文本"的意图不变。
  assert.match(rec, /<template v-else-if="editable && c\.key && !c\.ro">[\s\S]{0,1200}?<AnnotatedText v-else class="rs-txt" :text="head\[c\.key\] \|\| tt\(c\.fixed\) \|\| ''"/,
    '网格格:无 key/ro 时必须是只读文本,不能给输入控件')
})

test('网格行渲染必须读 row.h / c.rows(否则配置里的行高不生效)', () => {
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /<tr v-else-if="row\.grid" :style="row\.h \? \{ height: row\.h \+ 'px' \} : null">/,
    '网格行要按 row.h 设最小行高')
  assert.match(rec, /:autosize="\{ minRows: c\.rows \|\| 1, maxRows: 6 \}"/,
    '网格大填写区的最小行数要能由配置 c.rows 给')
})

// ── 二、反审核(弃审):文书归档面板必须能放出该按钮,且已归档不算"不可点" ──
test('文书归档面板放出「弃审」入口,置灰口径与后端一致(已审核/已归档/已生效)', () => {
  // 2026-10-16 放宽:四文件面板另放给「本文件责任人」(devFileCanEditHere,与保存门禁同源)——
  // 用户报障「产品信息表分发下去的 4 类单据没有反审核,写错了改不了」。
  assert.match(panelx, /const canUnauditHere = computed\(\(\) => isDocArchivePanel\.value[\s\S]{0,300}?canApproveHere\(\) \|\| devFileCanEditHere\.value\)/,
    'canUnauditHere 必须存在:文书归档面板 + 已审核/已归档 + (有审批权 ∪ 本文件责任人)')
  assert.match(panelx, /v-if="!productDraftReadOnly && \(canUnauditHere \|\| \(hasApprovalBtns && canApproveHere\(\)\)\)"[\s\S]{0,400}?onSideAction\('弃审'\)/,
    '侧栏必须真的放出「弃审」按钮(此前只有标准流面板有,归档一族只能走申请修改闭环);' +
    '2026-10-16 侧栏整理后它沉到「⑤ 危险操作」段,动作入口由 pickModAction 改为 onSideAction(下拉已撤)')
  assert.match(panelx, /弃审: !current\.value \|\| !\['已审核', '已归档', '已生效'\]\.includes\(st\)/,
    '弃审置灰口径要覆盖已归档 —— 否则归档单上按钮永远点不动')
})

// ── 三、规格书「检验项目及标准」分组表:组首两格不能在后继行重复输出 ──
test('分组设计表:非组首行不得再输出序号/组名 <td>(否则整行右移两列 → 空白格)', () => {
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  // 组首两格必须包在 v-if="r.groupFirst" 里(它们带 rowspan 占住整组)
  assert.match(rec, /<template v-if="r\.groupFirst">\s*\n\s*<td class="rs-td" :style="designTdStyle\(dt, 'seq'\)" :rowspan="r\.group\.count">/,
    '序号格必须只在组首行渲染(带 rowspan)')
  assert.ok(!/:rowspan="r\.groupFirst \? r\.group\.count : undefined"/.test(rec),
    '旧写法在后继行输出空 <td> —— 浏览器把它们排到子项目/检验要求两列,内容整行右移两列' +
    '(2026-10-16 用户截图:「检验项目下面和检验要求下面有空白格」)')
})

// ── 五、产品信息表:左上角大标题改成「产品名称」填写框 + 缺填要高亮 ──
/**
 * 2026-10-16(用户口径):「产品变更信息表的 KPC管控点申请单 这个栏改为可自主编辑的普通文本框,
 *   背景提示词默认为现在的这个,未进行更改则默认背景提示词」。
 * 与产品信息表同一条机制(cfg.titleKey),可靠性由三处共同保证:
 *   ① 字段真的存在(rd_change_head.[标题] + yj_field 登记,见 migrate-change-title-20261016.sql);
 *   ② 配置把大标题绑到它,提示词 = 现在的静态标题;
 *   ③ 值为空时只读态/打印回落 staticTitle —— 不改的老单据观感不变(组件那支已由 RD_PROD_INFO 的用例钉着)。
 */
test('RD_CHANGE:大标题**固定**为「产品变更申请表」(2026-11-11 推翻 2026-10-16 的可编辑口径)', () => {
  // 2026-10-16 曾要求「这个栏改为可自主编辑的普通文本框」;2026-11-11 用户口径明确改回:
  //   「这个产品变更申请表的表的表头标题固定为产品变更申请表」⇒ 去掉 titleKey/titleKeyPh,
  //   纸上永远印 staticTitle,不再渲染输入框。旧单据里已存的「标题」值不再上纸(库列保留不删)。
  const cfg = recordSheetConfigs.RD_CHANGE
  assert.ok(cfg, 'RD_CHANGE 配置缺失')
  assert.equal(cfg.staticTitle, '产品变更申请表', '大标题固定为「产品变更申请表」')
  assert.equal(cfg.titleKey, undefined, '不能再绑 titleKey(否则又变成可编辑输入框)')
  assert.equal(cfg.titleKeyPh, undefined, 'titleKey 已去掉，提示词一并清理')
})

/**
 * 2026-11-23 用户口径：「这个产品名称已经固定了，但是必填没有取消」。
 *
 * 演变：2026-10-16 把左上角大标题改成「产品名称」输入框（titleKey）并把该字段置必填；
 * 2026-11-19 用户改口径「左上角的大的产品名称固定为产品信息表」⇒ titleKey 撤掉、纸面没有输入口。
 * ⇒ 大标题恒为「产品信息表」，且该字段不再是必填（迁移 migrate-prodinfo-notrequired-20261123.sql）。
 * 本条原先还在断言 titleKey='产品名称'，是改版前的旧口径，已随用户口径更新。
 */
test('RD_PROD_INFO:大标题固定显示 产品信息表（titleKey 已撤，不再绑 产品名称 输入框）', () => {
  const cfg = recordSheetConfigs.RD_PROD_INFO
  assert.equal(cfg.titleKey, undefined, 'titleKey 必须已撤（纸面上没有产品名称输入框）')
  assert.equal(cfg.staticTitle, '产品信息表', '大标题固定为 产品信息表')
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /v-if="editable && cfg\.titleKey"[\s\S]{0,220}?:placeholder="tt\(cfg\.titleKeyPh \|\| cfg\.titleKey\)"/,
    '标题格要按 titleKey 渲染输入框 + 提示词')
  // 2026-11-06:标题格在同一批改动里又挂了 'rs-req'(缺必填红框),原正则要求 class 对象
  // 正好到 isFocus(...) 就收尾 ⇒ 这条在 origin/main 上本来就是红的(实测 worktree 复跑同样 FAIL)。
  // 这里只钉「标题格参与 rs-focus 高亮」这件事,后面再挂别的 class 不会被误判
  // (rs-req 由 recordSheetConfigs.requiredRendered 那份 fixtures 基线在管)。
  assert.match(rec, /'rs-focus': cfg\.titleKey && isFocus\(cfg\.titleKey\)/,
    '标题格要参与缺必填高亮(rs-focus)')
})

test('「规格书等 4 张单」= 四文件面板集合(前端判据与后端 DocArchive/DevFile 面一致)', () => {
  // 用户口径里的「4 张单据」= 下游四个受控文件;产品名称能否带回由**后端 refMap**决定
  // (实测:RD_MOLD_PROC / RD_ASM_PROC 的 产品编号 参照 refMap 含 {"from":"产品名称","to":"产品名称"};
  //  RD_SPEC_DOC / RD_INSP_PLAN 没有「产品名称」字段 ⇒ 不带,符合「没有就不影响」)。
  // 前端这一侧只负责:这 4 张单认得出「我方产品键」并在格上标注开发状态。
  assert.match(panelx, /const DEV_FILE_PANELS = \['RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_SPEC_DOC', 'RD_INSP_PLAN'\]/,
    '四文件面板集合 = 规格书/烧结工艺/X烧结/组装/出货检验计划（2026-10-30 起含 X烧结）')
  const rec = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.match(rec, /const DEV_PANEL_CODES = \['RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_SPEC_DOC', 'RD_INSP_PLAN'\]/,
    '纸面侧的开发状态角标面板集合应与之一致')
})

// ── 六、规格书分发:rd_spec_doc_head 没有「编号」列(2026-10-16 用户报障 500) ──
test('DevTaskService 不得再引用 rd_spec_doc_head.编号(该列不存在 ⇒ 分发责任人 500)', () => {
  // ⚠ 匹配要带 SQL 上下文:修复注释里就写着 h.编号 这个反面例子,裸文本匹配会误报
  assert.ok(!/\(h\.编号 IS NULL OR h\.编号 = \?\)/.test(devTask),
    'h.编号 会让 GET /px/specAssign 抛「列名 编号 无效」,产品信息表的规格书分发直接打不开')
  assert.match(devTask, /\(h\.产品编号 IS NULL OR h\.产品编号 = \?\)/,
    '可分配候选单的判据列应是 产品编号(分发路径盖章写的就是它)')
})
