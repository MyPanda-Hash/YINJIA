/**
 * qcBhFreeOpinion20261204.test.js —— 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP)
 * 「四．不合格品处理意见」加一格**与勾选无关**的自由意见「其他意见」的回归钉子。
 *
 * 【用户原话(2026-12-04,截图红框指着四．处理意见章节)】
 *   「这里是需要能增加一个可任意填写的意见的项。」
 *   ⇒ 四个勾选项 + 勾选说明之外,再给一格任何时候都能填、只读态与打印都印得出来的意见。
 *
 * 【钉住的东西】
 *   · 纸面配置:section 的 freeNote/freeNoteLabel/freeNoteMax/freeNoteRows;
 *     2026-12-02 那格「处理意见说明」(checksNote,跟着勾选项走)不许被顺手改掉;
 *   · 渲染层:编辑态 = 「其他意见：」+ 文本域(bound to head[freeNote]);
 *     只读态 = 标题 + AnnotatedText(空也印标题,纸面留线);标题与文字都走 tt();
 *   · 库:qc_bhc / qc_bhc_cp 各补 [其他意见] nvarchar(1000),yj_field 两条(可填写、不隐藏)、
 *     中英繁译名、MS_Description、三态自检,并进迁移链;
 *   · 多语言:en / zh-TW 都得有「其他意见」译名(AGENTS §2.1)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')
const SQL = readFileSync(new URL('../../../../tools/migrate-qc-bh-free-opinion-20261204.sql', import.meta.url), 'utf8')
const MANIFEST = readFileSync(new URL('../../../../tools/db-migrations.txt', import.meta.url), 'utf8')
const EN = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
const TW = readFileSync(new URL('../../i18n/locales/zh-TW.js', import.meta.url), 'utf8')

const BH = ['QC_BHC', 'QC_BHCP']
const sectionOf = (code, key) => qcSheetCfgs[code].rows.find((r) => r.kind === 'section' && r.key === key)

test('① 纸面配置:四．处理意见 带与勾选无关的 freeNote,原来的 checksNote 不动', () => {
  for (const code of BH) {
    const row = sectionOf(code, '处理意见')
    assert.ok(row, `${code} 缺「四．不合格品处理意见」章节`)
    assert.equal(row.freeNote, '其他意见', `${code} 自由意见格必须绑「其他意见」列`)
    assert.equal(row.freeNoteLabel, '其他意见', `${code} 纸面标题印「其他意见：」`)
    assert.equal(row.freeNoteMax, 1000, `${code} 上限必须与 nvarchar(1000) 对齐`)
    assert.equal(row.freeNoteRows, 2, `${code} 文本域默认 2 行`)
    // 2026-12-02 的口径(跟着勾选项走的补充说明)不许被这次改动带歪
    assert.equal(row.checksNote, '处理意见说明', `${code} 仍保留勾选说明列`)
    assert.equal(row.checksRoOnly, true, `${code} 只读态仍只渲染已勾选项`)
    assert.deepEqual(row.checks, ['返工达到规定要求', '让步使用', '报废', '筛选合格品留用'], `${code} 仍是四选一`)
  }
  // 成品单用展开继承 ⇒ 必须是同一份 rows(两单一起生效,不用各改一遍)
  assert.equal(qcSheetCfgs.QC_BHCP.rows, qcSheetCfgs.QC_BHC.rows, 'QC_BHCP 必须继续展开继承 QC_BHC 的 rows')
  // 别误伤:其它面板的 section 不许凭空长出自由意见格
  const others = Object.entries(qcSheetCfgs)
    .flatMap(([code, cfg]) => (cfg.rows || []).filter((r) => r.kind === 'section' && r.freeNote).map((r) => [code, r.key]))
  assert.deepEqual(others.map(([c]) => c).sort(), ['QC_BHC', 'QC_BHCP'], '只有制程/成品两张处理单有自由意见格')
})

test('② 渲染层:编辑态文本域 + 只读态标题与文字(标题/文字都走 tt)', () => {
  assert.match(VUE, /v-if="row\.freeNote" class="q-free-note"/, 'DocSheet 缺自由意见格容器')
  assert.match(VUE, /\{\{ tt\(row\.freeNoteLabel \|\| '其他意见'\) \}\}/, '纸面标题必须走 tt()')
  assert.match(VUE, /v-if="editable" v-model="head\[row\.freeNote\]" type="textarea"/, '编辑态必须是可填写的文本域')
  assert.match(VUE, /:maxlength="row\.freeNoteMax \|\| 1000"/, '文本域上限取配置')
  assert.match(VUE, /v-else class="as-ro-text q-free-note-ro"[\s\S]{0,160}?:field-key="String\(row\.freeNote\)"/,
    '只读态必须回显文字(且可带批注)')
  // 只读态**空值也印标题** ⇒ 标题在容器里、不跟校验是否有值绑在一起
  assert.doesNotMatch(VUE, /v-if="row\.freeNote && editable"/, '标题不能只在编辑态出现(打印/审批后要留一行)')
  // 样式:标题不换行、文本域吃掉剩余宽度,防窄窗撑破格线
  assert.match(VUE, /\n\.q-free-note \{/, '缺 .q-free-note 样式')
  assert.match(VUE, /\n\.q-free-note-label \{[\s\S]{0,200}?white-space: nowrap;/, '标题必须 nowrap')
  assert.match(VUE, /\n\.q-free-note-input,[\s\S]{0,80}?\.q-free-note-ro \{[\s\S]{0,120}?min-width: 0;/, '文本域/文字必须 min-width:0 防撑破')
})

test('③ 库:两账套两表补列 + yj_field 可填写登记 + 译名 + 中文注明 + 自检', () => {
  for (const tbl of ['qc_bhc', 'qc_bhc_cp']) {
    assert.match(SQL, new RegExp(`COL_LENGTH\\(N'dbo\\.${tbl}', N'其他意见'\\) IS NULL`), `${tbl} 加列必须 IF COL_LENGTH 判空(幂等)`)
    assert.match(SQL, new RegExp(`ALTER TABLE dbo\\.${tbl} ADD \\[其他意见\\] nvarchar\\(1000\\) NULL`), `${tbl} 必须补 nvarchar(1000) 列`)
  }
  for (const code of BH) {
    assert.match(SQL, new RegExp(`VALUES \\(N'${code}', N'其他意见', N'其他意见', N'文本', N'header', 152, 200, 1, 0, 0, 1\\)`),
      `${code}.其他意见 必须登记为纸面可填写格(hidden=0、editable=1)`)
  }
  assert.match(SQL, /INSERT INTO yj_translation \(scope, ref_key, locale, text, source\)/, '新字段必须有译名')
  assert.match(SQL, /N'Other Comments'/, 'en 译名缺失')
  assert.match(SQL, /N'其他意見'/, 'zh-TW 译名缺失')
  assert.match(SQL, /sp_addextendedproperty N'MS_Description'/, '新列必须写中文注明(AGENTS §2.2)')
  assert.match(SQL, /RAISERROR\(N'\[PASS\]/, '脚本必须带自检')
  assert.match(MANIFEST, /^migrate-qc-bh-free-opinion-20261204\.sql$/m, '新脚本必须进迁移链')
})

test('④ 多语言:静态包 en / zh-TW 都要有「其他意见」', () => {
  assert.match(EN, /'其他意见': 'Other Comments'/, 'en.js 缺「其他意见」译名')
  assert.match(TW, /'其他意见': '其他意見'/, 'zh-TW.js 缺「其他意见」译名')
})
