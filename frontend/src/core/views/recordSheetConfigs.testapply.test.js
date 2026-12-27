/**
 * 「测试申请单」RD_DOM_TEST 三页签配置不变量单测(2026-09-30)
 *
 * 设计源:《产品开发\3.实验室使用记录表\测试申请单.xlsx》3 个 sheet
 *   页 0 内部委托-测试申请单     ← sheet 内部1(16 列 B..Q,受控表单编号 YJ-RIR001)
 *   页 1 销售端-测试申请单  ← sheet 外部 (9 列 B..J,受控表单编号 YJ-XS002)
 *   页 2 委托测试汇总表          ← sheet 汇总表(只读派生台账,不落库)
 *
 * 【这些不变量为什么必须自动化守】多页签面板最容易坏在"页与页串味"上,而纸面串行不会报错:
 *   · 网格列数 ≠ 该页表格的列跨度之和 ⇒ 表头/空行的 colspan 与 colgroup 对不上,整块表格错位;
 *   · 两张逻辑表共用一张行表(rd_dom_test_detail)却没有各自的 filterKey/filterVal
 *     ⇒ rowsOf() 把整份明细当本表显示、confirmLib() 删掉"别的表区"的行(组装工艺清单踩过);
 *   · 单据号与受控表单编号混用 ⇒ 汇总表列出的号在纸面上找不到(两号混在一个格子里)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const cfg = recordSheetConfigs.RD_DOM_TEST
const FIXTURE = JSON.parse(readFileSync(new URL('./rdPanelLabels.fixture.json', import.meta.url), 'utf8'))

/** 一行的列跨度之和(与渲染器 totalSpan 同口径:span 缺省 1) */
const spans = (cols) => (cols || []).reduce((s, c) => s + (c.span || 1), 0)

test('测试申请单 = 一张单三个页签,标题与顺序照设计三个 sheet', () => {
  assert.ok(cfg, 'RD_DOM_TEST 配置缺失')
  assert.deepEqual((cfg.pages || []).map((p) => p.title), [
    '内部委托-测试申请单', '销售端-测试申请单', '委托测试汇总表',
  ])
})

test('纸面右上角是受控表单编号(逐页常量 YJ-RIR001 / YJ-XS002),不是单据号', () => {
  assert.equal(cfg.pages[0].docNoStatic, 'YJ-RIR001')
  assert.equal(cfg.pages[1].docNoStatic, 'YJ-XS002')
  assert.equal(cfg.pages[1].staticTitle, '销售端-测试申请单')
  assert.equal(cfg.pages[2].docNoStatic, undefined, '汇总表页不出报告头,不该有编号格')
  assert.equal(cfg.pages[2].showHead, false)
})

test('文档编号不再登记为字段(登记回去会让第二张单保存撞唯一性)', () => {
  const labels = new Set(FIXTURE.RD_DOM_TEST?.labels || [])
  assert.ok(!labels.has('文档编号'), 'yj_field 里不应再有 RD_DOM_TEST.文档编号(见迁移脚本注释)')
})

test('每页网格列数 = 该页报告头三段跨度之和 / 该页数据表列跨度之和', () => {
  for (const [i, pg] of (cfg.pages || []).entries()) {
    const gridLen = (pg.grid || []).length
    assert.ok(gridLen > 0, `页 ${i} 必须自带 grid(两页列数不同,共用会把其中一页挤变形)`)
    const h = pg.head
    if (h) {
      const headSum = (h.title || 0) + (h.infoLabel || 0) + (h.infoValue || 0)
      assert.equal(headSum, gridLen, `页 ${i} 报告头跨度合计 ${headSum} ≠ 网格列数 ${gridLen}`)
      // 第 1 行「公司名 | 编号」按设计 merges 显式切分:两侧 + 中间空列必须铺满整行
      if (h.noSpan !== undefined) {
        const row1 = (h.noSpan === 0 ? 0 : gridLen - h.noSpan - (h.noGapSpan || 0)) + (h.noGapSpan || 0) + (h.noSpan === 0 ? 0 : h.noSpan)
        assert.equal(row1, gridLen, `页 ${i} 第 1 行(公司名/编号)跨度合计 ${row1} ≠ ${gridLen}`)
      }
    }
    for (const dt of (cfg.dataTables || []).filter((d) => (d.page ?? 0) === i)) {
      assert.equal(spans(dt.cols), gridLen, `页 ${i} 数据表列跨度 ${spans(dt.cols)} ≠ 网格列数 ${gridLen}`)
    }
  }
})

test('两张申请表共用行表 ⇒ 各自必须带 [表区] 分块键,且两值不同', () => {
  const dts = cfg.dataTables || []
  assert.equal(dts.length, 2)
  for (const dt of dts) {
    assert.equal(dt.filterKey, '表区')
    assert.ok(dt.filterVal, `页 ${dt.page} 的表缺 filterVal(会把整份明细当本表显示)`)
  }
  assert.deepEqual(dts.map((d) => d.filterVal), ['内部申请', '外部申请'])
})

test('页 0 内部委托单:样品信息三格成组 + 紧急程度/期望/预计完成日期(新设计并表)', () => {
  const cols = cfg.dataTables[0].cols
  const keys = cols.map((c) => c.key)
  assert.deepEqual(cols.filter((c) => c.group).map((c) => c.key), ['尺寸', '配方', '密度'])
  assert.deepEqual(cols.filter((c) => c.group).map((c) => c.group), new Array(3).fill('测试（检测）样品信息'))
  for (const k of ['紧急程度', '期望完成日期', '预计完成日期']) {
    assert.ok(keys.includes(k), `页 0 缺列 ${k}`)
  }
  // 旧「品质委托」变体的样品列退化为历史列:不进纸面
  for (const k of ['产品编号', '产品名称', '生产批次']) {
    assert.ok(!keys.includes(k), `${k} 是历史列,不该画在新设计的纸上`)
  }
})

test('页 1 销售端申请表:设计 9 列照排(内容/背景/目标要求/送样支数/提供报告)', () => {
  const keys = cfg.dataTables[1].cols.map((c) => c.key)
  assert.deepEqual(keys, [
    '序号', '日期', '发起人', '测试（检测）内容', '测试（检测）背景',
    '测试（检测）目标/要求', '是否要求送样/支数', '是否需要提供报告', '备注',
  ])
})

test('页 0 带设计的两处附录:测试周期须知(表尾)+ 国标可测项目 17 行(静态附表)', () => {
  assert.match(cfg.dataTables[0].footerNote || '', /^测试周期：/)
  assert.match(cfg.dataTables[0].footerNote || '', /加急样品需请示冯工批准后安排/)
  const tail = (cfg.tailTables || []).find((t) => (t.page ?? 0) === 0)
  assert.ok(tail, '页 0 缺「国标浸泡安全指标可测试列表」附表')
  assert.equal(tail.bar, '国标浸泡安全指标可测试列表')
  assert.deepEqual(tail.cols.map((c) => c.key), ['序号', '项目', '卫生要求', '测试仪器', '检出限'])
  assert.equal(tail.rows.length, 17)
  assert.deepEqual([tail.rows[0].项目, tail.rows[16].项目], ['浑浊度', '银'])
})

test('页 2 汇总表:列 = 设计 6 列 + 关联记录表列,分类由 申请单类型 映射', () => {
  const lg = cfg.pages[2].ledger
  assert.ok(lg, '页 2 必须是只读台账页(pages[2].ledger)')
  // 2026-10-29:「表格编号」改名为「单据编号」(用户口径「表格编号改为单据编号」),
  //   并追加关联列(用户口径「测试申请单的汇总也能看到有哪些数据记录表关联了测试申请单…」)。
  assert.deepEqual(lg.cols.map((c) => c.label),
    ['序号', '单据编号', '发起人', '申请日期', '分类', '状态', '数据记录表'])
  assert.equal(lg.cols[1].keys[0], '单据编号', '单据编号列的取值键 = 单据编号')
  assert.deepEqual(lg.cols[4].map, { 内部委托: '内部', 销售端: '外部' })
  // 关联列:必须声明 link(否则前端渲染成纯文本,点不了)
  assert.equal(lg.cols[6].link, 'recordSheets')
  // 发起人 = 提交审批的人(后端虚拟字段),不能又退回明细申请人
  assert.equal(lg.cols[2].keys[0], '发起人', '发起人首选后端算出的「发起人」')
})

test('页 0 / 页 1 每个列的 key 都必须是 yj_field.label —— 五列 col_name 与 label 分叉是重灾区', () => {
  // 背景/目的→测试（检测）背景/目的、方法→测试（检测）方法、标准→测试（检测）标准、
  // 目标→测试（检测）目标、样品处理→测完后样品样品处理:改造前配置写的是 col_name
  // ⇒ 那五列取不到值、保存被 labelsToCols 静默丢掉(旧配置挂在 variants 下,通用测试查不到)。
  const labels = new Set(FIXTURE.RD_DOM_TEST?.labels || [])
  const bad = (cfg.dataTables || []).flatMap((dt) => (dt.cols || [])
    .map((c) => c.key)
    .filter((k) => k && !labels.has(k)))
  assert.deepEqual(bad, [], `这些 key 不是该面板的 label(整列空白且保存丢值): ${bad.join(', ')}`)
})

test('申请单类型的两个字典值与 汇总表 分类映射表一一对应(改一处必须改另一处)', () => {
  // 字典值真源 = 迁移脚本 yj_field.dict_sql:VALUES (N'内部委托'),(N'销售端')
  const dictValues = ['内部委托', '销售端']
  assert.deepEqual(Object.keys(cfg.pages[2].ledger.cols[4].map), dictValues)
})

/**
 * 2026-11-06 用户口径 A（截图「11.5 问题点汇总」第 1 条）：
 *   「产品文件右上角全部是文件编号，固定的」
 *   产品信息表 YJ-QR-152 / 烧结工艺清单 YJ-QR-146-1 / X烧结工艺清单 YJ-QR-146-1 / 规格书 YJ-QR-153。
 * 单据自身编号（PI-…/MP-…/SD-…）仍在选单栏与产品文件列表；单据之间靠「产品编号」关联。
 */
test('产品文件**六张单**的右上角都是固定表单编号（2026-11-06 用户口径 A）', () => {
  // 用户原话：「产品信息表:YJ-QR-152 烧结工艺清单:YJ-QR-146-1 x烧结工艺清单:YJ-QR-146-1
  //   规格书:YJ-QR-153 组装工艺清单:YJ-QR-144 出货检验计划表:YJ-QR-145
  //   这些右上角固定的编号你也没有改全，这些又不影响流程就是显示而已」
  // ⇒ 六张单一个都不能漏（上一版只改了 4 张，组装/出货检验两张还在显示流水号 AP-…/IP-…）
  // 2026-11-17 用户重新给了对照表（1117问题 #1）：
  //   产品信息表 YJ-QR-152 / 烧结工艺管控清单 YJ-QR-146 / 烧结配方管控清单 YJ-QR-154 /
  //   X烧结工艺清单 YJ-QR-157 / 规格书 YJ-QR-153 / 组装工艺清单 YJ-QR-144 / 出货检验计划表 YJ-QR-145
  //   ⇒ 烧结去掉了 -1 后缀；X烧结由"与烧结同号"改为 157；配方管控清单补 154（页级覆盖）。
  assert.equal(recordSheetConfigs.RD_PROD_INFO.docNoStatic, 'YJ-QR-152', '产品信息表')
  assert.equal(recordSheetConfigs.RD_MOLD_PROC.docNoStatic, 'YJ-QR-146', '烧结工艺管控清单')
  assert.equal(recordSheetConfigs.RD_X_SINTER.docNoStatic, 'YJ-QR-157', 'X烧结工艺清单')
  assert.equal(recordSheetConfigs.RD_SPEC_DOC.docNoStatic, 'YJ-QR-153', '规格书')
  assert.equal(recordSheetConfigs.RD_ASM_PROC.docNoStatic, 'YJ-QR-144', '组装工艺清单')
  assert.equal(recordSheetConfigs.RD_INSP_PLAN.docNoStatic, 'YJ-QR-145', '出货检验计划表')
  // 烧结配方管控清单 = RD_MOLD_PROC 的第 2 页（页级 docNoStatic 覆盖面板级）
  const formulaPage = (recordSheetConfigs.RD_MOLD_PROC.pages || [])
    .find((pg) => pg && pg.staticTitle === '炭棒配方管控清单')
  assert.ok(formulaPage, '烧结配方页必须存在')
  assert.equal(formulaPage.docNoStatic, 'YJ-QR-154', '烧结配方管控清单（页级编号）')
})
/**
 * 2026-11-06 用户报障：「把规格书的第一页的字体大小统一一下，应该是草稿状态显示的问题」。
 *
 * 【根因】封面的值格在**草稿态**走 el-input（可编辑），在**审批后**走纯 span。
 *   通用表格规则 `.rs-t :deep(.el-input__inner){font-size:13.5px}`（给普通表区输入框定的）
 *   也命中了封面 —— 而封面的 `--cok` 缩放字号写在 `.rsp-cover-input :deep(.el-input__inner)`，
 *   两条规则同特异性、后写的赢，`.rs-t` 那条在样式表里更靠后 ⇒ 草稿态封面被压成 13.5px，
 *   审批后恢复 27.3px×cok ⇒ 同一页两种字号。
 *
 * 修法：给封面/签字栏的输入框规则加 `.rs-t` 前缀提升特异性（不改通用规则，别的表区要靠它）。
 */
test('封面输入框字号必须压过通用表区 13.5px（草稿态与只读态同字号）', () => {
  const src = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  assert.ok(/\.rs-t :deep\(\.el-input__inner\)/.test(src), '通用表区输入框规则不应被删')
  const coverRule = src.match(/\.rsp-cover-input\s*:deep\(\.el-input__inner\)\s*\{([^}]*)\}/)
  assert.ok(coverRule, '缺少 .rsp-cover-input 的输入框字号规则')
  assert.ok(/font-size:\s*calc\([^)]*var\(--cok\)/.test(coverRule[1]),
    '封面输入框字号必须用 --cok 缩放（否则草稿态与只读态不一致）')
})

test('封面输入框规则的 CSS 特异性高于通用 .rs-t 规则（否则被静默压掉）', () => {
  const src = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')
  const m = src.match(/(\.rs-t\s+\.rsp-cover-input[^{]*)\{(?=[^}]*font-size)/)
  assert.ok(m, '封面输入框字号规则必须带 .rs-t 前缀（否则与通用规则同特异性、被后者压掉）')
  const classes = (m[1].match(/\.[a-zA-Z-]+/g) || []).length
  assert.ok(classes >= 3, '选择器只有 ' + classes + ' 个类，压不过 .rs-t :deep(.el-input__inner)')
})

/* ═══ 2026-11-17 用户口径:「这个的列宽有问题」(测试申请单·内部委托页·样品信息三列) ═══
 *
 * 截图与生产真实数据对出来的事实:
 *   样品信息组 尺寸/配方/密度 = 88 / 88 / 74 px,而实际要装的是
 *   尺寸最长 9 字(30*10*113)、配方最长 71 字(>>英克瑞斯酸洗炭(80-250) >>依品晟-400*15% …)、
 *   密度最长 48 字且带换行(密度0.65-0.67 / 敲5% / 190℃ 65min / 一切一 …)。
 *   88px 一列放 71 字 = 每行 4~5 个字,列表里直接被截成一条缝 —— 用户报的就是这个。
 *
 * 口径(总宽不变,只是把宽度从富余的列挪给要装字的列):
 *   ① 配方 >=160px(71 字在 160px 下约 8~10 行,可读);
 *   ② 密度 >=120px(带换行的 48 字);
 *   ③ 尺寸保持紧凑(9 字,>=80 够);
 *   ④ 16 列合计仍 = 1707(与设计纸宽一致,不许因为加宽而撑破纸张)。
 */
const INNER_PAGE = () => recordSheetConfigs.RD_DOM_TEST.pages.find((p) => p.title === '内部委托-测试申请单')

const INNER_LABELS = ['序号', '日期', '申请人', '背景/目的', '尺寸', '配方', '密度', '方法', '标准', '目标', '组装方式', '样品处理', '紧急程度', '期望完成', '预计完成', '备注']

test('⑯ 样品信息三列宽度与真实内容匹配(配方 71 字 / 密度 48 字 / 尺寸 9 字)', () => {
  const g = INNER_PAGE().grid
  assert.equal(g.length, 16, '内部委托页是 16 列(设计 B..Q)')
  const w = {}
  INNER_LABELS.forEach((l, i) => { w[l] = g[i] })
  assert.ok(w['配方'] >= 160, '配方 ' + w['配方'] + 'px 太窄:最长 71 字要能读,至少 160')
  assert.ok(w['密度'] >= 120, '密度 ' + w['密度'] + 'px 太窄:最长 48 字且带换行,至少 120')
  assert.ok(w['尺寸'] >= 80, '尺寸 ' + w['尺寸'] + 'px 太窄:9 字的 30*10*113 会折行')
  assert.ok(w['配方'] > w['密度'] && w['密度'] > w['尺寸'], '三者按内容长度递减:配方 > 密度 > 尺寸')
})

test('⑰ 加宽三列不得撑破纸面:16 列合计仍等于设计纸宽 1707', () => {
  const g = INNER_PAGE().grid
  assert.equal(g.reduce((a, b) => a + b, 0), 1707, '合计必须仍是 1707(宽度只在列之间挪,不改变纸宽)')
  assert.deepEqual(recordSheetConfigs.RD_DOM_TEST.grid, g, '面板级 grid 要与内部委托页同步')
})
