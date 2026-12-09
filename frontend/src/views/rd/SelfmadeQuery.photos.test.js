/**
 * 守卫:自制料「制程记录查询」= 只有 流程卡 / 配料表 两格附件,但手机拍的那两面要**并进**这两格。
 *
 * 用户口径(2026-12-04,原话):
 *   「正面图片就是对应流程卡,反面就是对应配料表,不用额外增加」
 *
 * 背景:现场报障「这个拍照我手机已经拍了,为什么数据这里看不到」——
 * 实测 8 张照片都在(`rd_selfmade_detail.正面照片/反面照片` + `yj_attachment` 锚点
 * `正面照片-<行id>` / `反面照片-<行id>`),只是这张查询页当时只画 流程卡/配料表 两列。
 * 第一版加了「正面照片/反面照片」两列,用户明确不用加列 ⇒ 改成**并进那两格**。
 *
 * 钉住三件事:
 *   ① 前端永远只有两格(ATT_COLS = 流程卡 / 配料表),共用一段模板,导出也只有这两列;
 *   ② 合并列索引跟着列序走(主批次 | 子批次 | 数量 | 流程卡 | 配料表 | 异常 | 录入人 | 材料名 | 录入日期 | 二维码);
 *   ③ 后端:附件候选池认 正面照片-/反面照片- 两个锚点,并把它们**并进** 流程卡附件 / 配料表附件
 *     (不再返回 正面照片附件 / 反面照片附件 这两个键)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const vue = readFileSync(join(here, 'SelfmadeQuery.vue'), 'utf8')
const java = readFileSync(
  join(here, '../../../../backend/src/main/java/com/yinjia/mes/service/QueryService.java'), 'utf8')

test('制程记录查询:只有 流程卡 / 配料表 两格(不开正反面列),两格共用一段模板', () => {
  assert.match(vue, /const ATT_COLS = \[\{ key: '流程卡' \}, \{ key: '配料表' \}\]/,
    'ATT_COLS 只能有两格(用户口径:不用额外增加)')
  assert.equal((vue.match(/<el-table-column v-for="c in ATT_COLS"/g) || []).length, 1,
    '两格由同一段模板渲染(禁止各写一套)')
  assert.match(vue, /attachList\(row, c\.key\)/, '附件清单按列 key 取')
  // 不许再出现「正面照片 / 反面照片」两列
  assert.doesNotMatch(vue, /<el-table-column[^>]*tt\('正面照片'\)/, '不许开「正面照片」列')
  assert.doesNotMatch(vue, /<el-table-column[^>]*tt\('反面照片'\)/, '不许开「反面照片」列')
})

test('制程记录查询:导出 Excel 也只带这两格(正反面已并进流程卡/配料表)', () => {
  const aoa = vue.match(/const aoa = \[\[[\s\S]*?\]\]/)[0]
  assert.match(aoa, /tt\('流程卡'\)/, '表头要有流程卡')
  assert.match(aoa, /tt\('配料表'\)/, '表头要有配料表')
  assert.doesNotMatch(aoa, /正面照片|反面照片/, '导出不许再多两列')
  assert.match(vue, /fileNamesOf\(r, '流程卡'\)/)
  assert.match(vue, /fileNamesOf\(r, '配料表'\)/)
})

test('制程记录查询:合并列索引跟着列序走', () => {
  // 列序 = 0 主批次 | 1 子批次 | 2 数量 | 3 流程卡 | 4 配料表 | 5 异常情况描述 | 6 录入人 | 7 材料名 | 8 录入日期 | 9 二维码
  assert.match(vue, /const MERGE_COLS = \[0, 6, 7, 9\]/, '合并列 = 主批次 / 录入人 / 材料名 / 二维码')
})

test('后端:附件候选池认 正面照片-/反面照片-,并并进 流程卡附件 / 配料表附件', () => {
  assert.match(java, /N'正面照片-' \+ CAST\(d\.id AS varchar\(20\)\)/, '候选池要认 正面照片-<行id>')
  assert.match(java, /N'反面照片-' \+ CAST\(d\.id AS varchar\(20\)\)/, '候选池要认 反面照片-<行id>')
  // 并进两格:mergeSelfmadeFiles(流程卡/配料表 的 pick, 正面照片/反面照片 的 pick)
  assert.match(java, /row\.put\("流程卡附件", mergeSelfmadeFiles\(\s*pickSelfmadeFiles\(files, "流程卡"/,
    '流程卡附件 = 电脑端上传 ∪ 手机拍的正面')
  assert.match(java, /row\.put\("配料表附件", mergeSelfmadeFiles\(\s*pickSelfmadeFiles\(files, "配料表"/,
    '配料表附件 = 电脑端上传 ∪ 手机拍的反面')
  assert.match(java, /pickSelfmadeFiles\(files, "正面照片"/, '流程卡那一格要并 正面照片 锚点')
  assert.match(java, /pickSelfmadeFiles\(files, "反面照片"/, '配料表那一格要并 反面照片 锚点')
  // 不再返回这两份清单(前端已没有对应列)
  assert.doesNotMatch(java, /row\.put\("正面照片附件"/, '不该再返回 正面照片附件')
  assert.doesNotMatch(java, /row\.put\("反面照片附件"/, '不该再返回 反面照片附件')
})
