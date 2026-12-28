/**
 * recordSheetConfigs 数据键不变量单测
 *
 * 【这条不变量为什么必须自动化守】
 * 后端 `QueryService.selectCols` 用 `t.[col_name] AS [label]` 出列,`rowToLabels` 再按 **label**
 * 建行模型,前端行模型因此是 `{ [label]: value }`;而保存链 `labelsToCols` 用 label 反查 col_name 落库。
 * 前端配置只能看见"行模型",所以:
 *
 *     ① 配置里的数据键必须等于该字段**当前的 label**(否则 `row[key]` 取到 undefined)
 *     ② label 与 col_name **相同**时,两者都满足 —— 这也是既有多数面板的常态
 *     ③ label 与 col_name **分叉**时,配置必须写 label,而不是 col_name
 *
 * ⚠ 反过来说:**改 label 就是改数据键**。2026-09-18 那轮 label 对齐设计时就踩过:
 * 把 物料名→物料名称 / 更改原因→原因 / 更改内容→内容 一改,组装BOM表与组装工艺清单的
 * 配置 key 立刻过期(整列空白 + 保存静默丢值),而且是**人工复核**才发现的。
 *
 * 本测试把这两条钉死。基线 = `rdPanelLabels.fixture.json`
 * (由 `node tools/gen-config-key-fixture.cjs` 从活库导出;**改过 label/字段后必须重跑**)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const FIXTURE = JSON.parse(
  readFileSync(new URL('./rdPanelLabels.fixture.json', import.meta.url), 'utf8'),
)

/** 非 yj_field 字段的合法键(物理分块键 / 分组键 / 行模型常量) */
const NON_FIELD_KEYS = new Set([
  '表区',        // 多张逻辑表共用一张行表时的物理分列键(见 CONTEXT「表区是物理列而非内存标记」)
  '检验类别',    // 出货检验计划表分块键(必测项/型式检验)
  '检验子项',    // 规格书检验项目页分组渲染键(item_code 面)
])

/**
 * ⚠ 已知的**既有**缺陷白名单(本次任务范围外的面板,登记在案待单独修)
 *
 * 症状:配置 key 写的是 **col_name**,而该字段的 label 含「\n+括注」,两者不同
 * ⇒ 该列 **取不到值(显示空白)且保存时被 labelsToCols 丢掉**。
 * 修法:把配置 key 改成对应 label(或把 label 收敛为纯名称 + 用 alias 放长说明)。
 *
 * 2026-10-07:原登记的三列已修(用户实测「填了异常情况,保存后变成 "/"」——
 * 就是 RD_EQUIP_USE.设备状态 这一格丢了值),白名单清空,**从此由本测试硬守**。
 */
const KNOWN_PREEXISTING = new Set([])

/** 面板当前 label 集合 / col_name→label 映射 */
function fxOf(panel) {
  const fx = FIXTURE[panel]
  return {
    labels: new Set(fx?.labels || []),
    cols: fx?.cols || {},
  }
}

test('fixture 覆盖了配置里用到的所有面板', () => {
  const missing = Object.keys(recordSheetConfigs).filter((p) => !FIXTURE[p])
  assert.deepEqual(missing, [], `这些面板没有 label 基线(重跑 gen-config-key-fixture.cjs): ${missing.join(', ')}`)
})

/** 核心断言 ①:dataTables 列的 key 必须是当前 label(或白名单非字段键) */
test('dataTables 每个列的 key 必须是该面板当前的 label', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    if (!FIXTURE[panel]) continue
    const { labels, cols } = fxOf(panel)
    for (const dt of cfg.dataTables || []) {
      for (const c of dt.cols || []) {
        const key = c.key
        if (!key || NON_FIELD_KEYS.has(key) || labels.has(key)) continue
        if (KNOWN_PREEXISTING.has(`${panel}|${key}`)) continue
        problems.push(cols[key]
          ? `${panel} · 表「${dt.bar || '?'}」· key='${key}' 是 col_name,但该字段 label 已改为 '${cols[key]}' ⇒ key 应写 '${cols[key]}'`
          : `${panel} · 表「${dt.bar || '?'}」· key='${key}' 既不是 label 也不是 col_name`)
      }
    }
  }
  assert.deepEqual(problems, [], `配置数据键与 yj_field.label 不一致(该列取不到值且保存丢值):\n  ${problems.join('\n  ')}`)
})

/**
 * 核心断言 ②·补:cover(文档式封面)的 field/sign 键同样必须是当前 label。
 *
 * 【为什么要补这条】规格书封面在 2026-09-18 重排时踩到:
 *   数据库列名 `客户名` 永久不变,但该字段的 **label** 早在 migrate-rd-2026-design.sql
 *   就对齐设计改成了「客户名称」;而封面配置仍写 `key:'客户名'`(col_name)。
 *   ⇒ 封面「客户名称」那一格**取不到值(空白)**,且保存时 labelsToCols 找不到该 label ⇒ 静默丢值。
 *   断言 ①/② 只覆盖 dataTables 与 sections,**封面是盲区**,所以这个 bug 一直没被拦住。
 * 同一条铁律、同一套修法:key 必须写 label;显示文案与数据键不同就分开写(label / key)。
 */
test('cover 的 field/sign 键必须是该面板当前的 label', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    if (!cfg.cover || !FIXTURE[panel]) continue
    const { labels, cols } = fxOf(panel)
    const entries = [
      ...(cfg.cover.fields || []).map((f) => ['fields', f]),
      ...(cfg.cover.sign || []).map((s) => ['sign', s]),
    ]
    for (const [where, e] of entries) {
      const key = e.key
      if (!key || NON_FIELD_KEYS.has(key) || labels.has(key)) continue
      if (KNOWN_PREEXISTING.has(`${panel}|${key}`)) continue
      problems.push(cols[key]
        ? `${panel} · cover.${where} · key='${key}' 是 col_name,但该字段 label 已改为 '${cols[key]}' ⇒ key 应写 '${cols[key]}'`
        : `${panel} · cover.${where} · key='${key}' 既不是 label 也不是 col_name`)
    }
  }
  assert.deepEqual(problems, [], `封面数据键与 yj_field.label 不一致(该格空白且保存丢值):\n  ${problems.join('\n  ')}`)
})

/**
 * 核心断言 ②·补2:报告头(info / subtitle / conclusion / titleFromKey)的键也必须是当前 label。
 *
 * 【为什么要补这条】2026-09-20 出货检验计划表重排时踩到,与封面那次是**同一个坑**:
 *   列 `管理人` 的 label 是「表单管理人」(yj_field.alias 分流),配置却写
 *   `info: [{ label:'表单管理人', key:'管理人' }]`。
 *   而模板渲染的是 `head[effInfo[ii].key]` 与 `selectOptions(effInfo[ii].key)`,
 *   链路后端 `PanelConfigService.fieldSpec()` 定死了 `dataName = f.label()`(≠col_name),
 *   ⇒ `head['管理人']` 恒为 undefined:那一格**永远空白**,保存时也丢值。
 *   断言 ①/②/②·补 覆盖了 dataTables / sections / cover,**报告头是第三个盲区**。
 * 注:`info[].label` 才是「显示文案」(label 与 key 分写),不要拿它当数据键。
 */
test('报告头(info/subtitle/conclusion/titleFromKey)的键必须是该面板当前的 label', () => {
  const problems = []
  const push = (panel, where, key, labels, cols) => {
    if (!key || NON_FIELD_KEYS.has(key) || labels.has(key)) return
    if (KNOWN_PREEXISTING.has(`${panel}|${key}`)) return
    problems.push(cols[key]
      ? `${panel} · ${where} · key='${key}' 是 col_name,但该字段 label 是 '${cols[key]}' ⇒ key 应写 '${cols[key]}'`
      : `${panel} · ${where} · key='${key}' 既不是 label 也不是 col_name`)
  }
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    if (!FIXTURE[panel]) continue
    const { labels, cols } = fxOf(panel)
    ;(cfg.info || []).forEach((e, i) => {
      // QueryService 从审批状态返回最终签名，非 yj_field 可写字段。回读见 MoldRecipeInputsTest。
      if (panel === 'RD_X_SINTER' && e.key === '审核人') {
        assert.equal(e.readonly, true, 'X烧结实际审核人只能从审批状态读取')
        return
      }
      push(panel, `info[${i}]`, e.key, labels, cols)
    })
    if (cfg.subtitle) push(panel, 'subtitle', cfg.subtitle.key, labels, cols)
    if (cfg.conclusion) push(panel, 'conclusion', cfg.conclusion.key, labels, cols)
    if (cfg.titleFromKey) push(panel, 'titleFromKey', cfg.titleFromKey, labels, cols)
  }
  assert.deepEqual(problems, [], `报告头数据键与 yj_field.label 不一致(该格空白且保存丢值):\n  ${problems.join('\n  ')}`)
})

/**
 * 核心断言 ②:sections 网格字段的 key 同样必须是当前 label
 */
test('sections / tailSections 的字段 key 必须是该面板当前的 label', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    if (!FIXTURE[panel]) continue
    const { labels, cols } = fxOf(panel)
    const secs = [...(cfg.sections || []), ...(cfg.tailSections || []), ...(cfg.tailDocSections || [])]
    for (const sec of secs) {
      for (const row of sec.rows || []) {
        const keys = []
        if (row.cells) keys.push(...row.cells.map((c) => c.key))
        else if (row.grid) keys.push(...row.grid.map((c) => c.key))
        else if (row.key) keys.push(row.key)
        for (const key of keys) {
          if (!key || key === row.label || NON_FIELD_KEYS.has(key) || labels.has(key)) continue
          problems.push(cols[key]
            ? `${panel} · 「${sec.bar || '?'}」· key='${key}' 是 col_name,label 已改为 '${cols[key]}'`
            : `${panel} · 「${sec.bar || '?'}」· key='${key}' 既不是 label 也不是 col_name`)
        }
      }
    }
  }
  assert.deepEqual(problems, [], `section 字段键与 yj_field.label 不一致:\n  ${problems.join('\n  ')}`)
})

/**
 * 同一份语义跨面板共享时,两面板的 label 必须完全一致 —— 而 label 就是数据键。
 *
 * 【历史】RD_ASM_PROC 早先直接复用 RD_ASM_BOM 的 sections/dataTables,同一份配置要同时满足
 *   两个面板,label 一分叉复用即刻失效(R1 把 RD_ASM_PROC 改成 物料名称/原因/内容 就是这次事故)。
 *
 * 【2026-09-20 起】组装工艺清单按《组装工艺控制.xlsx》重排为 3 个页签,组装BOM表那页
 *   **不再复用** RD_ASM_BOM 的配置(列序本就不同:设计是 物料编号|物料名称|… ,旧常量是 物料名|物料编号|…)。
 *   这条断言因此不再是"共享配置"的前提,但**仍然有意义**:两张表读写的是同一批业务字段,
 *   label 一旦分叉,「物料名」在一边是显示名、另一边是数据键,两边导出的单据对不上。
 *   保留它当"两张表的字段字典不得分叉"的守卫。
 *   ⚠ 注意 2026-09-20 的「物料名称」改的是 **yj_field.alias(显示层)**,不是 label ⇒ 本断言不受影响。
 */
test('语义共享的面板,其 label 不得分叉(RD_ASM_PROC / RD_ASM_BOM 的物料与修订字段)', () => {
  const REUSE_PAIRS = [['RD_ASM_PROC', 'RD_ASM_BOM']]
  const problems = []
  for (const [a, b] of REUSE_PAIRS) {
    const fa = (FIXTURE[a] || {}).cols || {}
    const fb = (FIXTURE[b] || {}).cols || {}
    for (const col of Object.keys(fa)) {
      if (fb[col] && fb[col] !== fa[col]) {
        problems.push(`${col}: ${a}='${fa[col]}' vs ${b}='${fb[col]}'`)
      }
    }
  }
  assert.deepEqual(problems, [], `复用同一份配置的面板 label 已分叉(该表在其中一面必然丢值):\n  ${problems.join('\n  ')}`)
})

/** 断言 ③:同一面板内 label 不得重复(后端 byLabel 取首个,重复会导致取到别的列) */
test('同一面板内 label 不得重复', () => {
  const problems = []
  for (const [panel, fx] of Object.entries(FIXTURE)) {
    const seen = new Map()
    for (const [col, label] of Object.entries(fx.cols)) {
      if (seen.has(label)) problems.push(`${panel}: label '${label}' 同时属于 ${seen.get(label)} 与 ${col}`)
      else seen.set(label, col)
    }
  }
  assert.deepEqual(problems, [], `同面板 label 重复(byLabel 只取首个,会取错列):\n  ${problems.join('\n  ')}`)
})

/** 断言 ④:fixture 不得过期到与配置脱节 */
test('配置里用到的每个表内键都能在 fixture 里找到归属', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    if (!FIXTURE[panel]) continue
    const { labels, cols } = fxOf(panel)
    const declared = new Set((cfg.dataTables || []).flatMap((dt) => (dt.cols || []).map((c) => c.key)))
    for (const k of declared) {
      if (NON_FIELD_KEYS.has(k)) continue
      if (!labels.has(k) && !cols[k]) problems.push(`${panel}: '${k}'`)
    }
  }
  assert.deepEqual(problems, [], `fixture 已过期(重跑 gen-config-key-fixture.cjs):\n  ${problems.join('\n  ')}`)
})

/**
 * 断言 ⑤(Phase 4):组装工艺 4 变体的三处取值集必须一致 ——
 *   ① 面板字典(RD_ASM_PROC.工艺形态 的 dict_sql 4 值)
 *   ② 配置 variants 的键(决定纸面标题)
 *   ③ asm.proc 标准库的 item_code(决定勾选带入的内容)
 * 任一处漂移就会出现"选了 A 变体却带出 B 的内容/标题"或"下拉有值但库里没有"。
 * 字典从 fixture 取不到(它只记 label),故直接扫配置 + 断言与标准库列表常量同源。
 */
test('组装工艺 4 变体:面板字典值 / variants 键 / 标准库 item_code 三处一致', () => {
  const VARIANTS = ['裸棒', '机器包布', '复合半成品', '成品']
  const cfg = recordSheetConfigs.RD_ASM_PROC
  assert.ok(cfg, 'RD_ASM_PROC 配置缺失')
  assert.equal(cfg.variantKey, '工艺形态', '变体字段应为 工艺形态(与字典/库同源)')
  assert.deepEqual(Object.keys(cfg.variants || {}), VARIANTS, 'variants 键应与设计 4 个变体 sheet 一致')

  // 标准库条目名的权威清单在生成器里(此处只钉住"配置侧引用的库编码正确")
  const libs = (cfg.dataTables || []).map((dt) => dt.lib).filter(Boolean)
  assert.deepEqual(libs, ['asm.proc'], '页 1 关键控制清单的 lib 应为 asm.proc')

  // 每个变体都必须有纸面标题(否则切变体后标题不跟着变)
  for (const v of VARIANTS) {
    assert.ok(cfg.variants[v].plainTitle, `变体 ${v} 缺 plainTitle`)
    assert.ok(cfg.variants[v].plainTitle.endsWith(v), `变体 ${v} 的 plainTitle 应以变体名结尾`)
  }
})

/**
 * 断言 ⑥(2026-09-20):组装工艺清单的 3 页签结构不变量 —— 设计《组装工艺控制.xlsx》3 个 sheet。
 *
 * 守的是四条**改配置时不会报错、但页面上会静默出错**的坑(全部在 RecordSheetPanels.vue 里实测过):
 *   ① 页缺 grid ⇒ effGrid 回落不到面板 grid 时 secW() 算出 width:0px,
 *      而 .rs-t 是 table-layout:fixed ⇒ 整块条件区塌成一条竖线。
 *   ② showHead 不写 ⇒ 兜底是 `activePage === 0`,页 1/页 2 会莫名没有报告头。
 *   ③ dataTable 缺 filterKey/filterVal ⇒ rowsOf() 返回**整份明细**(三张表互相串行),
 *      且 confirmLib() 的整表替换会删掉所有"表区为空"的行(不可撤销的数据丢失)。
 *   ④ 两张表用同一个 filterVal ⇒ 同一批行在两张表里各显示一次,还都往同一批行上写。
 */
test('组装工艺清单 3 页签:每页有 grid/showHead,每条表有唯一的表区分块键', () => {
  const cfg = recordSheetConfigs.RD_ASM_PROC
  assert.ok(cfg, 'RD_ASM_PROC 配置缺失')

  // ── ①页签数与页题(设计 3 个 sheet 一对一) ──
  const titles = (cfg.pages || []).map((p) => p.title)
  // 2026-11-17 用户口径（1117问题 #6）：「修订记录放最右边」⇒ 原 修订记录/BOM/工艺 改为 BOM/工艺/修订记录。
  //   页序变动后 sections/dataTables 的 page 号必须同步（本文件另有断言钉 page 越界）。
  assert.deepEqual(titles, ['组装BOM表', '组装工艺清单', '修订记录'], '页签应为 3 个 sheet，修订记录在最右')

  // ── ②每页都要能算出非 0 的网格宽 ──
  for (const [i, pg] of (cfg.pages || []).entries()) {
    const grid = pg.grid || cfg.grid
    assert.ok(Array.isArray(grid) && grid.length > 0, `第 ${i} 页没有 grid(条件区会塌成 0 宽)`)
    assert.ok(grid.every((w) => w > 0), `第 ${i} 页 grid 含非正列宽`)
  }

  // ── ③showHead 必须逐页显式写(不写会退到「只有第 0 页有报告头」) ──
  for (const [i, pg] of (cfg.pages || []).entries()) {
    assert.equal(typeof pg.showHead, 'boolean', `第 ${i} 页必须显式写 showHead`)
  }

  // ── ④每条数据表都要有 filterKey/filterVal,且表区值互不重复 ──
  const dts = cfg.dataTables || []
  assert.equal(dts.length, 3, '三页各一张数据表')
  const seen = new Map()
  for (const dt of dts) {
    assert.equal(dt.filterKey, '表区', `表「${dt.bar || dt.pageTitle}」的物理分块键应为 表区`)
    assert.ok(dt.filterVal, `表「${dt.bar || dt.pageTitle}」缺 filterVal(会串表并误删行)`)
    assert.ok(!seen.has(dt.filterVal), `表区值 '${dt.filterVal}' 被两张表共用`)
    seen.set(dt.filterVal, dt)
  }
  assert.deepEqual([...seen.keys()].sort(), ['修订记录', '关键控制清单', '物料清单'])

  // ── ⑤每张表归属的页签要存在,且三张表落在三个不同页 ──
  const pagesOf = dts.map((dt) => dt.page ?? 0)
  assert.deepEqual([...pagesOf].sort(), [0, 1, 2], '三张表应各占一个页签')
  for (const p of pagesOf) assert.ok(p < (cfg.pages || []).length, `表归属的页 ${p} 不存在`)

  // ── ⑥三张表都不渲染变体切换行 ──
  // 页 1/2 的「产品基本信息」区已各有一格 工艺形态,表头再来一条就是**同页两个下拉**
  // (实测过:页 1 同时出现「工艺形态 | 请选择」与「工艺形态：| 请选择」);
  // 页 0 没有该区,那条切换行既不驱动标题(本页出 pageTitle)也无处可写。
  for (const dt of dts) {
    assert.equal(dt.noVariant, true, `表「${dt.bar || dt.pageTitle}」应标 noVariant(否则同页重复一个 工艺形态 下拉)`)
  }
})

/**
 * 断言 ⑦(2026-09-20,2026-10-27 改页序):成型工艺清单的 3 页签结构不变量。
 *
 * 2026-10-27 用户口径(1027系统使用-产品工艺文件问题点待改善 #1):
 *   「页面排序:默认为工艺清单第一页,配方第二页,修订记录第三页」
 *   ⇒ 页序由 `修订记录/工艺清单/配方` 改为 `工艺清单/配方/修订记录`。
 *   页序一变,所有 `page:` 数字都要跟着重编 —— 漏改一处的表现是"区块跑到别的页签"或整页空白,
 *   而纸面串行**不会报错**,所以这组断言按新页序逐条钉死。
 *
 * 守的坑与断言 ⑥ 同源:页缺 grid ⇒ 条件区塌成 0 宽;showHead 不写 ⇒ 非首页没有报告头;
 * 数据表缺 filterKey/filterVal ⇒ rowsOf() 返回整份明细(两张逻辑表互相串行)。
 * 另钉一条**跨面板口径**:成型修订记录页与组装修订记录页的列必须逐字一致(用户明确要求"一样"),
 * 任一侧改了列名/列宽/设计像素而另一侧没跟,这里就红。
 */
test('成型工艺清单 3 页签:每页有 grid/showHead,且修订记录页与组装逐字一致', () => {
  const cfg = recordSheetConfigs.RD_MOLD_PROC
  assert.ok(cfg, 'RD_MOLD_PROC 配置缺失')

  // ── ①页签数与页题(2026-10-27 新页序:工艺清单 → 配方 → 修订记录) ──
  const titles = (cfg.pages || []).map((p) => p.title)
  assert.deepEqual(titles, ['成型工艺清单', '成型配方', '修订记录'], '页签应为 成型工艺清单/成型配方/修订记录')

  // ── ②每页都要能算出非 0 的网格宽 ──
  for (const [i, pg] of (cfg.pages || []).entries()) {
    const grid = pg.grid || cfg.grid
    assert.ok(Array.isArray(grid) && grid.length > 0, `第 ${i} 页没有 grid(条件区会塌成 0 宽)`)
    assert.ok(grid.every((w) => w > 0), `第 ${i} 页 grid 含非正列宽`)
  }

  // ── ③showHead 必须逐页显式写(不写会退到「只有第 0 页有报告头」,而第 0 页正是工艺清单页) ──
  for (const [i, pg] of (cfg.pages || []).entries()) {
    assert.equal(typeof pg.showHead, 'boolean', `第 ${i} 页必须显式写 showHead`)
  }
  assert.equal(cfg.pages[0].showHead, true, '第 0 页(成型工艺清单)要有自己的报告头')
  assert.equal(cfg.pages[1].showHead, true, '第 1 页(成型配方)是另一张单据,要有自己的报告头')
  assert.equal(cfg.pages[2].showHead, false, '第 2 页(修订记录)不出报告头(设计只有一行居中大标题)')

  // ── ④两张逻辑表共用 rd_mold_proc_detail,表区值必须互不重复 ──
  const dts = cfg.dataTables || []
  assert.equal(dts.length, 2, '两张数据表:修订记录 + 配方表')
  for (const dt of dts) {
    assert.equal(dt.filterKey, '表区', `表「${dt.bar || dt.pageTitle}」的物理分块键应为 表区`)
    assert.ok(dt.filterVal, `表「${dt.bar || dt.pageTitle}」缺 filterVal(会串表并误删行)`)
  }
  assert.deepEqual(dts.map((d) => d.filterVal).sort(), ['修订记录', '配方表'], '表区值应为 修订记录/配方表')

  // ── ⑤每张表归属的页签要存在,且落在不同页(2026-10-27 新页序) ──
  const rev = dts.find((d) => d.filterVal === '修订记录')
  const formula = dts.find((d) => d.filterVal === '配方表')
  assert.equal(rev.page ?? 0, 2, '修订记录表应挂第 2 页(页序调整后)')
  assert.equal(formula.page, 1, '配方表应挂第 1 页(成型配方;页序调整后由 2 变为 1)')
  assert.equal(rev.pageTitle, '修订记录', '修订记录页用居中大标题(pageTitle),不画 bar 行')
  assert.equal(rev.noVariant, true, '修订记录页无 产品基本信息 区,变体切换行无作用')
  for (const dt of dts) assert.ok((dt.page ?? 0) < (cfg.pages || []).length, '表归属的页不存在')

  // ── ⑥区块页归属(2026-10-27 新页序):页 0 = 成型工艺清单(表单式,无数据表),页 1 = 成型配方 ──
  const secPages = [...(cfg.sections || []), ...(cfg.tailSections || [])].map((s) => s.page ?? 0)
  assert.ok(!secPages.includes(2), '第 2 页(修订记录)不应有区块 —— 它只有一张表')
  assert.ok(secPages.includes(0) && secPages.includes(1), '页 0(工艺清单)/页 1(配方)都要有自己的区块')
  assert.ok(!(cfg.sections || []).some((s) => s.bar === '配方表'), '配方表是数据表,不是区块')

  // ── ⑦跨面板口径:与组装工艺清单的修订记录页逐字一致(列序/列宽/设计像素/页题) ──
  const asmRev = (recordSheetConfigs.RD_ASM_PROC.dataTables || []).find((d) => d.filterVal === '修订记录')
  assert.ok(asmRev, '组装工艺清单的修订记录表缺失')
  assert.deepEqual(rev.cols, asmRev.cols, '成型修订记录页的列必须与组装逐字一致(用户口径:一样)')
  assert.deepEqual(rev.design, asmRev.design, '设计像素规范必须与组装一致')
  assert.equal(rev.pageTitle, asmRev.pageTitle)
})

/**
 * 断言 ⑧(2026-09-20;2026-11-17 改期):出货检验项目控制计划「一张表 6 列 + 表体最下层一整格」的版式与自动填充不变量。
 *
 * 设计源《出货检验项目控制计划.xlsx》单 sheet:报告头 + 三行三格表头 + 单张 7 列表 + 跨全宽表尾注。
 * 2026-11-17 用户口径:「不合格应对措施放置表格最下层,因为当前的不合格措施都是一样的」
 *   ⇒ 该列退出表头(不再每行重复一段话),改为表体最下层一条满宽合并格(footerField);
 *     其余 6 列重分列宽,合计仍 = 1187(表体右缘仍与纸宽齐平)。
 * 这里钉的是**三条同宽约束**(错一条整页竖线不齐、打印左右缘不齐平,且肉眼要拿尺子才看得出来):
 *   ① grid 7 格 = 设计 B..H 列宽,总宽 1187(报告头/表头块照旧按 7 格);
 *   ② head {title, infoLabel, infoValue} 合计 = grid 格数(报告头三段跨度),
 *      大标题跨 5 格 = 设计 B3:F4 的合并区,信息栏落 G/H;
 *   ③ sections 每行靠 lspan/vspan 拼满 7 格,且**表体 6 个可见列宽之和 = grid 之和**
 *      (表体列线不再逐格落在 grid 列线上,这是少一列的必然结果,右缘仍齐平)。
 *
 * 另钉两条**会静默出错**的配置事实:
 *   ④ 本面板的**检验项目表**不得有 filterKey(**修订记录表除外**,它必须有,见下);
 *      检验类别改由 libGroupKey 承载,且内置兜底库的每一行都要带分组值(否则勾选落明细时分组丢失)。
 *      ⚠ 2026-11-11 口径变更(用户要求本面板加「修订记录」页签):
 *        原话「这个面板也加一个修订记录 tap 页」。加页签就必须给两张逻辑表分块 ⇒ 需要 [表区] 物理列,
 *        而 rd_insp_plan_detail 当时没有这一列(原注释"连物理列都没有"是对的)。
 *        处置:tools/migrate-insp-plan-revision-page-20261111.sql 补 [表区] 列 + 登记 yj_field
 *        + 存量行回填 '检验项目'。补完后原担忧("按它过滤只会得到一张空表")不再成立 ——
 *        实测(admin 编辑态)检验项目页 21 行、修订记录页 18 行,两页互不干扰;
 *        保存后库:picture IP-2026-11-0002 下 18 行 表区='修订记录',值正确落 备用3。
 *        ⇒ 现在**必须**有两条 dataTable:一条 filterKey='表区'(检验项目)、一条 filterKey='表区'(修订记录)。
 *   ⑤ autoFillSpec 的 from/to 必须都是真实存在的字段名 —— 它跨面板取 RD_SPEC_DOC 的列,
 *      那边改个 label,这边就静默填空白(与文件头讲的数据键漂移同一个坑)。
 */
test('出货检验计划表:一张表 6 列 + 最下层合并格的三处同宽 + 自动填充规格书的字段名溯源', () => {
  const cfg = recordSheetConfigs.RD_INSP_PLAN
  assert.ok(cfg, 'RD_INSP_PLAN 配置缺失')

  // ── 页签(2026-11-11 用户口径:「这个面板也加一个修订记录 tap 页」)──
  //     两页:0=出货检验项目控制计划、1=修订记录。
  assert.ok(Array.isArray(cfg.pages) && cfg.pages.length === 2,
    '本面板应为 2 页(控制计划 + 修订记录)')
  const revDt = (cfg.dataTables || []).find((d) => d.filterVal === '修订记录')
  assert.ok(revDt, '缺修订记录表(filterVal=修订记录)')
  // 修订记录必须按 [表区] 分块,且带 A4 固定行数 + 隐藏手工加行
  assert.equal(revDt.filterKey, '表区', '修订记录表必须用 [表区] 分块(项目唯一约定)')
  assert.ok(Number(revDt.blankRows) > 0, '修订记录表要预铺 A4 行数(blankRows)')
  assert.equal(revDt.fixedRows, true, '修订记录表要 fixedRows:true(不出手工加行按钮)')
  // 原「检验项目表不得有 filterKey」仍成立(它靠 libGroupKey 承载检验类别)
  // ⚠ 2026-11-11 修正(同日第二轮)：检验项目表**也必须分块**。
  //   上一版写的是「检验项目表应无 filterVal」,而它与修订记录共用 rd_insp_plan_detail 一张行表,
  //   不分块 ⇒ rowsOf 返回全部 items ⇒ 修订记录预铺的 18 行空行整片显示在检验项目页
  //   （用户截图报「出货检验的不需要预留」）。两张表都分块才是对的。
  const inspDt = (cfg.dataTables || []).find((d) => d.filterVal === '检验项目')
  assert.ok(inspDt, '检验项目表必须分块(filterVal=检验项目)')
  assert.equal(inspDt.filterKey, '表区', '检验项目表同样用 [表区] 分块')
  assert.equal(cfg.headMode, 'report', '报告头版式')

  // ── ①grid 7 格,总宽 1187(设计 B..H) ──
  const grid = cfg.grid
  assert.ok(Array.isArray(grid) && grid.length === 7, 'grid 应为 7 格(设计 B..H)')
  assert.ok(grid.every((w) => w > 0), 'grid 含非正列宽 ⇒ 条件区/表体会塌')
  const gridSum = grid.reduce((a, b) => a + b, 0)
  assert.equal(gridSum, 1187, `grid 总宽应为 1187,实际 ${gridSum}`)

  // ── ②报告头三段跨度合计 = grid 格数 ──
  const h = cfg.head
  assert.ok(h, '缺 head{title,infoLabel,infoValue} ⇒ 报告头对齐不上网格')
  assert.equal(h.title + h.infoLabel + h.infoValue, grid.length,
    'title + infoLabel + infoValue 必须等于 grid 格数(不等则报告头错位)')
  assert.equal(h.title, 5, '大标题跨 5 格 = 设计 B3:F4 的合并区')
  assert.equal(h.infoLabel, 1)
  assert.equal(h.infoValue, 1)

  // ── ③表头块每行拼满 7 格(照 HTML 表格算法模拟 colspan/rowspan 占位) ──
  // 算法与浏览器一致:从左往右找本行第一个空位放格子;rowspan:r 把**该格占的列**继续占住下面 r-1 行。
  // 判定:全部行处理完后,每个 (行, 列) 都必须被占住 —— 有空位就是缺格(竖线断)、
  // 越界就是超出(末列被挤出去)。
  const rows = (cfg.sections || []).flatMap((sec) => sec.rows || [])
  assert.ok(rows.length >= 3, '表头块应有设计 r5/r6/r7 三行')
  const n = grid.length
  const occ = rows.map(() => new Array(n).fill(false))
  const detail = []
  for (const [ri, row] of rows.entries()) {
    let col = 0
    for (const p of row.pairs || []) {
      const lspan = p.lspan || 1
      const vspan = p.vspan || 1
      const rowspan = p.rowspan || 1
      const need = lspan + vspan
      while (col < n && occ[ri][col]) col++
      assert.ok(col + need <= n, `第 ${ri + 1} 行「${p.label}」放不下(第 ${col} 列起需 ${need} 格,共 ${n} 格)`)
      const from = col
      for (let c = col; c < col + need; c++) occ[ri][c] = true
      col += need
      for (let rr = ri + 1; rr < Math.min(ri + rowspan, rows.length); rr++) {
        for (let c = from; c < from + need; c++) occ[rr][c] = true
      }
      detail.push(`r${ri + 1}「${p.label}」列${from + 1}-${from + need}`)
    }
  }
  for (const [ri, row] of occ.entries()) {
    const hole = row.indexOf(false)
    assert.equal(hole, -1, `第 ${ri + 1} 行第 ${hole + 1} 格空着 ⇒ 整页缺格、竖线断(${detail.join(' / ')})`)
  }

  // ── ④表体:检验项目表也分块(与修订记录共用一张行表)、可见列宽之和 = grid 之和 ──
  //     2026-11-11 起本面板有**两张**逻辑表(检验项目 + 修订记录),两张都必须 filterKey='表区':
  //     不带 filterKey 的那张会被 rowsOf 当成"全部行",于是修订记录预铺的空行整片漏进来
  //     （同日实测回归，见 11674afa7）。
  const dts = cfg.dataTables || []
  assert.equal(dts.length, 2, '本面板应有 2 张逻辑表(检验项目 + 修订记录)')
  const dt = dts.find((d) => d.filterVal === '检验项目')
  assert.ok(dt, '缺检验项目表(filterVal=检验项目 的那张)')
  assert.equal(dt.filterKey, '表区', '检验项目表同样要用 [表区] 分块')
  const vis = (dt.cols || []).filter((c) => !c.hiddenCol)
  assert.equal(vis.length, 6, '可见列应恰好 6 列(设计 B..H 去掉「不合格应对措施」)')
  const visSum = vis.reduce((a, c) => a + (c.w || 100), 0)
  assert.equal(visSum, gridSum, `表体可见列宽之和 ${visSum} 应等于 grid 之和 ${gridSum}(否则表体与报告头同宽不成立)`)
  // 「不合格应对措施」不再占列(2026-11-17 用户口径:那一列的每行内容完全一样)
  assert.ok(!vis.some((c) => c.key === '不合格应对措施'), '「不合格应对措施」不该再是可见列')

  // ── ④·补:表格最下层的整表共用一格(2026-11-17) ──
  //     口径:「不合格应对措施放置表格最下层」。三条必须同时成立,否则那一格等于白画:
  //     a) footerField.key 是**本面板真实明细字段**(不在 yj_field 里 ⇒ 写回行模型时是幻影键,保存丢值);
  //     b) 该字段已从可见列撤出(留在 cols 里要 hiddenCol:true),否则同一字段一列一底两处出现;
  //     c) 那一格存的仍是**逐行**的值 ⇒ autoFillSpec.defaults 继续逐行兜底,两者落点必须一致。
  assert.ok(dt.footerField, '缺 footerField(表格最下层的整表共用一格)')
  assert.equal(dt.footerField.key, '不合格应对措施', 'footerField 应绑「不合格应对措施」')
  assert.ok(FIXTURE.RD_INSP_PLAN.labels.includes(dt.footerField.key),
    `footerField.key '${dt.footerField.key}' 不是本面板的真实字段`)
  assert.ok(
    (dt.cols || []).some((c) => c.key === dt.footerField.key && c.hiddenCol),
    '该字段必须留在 cols 里并标 hiddenCol:true(值要逐行往返,只是不上纸成列)',
  )
  assert.equal(cfg.autoFillSpec?.defaults?.[dt.footerField.key] !== undefined, true,
    'autoFillSpec.defaults 必须继续逐行兜底同一字段(那一格显示/编辑的就是这些行的值)')

  // ── ⑤libGroupKey:单表形态的分组通道,列要藏起来,内置兜底库每行都要带分组值 ──
  assert.ok(dt.libGroupKey, '单表形态必须用 libGroupKey 承载 必测项/型式检验(否则勾选落明细时分组丢失)')
  assert.ok((dt.cols || []).some((c) => c.key === dt.libGroupKey && c.hiddenCol),
    'libGroupKey 那一列必须 hiddenCol(只参与写库,不上纸)')
  const fx = FIXTURE.RD_INSP_PLAN
  assert.ok(fx?.labels?.includes(dt.libGroupKey), `libGroupKey '${dt.libGroupKey}' 不是本面板的真实字段`)
  const libRows = Array.isArray(dt.lib) ? dt.lib : null
  assert.ok(libRows, 'lib 必须是**数组**:openLib 用 Array.isArray 判是否走扁平 insp.plan 库')
  assert.ok(libRows.length > 0, '内置兜底库不应为空')
  for (const [i, r] of libRows.entries()) {
    assert.ok(String(r[dt.libGroupKey] || '').trim(), `兜底库第 ${i + 1} 行缺 ${dt.libGroupKey} 值(分组会丢)`)
  }
  assert.deepEqual([...new Set(libRows.map((r) => r[dt.libGroupKey]))].sort(), ['型式检验', '必测项'],
    '分组值应与 yj_std_lib 的 item_code 同源(必测项/型式检验)')

  // ── ⑥自动填充规格书:字段名必须两边都真实存在 ──
  const afs = cfg.autoFillSpec
  assert.ok(afs, '设计标了「自动填充规格书」的格子需要 autoFillSpec 配置')
  assert.equal(afs.fromKey, '产品编号', '触发键应为 产品编号(设计里那一格的参照)')
  assert.ok(fx.labels.includes(afs.fromKey))
  assert.ok(afs.head?.length, 'autoFillSpec.head 为空 ⇒ 表头三格不会回填')
  const specFx = FIXTURE.RD_SPEC_DOC
  assert.ok(specFx?.labels?.length, 'fixture 缺 RD_SPEC_DOC(取值源面板)')
  for (const m of afs.head) {
    assert.ok(fx.labels.includes(m.to), `表头落点 '${m.to}' 不是本面板字段(会静默丢值)`)
    assert.ok(specFx.labels.includes(m.from), `取数源 '${m.from}' 不是规格书字段(那边改 label 这里就填空白)`)
  }
  assert.ok(afs.detail?.length, 'autoFillSpec.detail 为空 ⇒ 明细不会回填')
  for (const m of afs.detail) {
    assert.ok(fx.labels.includes(m.to), `明细落点 '${m.to}' 不是本面板字段`)
    assert.ok(specFx.labels.includes(m.from), `取数源 '${m.from}' 不是规格书字段`)
  }
  // 三段式应对措施是设计 F9 模板行的原文,必须挂在**明细**字段上(它在明细行上,不在表头)
  assert.ok(afs.defaults && Object.keys(afs.defaults).length, '缺 autoFillSpec.defaults')
  for (const k of Object.keys(afs.defaults)) {
    assert.ok(fx.labels.includes(k), `兜底值落点 '${k}' 不是本面板字段`)
    assert.ok(!(afs.head || []).some((m) => m.to === k), `'${k}' 是明细字段,不该同时出现在 head 映射里`)
  }

  // ── ⑦autoFillSpec 的明细落点必须正好是表体的列(否则填进去的行不上纸) ──
  const dtKeys = new Set((dt.cols || []).map((c) => c.key))
  for (const m of afs.detail) {
    assert.ok(dtKeys.has(m.to), `明细落点 '${m.to}' 不在表体列里(填了也看不见)`)
  }
})

/**
 * 核心断言 ③:变体列集(`variants[变体].cols`)的 key 也必须是该面板当前的 label。
 *
 * 【为什么必须补这条 —— 2026-10-08 用户报「加标水配置记录表填了数据之后数据丢失」】
 *   这已经是**第四个盲区**了:dataTables(①)/ cover(②)/ 报告头(②·补)都有断言,
 *   而**变体列集一个都没守**。加标水配置记录表(RD_SPIKE_WATER)正是靠 `variants` 按
 *   「测试项目」切三种列集(除铅/除汞/除VOC),它的列**不在 dataTables 里**
 *   (`dataTables: [{}]` 是空的)⇒ 17 个 key 与活库 label 分叉了也没人拦。
 *
 *   漂移长什么样(实测):
 *     配置 `key: '配水量'`   ← 设计稿上的短名
 *     活库 `label: '配水量\n（L）'`(那个 `\n` 是**字面两字符**,不是换行)
 *   ⇒ 渲染 `row['配水量']` 恒为 undefined(格子空白),保存时 labelsToCols 按 label 反查
 *     找不到 `配水量` 这个键 ⇒ **静默丢值**:用户填完保存、再打开就没了。
 *
 *   修法与 ①/②/②·补 完全一致:key 写 yj_field.label(字面 `\n` 在源码里写成 `\\n`),
 *   显示文案仍用 `label:` 那一栏(写 `\n` 真换行,与控制换行一致)。
 *   同批修过的先例:RD_EQUIP_USE.设备状态 / 仪器状态 / 是否内校(2026-10-07)。
 */
test('variants[变体].cols 的 key 必须是该面板当前的 label', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    const fx = FIXTURE[panel]
    if (!fx || !cfg.variants) continue
    for (const [vname, v] of Object.entries(cfg.variants)) {
      for (const c of v.cols || []) {
        const key = c.key
        if (!key || NON_FIELD_KEYS.has(key) || fx.labels.includes(key)) continue
        if (KNOWN_PREEXISTING.has(`${panel}|${key}`)) continue
        problems.push(fx.cols[key]
          ? `${panel} · 变体「${vname}」· key='${key}' 是 col_name,但该字段 label 已改为 '${fx.cols[key]}' ⇒ key 应写后者`
          : `${panel} · 变体「${vname}」· key='${key}' 既不是 label 也不是 col_name`)
      }
    }
  }
  assert.deepEqual(problems, [], `变体列集的数据键与 yj_field.label 不一致(该列取值空白且保存丢值):\n  ${problems.join('\n  ')}`)
})

/**
 * 组装工艺清单「组装BOM表」← 规格书「1.关键物料列表」(2026-10-13 用户口径)。
 *
 * 【为什么断言要写在这里】这条链是**跨面板**取值:落点写错(写成 RD_SPEC_DOC 的列名或写错
 *   label)不会报错,只会静默填空白 —— 与 RD_INSP_PLAN 那条链同一个坑(见上面 ⑥/⑦)。
 *   另钉两条会静默跑偏的配置事实:
 *     · specSheetArea 决定取规格书哪个表区,写错就取回检验项目行(整张 BOM 表被灌成检验项);
 *     · endpoint 必须走 ASM 专端点(RD_ASM_PROC 查看权),否则用出货检验计划的端点会被 403。
 */
test('组装工艺清单:组装BOM表的规格书导入映射到 BOM 表真实列', () => {
  const cfg = recordSheetConfigs.RD_ASM_PROC
  assert.ok(cfg, 'RD_ASM_PROC 配置缺失')
  const afs = cfg.autoFillSpec
  assert.ok(afs, '组装BOM表需要 autoFillSpec(导入规格书 1.关键物料列表)')
  assert.equal(afs.fromKey, '产品编号', '触发键 = 组装工艺清单的 产品编号(参照字段)')
  assert.equal(afs.specSheetArea, '物料清单', '规格书「1.关键物料列表」的表区值就是 物料清单')
  assert.ok(afs.endpoint && afs.endpoint !== '/px/specByProduct',
    '权限按 RD_ASM_PROC 校验 ⇒ 必须走 ASM 专端点(用出货检验计划表的端点会被 403)')

  const bom = (cfg.dataTables || []).find((dt) => dt.filterVal === '物料清单')
  assert.ok(bom, '找不到组装BOM表(dataTables 里 filterVal=物料清单 那一张)')
  assert.ok(afs.detail?.length, 'autoFillSpec.detail 为空 ⇒ 明细不会回填')
  const fx = FIXTURE.RD_ASM_PROC
  const specFx = FIXTURE.RD_SPEC_DOC
  const bomKeys = new Set((bom.cols || []).map((c) => c.key))
  for (const m of afs.detail) {
    assert.ok(bomKeys.has(m.to), `明细落点 '${m.to}' 不在组装BOM表的列里(填了也看不见)`)
    assert.ok(fx.labels.includes(m.to), `明细落点 '${m.to}' 不是本面板字段`)
    assert.ok(specFx.labels.includes(m.from), `取数源 '${m.from}' 不是规格书字段(那边改 label 这里就填空白)`)
  }
  assert.deepEqual(afs.detail.map((m) => m.to).sort(), ['物料名', '物料规格', '物料编号', '用量'].sort(),
    '四条映射:物料编号←物料编码 / 物料名←物料名称 / 物料规格←规格参数 / 用量←数量')
})

/**
 * 成型工艺清单「检验要求」区 ← 规格书明细(2026-10-15 用户实测反馈后的口径)。
 *
 * 【为什么断言要写在这里】与 RD_INSP_PLAN / RD_ASM_PROC 两条链同一个坑:跨面板取值,
 *   落点写错(labelsToCols 反查不到)只会**静默丢值**,不报错 —— 而路线要点是:
 *     · 落点必须是本面板真实存在的 label,**且是真实数据格**;
 *       上一版把值只读挂在 4 个**块名标签格**下方(valueKey + .rs-subval),用户 8090 实测否决:
 *       「规格书的检验要求数据应该是填在成型工艺清单的表格内的要求/强度要求/压降标准里面的」;
 *     · `尺寸` 那一项要**整句解析成四格**(外径mm/外径公差/内径mm/内径公差,见 core/insp/dimensionSpec.js);
 *     · ⚠ 2026-10-15 口径变更:原先把配方表三列(物料编号/物料名称/物料种类)也挂在本链上
 *       (靠 detailSource 取 payload['物料清单'])—— 用户改口「配方表的数据是在配方计算器里面填写
 *       数据然后填入单据的,而不是带入的规格书的」,那段配置连同本文件的守卫测试一并撤掉;
 *       本链现在**只带表头检验要求那几格**(detail 为空 ⇒ 不会去动任何明细表)。
 */
test('成型工艺清单:检验要求落在真实数据格上(不再是块名下方的只读值)', () => {
  const cfg = recordSheetConfigs.RD_MOLD_PROC
  assert.ok(cfg, 'RD_MOLD_PROC 配置缺失')
  const afs = cfg.autoFillSpec
  assert.ok(afs, '成型工艺清单需要 autoFillSpec(从规格书带出检验要求)')
  assert.equal(afs.fromKey, '产品编号', '触发键 = 产品编号(选完它才动手)')
  assert.equal(afs.specDrift, false, '本表明细是修订记录/配方表,不是检验项目,比「规格书变动」只会误报')

  // 权限按承载面板校验(与 /px/specByProductForAsm 同款):本面板 403 不了别人的端点
  assert.equal(afs.endpoint, '/px/specByProductForMold',
    '本面板要按 RD_MOLD_PROC 的权限取规格书 ⇒ 走本面板的端点(借别人的端点会被 403)')
  // 配方表的物料行改在配方计算弹窗里录 ⇒ 本链不许再配明细落点(配了就会去动配方表)
  assert.equal(afs.detail, undefined, '本链只带表头检验要求:明细落点已随 2026-10-15 口径变更撤掉')
  assert.equal(afs.detailSource, undefined, 'detailSource(配方表 ← 规格书物料清单)已撤')

  const fx = FIXTURE.RD_MOLD_PROC
  assert.ok(fx?.labels?.length, 'fixture 缺 RD_MOLD_PROC')
  const maps = afs.headFromDetail
  assert.ok(Array.isArray(maps) && maps.length, 'autoFillSpec.headFromDetail 为空 ⇒ 检验要求不会回填')
  assert.deepEqual(
    maps.map((m) => [m.to ?? `parse:${m.parse}`, m.from, m.matchProject]),
    [
      ['parse:drop', undefined, ['跌落强度', '裸棒']],
      ['强度要求kgf', undefined, ['抗压强度']],
      ['压降标准kpa', undefined, ['压降']],
      ['parse:dimension', undefined, ['炭棒尺寸']],
      ['parse:testParams', '检验方法', ['抗压强度']],
      ['parse:testParams', '检验方法', ['压降']],
    ],
    '落点口径(2026-10-16):项目名容错(去 * # / 组名·子项 / 子串),候选数组按优先级;尺寸只认「炭棒尺寸」;测试参数取自 检验方法',
  )

  // 收集纸面上的格:标签格(label 且无 key)与数据格(key)
  const labelCells = new Set()
  const dataCells = new Set()
  for (const sec of cfg.sections || []) {
    for (const row of sec.rows || []) {
      for (const c of row.grid || []) {
        if (c.key) dataCells.add(c.key)
        else if (c.label) labelCells.add(c.label)
      }
    }
  }
  for (const m of maps) {
    if (!m.to) continue
    assert.ok(fx.labels.includes(m.to), `落点 '${m.to}' 不是本面板字段(label 写错会被 labelsToCols 静默丢弃)`)
    assert.ok(dataCells.has(m.to), `落点 '${m.to}' 在本面板纸面上不是数据格(挂不到格上)`)
  }
  // 解析型落点(整句拆成多格)没有 to,它的**输出键**必须逐个是真实数据格 —— 少一个就是静默丢值:
  //   drop       ← core/insp/dropSpec.js(跌落要求 + 从原句抠的 高度cm / 跌落次数)
  //   dimension  ← core/insp/dimensionSpec.js(外径/内径 各两格)
  //   testParams ← core/insp/testParamSpec.js(检验方法里的 测试间距mm/压头下降速度/压降测试流速)
  const PARSER_KEYS = {
    drop: ['跌落要求', '跌落高度cm', '跌落次数'],
    dimension: ['外径mm', '外径公差', '内径mm', '内径公差'],
    testParams: ['测试间距mm', '压头下降速度', '压降测试流速'],
  }
  for (const m of maps) {
    if (!m.parse) continue
    const keys = PARSER_KEYS[m.parse]
    assert.ok(keys, `未登记的解析器 '${m.parse}'`)
    for (const k of keys) assert.ok(dataCells.has(k), `解析器 '${m.parse}' 的落点 '${k}' 在本面板纸面上不是数据格`)
  }
  // 上一版就是把这 4 个**块名**当落点(值只读显示在块名下方)—— 用户否决,钉住别再挂回去。
  // 机制上的强守卫是上面那句 dataCells.has(to):块名格是 rowspan 的显示标签格,**没有对应的 key**
  // (纸面上每个值行还有一个同名 label 格,那是"行标签",与块名是两回事)。
  const BLOCK_LABELS = ['炭棒尺寸', '跌落强度', '抗压强度', '压降']
  for (const m of maps) {
    if (!m.to) continue
    assert.ok(!BLOCK_LABELS.includes(m.to),
      `落点 '${m.to}' 是块名标签格(只做显示,纸面上没有数据格)`)
  }

  // 块名标签格本身仍在纸面上(它们只是标题,不再挂 valueKey)
  for (const lb of ['炭棒尺寸', '跌落强度', '抗压强度', '压降']) {
    assert.ok(labelCells.has(lb), `块名标签格 '${lb}' 不该被删掉`)
  }
  const valueKeys = []
  for (const sec of cfg.sections || []) {
    for (const row of sec.rows || []) {
      for (const c of row.grid || []) if (c.valueKey) valueKeys.push(c.valueKey)
    }
  }
  assert.deepEqual(valueKeys, [], 'valueKey/.rs-subval 那套只读带出已撤(值直接写真实数据格)')

  // ⚠ 2026-10-15:原先这里还有一条「配方表 物料编号/物料名称/物料种类 ← 规格书「物料清单」表区」
  //   的守卫测试 —— 随该功能一起撤掉(用户改口:配方表的行在**配方计算弹窗**里录,
  //   见 core/mold/recipeRows.js 与 RecipeCalcDialog 的物料行区)。留着就是断言一个不存在的配置。
})


/**
 * 断言 ⑨(2026-10-28 用户报「这个标准库启用之后,并没有可以下拉」):
 * `groupBy.detailKey` **不得与 `headKey` 同名**。
 *
 * 为什么:纸面字段集 = [...表头字段, ...明细字段](PanelxList.sheetAllFields),
 * 而后端按 label 下发同名两条(表头那条 dataType=标准库 带 options;明细那条是行归属列,文本、无 options)。
 * 前端 fieldMap 按 dataName 建 Map 是**后写覆盖** ⇒ 同名时取到明细定义 ⇒
 * 「标准库维护」按钮还在(stdLibOf 用 find 取第一条),下拉却是**空的**(「无数据」)。
 * 实测就是仪器使用记录表:补了同名分组字段后,「仪器名称/型号」下拉变空。
 *
 * 根治 = 行归属字段换 label(设备归属/仪器归属/项目归属),物理列名不变;
 * 本断言防止以后又有人图省事把 detailKey 写成表头字段名。
 */
test('groupBy:行归属字段(detailKey)不得与表头字段(headKey)同名——否则标准库下拉会被顶成空', () => {
  const problems = []
  for (const [panel, cfg] of Object.entries(recordSheetConfigs)) {
    const g = cfg.groupBy
    if (!g) continue
    assert.ok(g.headKey && g.detailKey, `${panel}.groupBy 需要 headKey + detailKey`)
    if (g.headKey === g.detailKey) {
      problems.push(`${panel}: headKey 与 detailKey 都是「${g.headKey}」——同名会让下拉/参照取到明细那条定义`)
    }
  }
  assert.deepEqual(problems, [], problems.join('; '))
})
