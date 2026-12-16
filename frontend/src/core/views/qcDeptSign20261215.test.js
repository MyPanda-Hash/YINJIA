/**
 * qcDeptSign20261215.test.js —— 质量单据「部门会签 签名/年月日」可填的回归钉子(2026-12-15)
 *
 * 【用户原话】「试产申请单(姓名,年月日填写不了),查看其他单据是否有这个问题。」
 *
 * 【根因】DocSheet 的 dept 行默认分支把「签名 / 年 月 日」渲染成纯印刷文本,
 *   QC_SCP / QC_JJF / QC_BHC(含展开继承的 QC_BHCP)/ QC_BHZ 的 dept 子区又都没配 signKey/dateKey。
 *
 * 【钉住】① 四类(五张)单据的每个会签子区都有独立 signKey/dateKey;
 *   ② 渲染层真的按子区键渲染输入框/三段日期(不是只改配置);
 *   ③ 迁移里 28 个物理列 + 28 个 yj_field(editable=1/hidden=1)+ 译名 + 自检;
 *   ④ QC_BHCP 是独立头表 qc_bhc_cp,不能只加 qc_bhc 漏掉成品单。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qcSheetCfgs } from './docSheetConfigs.js'

const VUE = readFileSync(new URL('./DocSheet.vue', import.meta.url), 'utf8')
const SQL = readFileSync(new URL('../../../../tools/migrate-qc-dept-sign-20261215.sql', import.meta.url), 'utf8')
const MIG = readFileSync(new URL('../../../../tools/db-migrations.txt', import.meta.url), 'utf8')

/** 面板 → 会签子区 key → [签名列, 日期列] */
const EXPECT = {
  QC_SCP: {
    研发部意见: ['研发部签名', '研发部日期'],
    产品开发部意见: ['产品开发部签名', '产品开发部日期'],
    品质部意见: ['品质部签名', '品质部日期'],
  },
  QC_JJF: {
    产品开发部性能意见: ['产品开发部性能签名', '产品开发部性能日期'],
    产品开发部工艺意见: ['产品开发部工艺签名', '产品开发部工艺日期'],
    品质部意见: ['品质部签名', '品质部日期'],
  },
  QC_BHC: {
    产品开发部性能意见: ['产品开发部性能签名', '产品开发部性能日期'],
    产品开发部工艺意见: ['产品开发部工艺签名', '产品开发部工艺日期'],
    销售部意见: ['销售部签名', '销售部日期'],
  },
  QC_BHZ: {
    研发部意见: ['研发部签名', '研发部日期'],
    产品开发部意见: ['产品开发部签名', '产品开发部日期'],
  },
}

/** 面板 → 当前头表名(QC_BHCP 是独立表 qc_bhc_cp,别漏) */
const PANEL_TABLE = {
  QC_SCP: 'qc_scp',
  QC_JJF: 'qc_jjf',
  QC_BHC: 'qc_bhc',
  QC_BHCP: 'qc_bhc_cp',
  QC_BHZ: 'qc_bhz',
}

function deptSubsOf(code) {
  return (qcSheetCfgs[code].rows || [])
    .filter((r) => r.kind === 'dept')
    .flatMap((r) => (r.subs || []).map((sub) => ({ dept: r.label, sub })))
}

test('① 所有会签子区都有独立签名/日期键(QC_SCP/QC_JJF/QC_BHC/QC_BHCP/QC_BHZ)', () => {
  for (const [code, map] of Object.entries(EXPECT)) {
    const subs = deptSubsOf(code)
    for (const [key, [signKey, dateKey]] of Object.entries(map)) {
      const hit = subs.find(({ sub }) => sub.key === key)
      assert.ok(hit, `${code} 缺少会签子区「${key}」`)
      assert.equal(hit.sub.signKey, signKey, `${code}「${key}」signKey 应为 ${signKey}`)
      assert.equal(hit.sub.dateKey, dateKey, `${code}「${key}」dateKey 应为 ${dateKey}`)
    }
  }
  // QC_BHCP 是展开继承 QC_BHC 的配置:确认它确实拿到了同一套键
  const bhcp = deptSubsOf('QC_BHCP').filter(({ sub }) => sub.key === '销售部意见')[0]
  assert.ok(bhcp && bhcp.sub.signKey === '销售部签名' && bhcp.sub.dateKey === '销售部日期',
    'QC_BHCP 必须继承 QC_BHC 的销售部签名/日期配置')
})

test('② DocSheet 渲染层真的按子区键渲染可填控件(不是只改配置)', () => {
  assert.match(VUE, /function deptSignKey\(row, sub\)/, '缺 deptSignKey(row, sub)')
  assert.match(VUE, /function deptDateKey\(row, sub\)/, '缺 deptDateKey(row, sub)')
  assert.match(VUE, /function deptSignLocked\(row, sub\)/, '缺部门签名只读判定')
  assert.match(VUE, /function deptDateLocked\(row, sub\)/, '缺部门日期只读判定')
  // 签名输入框绑定子区(或整行)键
  assert.match(VUE, /v-model="head\[deptSignKey\(row, sub\)\]"/, '部门会签签名必须绑定输入框')
  // 日期三段按 deptDateKey 渲染
  assert.match(VUE, /setDatePart\(deptDateKey\(row, sub\), 'y', v\)/, '部门会签日期必须可填(年)')
  assert.match(VUE, /setDatePart\(deptDateKey\(row, sub\), 'm', v\)/, '部门会签日期必须可填(月)')
  assert.match(VUE, /setDatePart\(deptDateKey\(row, sub\), 'd', v\)/, '部门会签日期必须可填(日)')
  // 字段级只读仍生效
  assert.match(VUE, /editable && !deptSignLocked\(row, sub\)/, '签名格必须认 yj_field 只读')
  assert.match(VUE, /editable && !deptDateLocked\(row, sub\)/, '日期格必须认 yj_field 只读')
  // 老的 deptSignBottom 分支(QC_TC_IN)仍保留,不能改坏
  assert.match(VUE, /v-if="config\.deptSignBottom" class="q-dept-signline"/, 'QC_TC_IN 的底部签名行不能丢')
})

test('③ 迁移:28 列 + 28 个 yj_field + en/zh-TW 译名 + 中文注明 + 自检', () => {
  const expectCols = []
  const expectFields = []
  for (const [code, map] of Object.entries(EXPECT)) {
    for (const cols of Object.values(map)) {
      expectCols.push([PANEL_TABLE[code], cols[0]], [PANEL_TABLE[code], cols[1]])
      expectFields.push([code, cols[0]], [code, cols[1]])
    }
  }
  // BHC 那套同时给 QC_BHCP(独立表 qc_bhc_cp)
  for (const cols of Object.values(EXPECT.QC_BHC)) {
    expectCols.push(['qc_bhc_cp', cols[0]], ['qc_bhc_cp', cols[1]])
    expectFields.push(['QC_BHCP', cols[0]], ['QC_BHCP', cols[1]])
  }
  assert.equal(expectCols.length, 28, '物理列夹具应为 28(6+6+4+6+6)')
  assert.equal(expectFields.length, 28, '字段夹具应为 28')

  for (const [tbl, col] of expectCols) {
    assert.match(SQL, new RegExp(`\\(N'${tbl}',\\s*N'${col}'`), `迁移 @cols 缺 ${tbl}.${col}`)
  }
  for (const [panel, col] of expectFields) {
    assert.match(SQL, new RegExp(`\\(N'${panel}',\\s*N'${col}'`), `迁移 @fields 缺 ${panel}.${col}`)
  }
  assert.match(SQL, /editable, required, hidden, visible\)[\s\S]{0,160}1, 0, 1, 1/, 'yj_field 必须 editable=1/hidden=1')
  assert.match(SQL, /UPDATE y\s+SET editable = 1, hidden = 1, visible = 1/, '复跑兜底校正必须存在')
  assert.match(SQL, /sp_addextendedproperty N'MS_Description'/, '新列必须有中文注明')
  assert.match(SQL, /N'en'[\s\S]*N'zh-TW'|N'zh-TW'[\s\S]*N'en'/, '新字段至少 en + zh-TW 译名')
  assert.match(SQL, /RAISERROR\(N'\[PASS\]/, '脚本必须带自检')
  assert.match(SQL, /RAISERROR\(N'\[FAIL\]/, '自检失败必须报错(不能静默)')
  assert.match(SQL, /IF COL_LENGTH\(N'dbo\.' \+ @t, @c\) IS NULL/, '加列必须判空(幂等)')
  assert.match(SQL, /WHERE NOT EXISTS \(SELECT 1 FROM yj_field/, '字段登记必须判重')
  assert.ok(MIG.includes('migrate-qc-dept-sign-20261215.sql'), '迁移必须登记进 tools/db-migrations.txt')
})
