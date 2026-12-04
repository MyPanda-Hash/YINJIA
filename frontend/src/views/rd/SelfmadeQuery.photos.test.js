/**
 * 守卫:自制料「制程记录查询」必须把**手机拍的正/反面照片**也画出来(2026-12-04 用户报障)。
 *
 * 现场原话:「这个拍照我手机已经拍了,为什么数据这里看不到」——
 * 实测 8 张照片都在(`rd_selfmade_detail.正面照片/反面照片` + `yj_attachment` 锚点
 * `正面照片-<行id>` / `反面照片-<行id>`),只是这张查询页当时只画 流程卡/配料表 两列。
 *
 * 这里钉住三件事,任何一处丢了都会回到"拍了看不见":
 *   ① 前端:四个附件格共用一段模板(ATT_COLS 含 正面照片/反面照片),导出也带上这两列;
 *   ② 合并列索引跟着列序走(主批次 | 子批次 | 4 个附件格 | 异常 | 录入人 | 材料名 | 录入日期 | 二维码);
 *   ③ 后端:`selfmadeRows` 选出这两列,并在附件候选池里认这两个锚点前缀。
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

test('制程记录查询:四个附件格(流程卡/配料表/正面照片/反面照片)共用一段模板', () => {
  assert.match(vue, /const ATT_COLS = \[\{ key: '流程卡' \}, \{ key: '配料表' \}, \{ key: '正面照片' \}, \{ key: '反面照片' \}\]/,
    'ATT_COLS 必须按列序登记四个附件字段(手机拍的就是后两个)')
  assert.match(vue, /<el-table-column v-for="c in ATT_COLS"/, '四个格子由同一段模板渲染(禁止各写一套)')
  assert.match(vue, /attachList\(row, c\.key\)/, '附件清单按列 key 取,不是写死的流程卡')
  // 只剩一段模板:不允许再出现写死 '流程卡' 的独立 el-table-column 块
  assert.equal((vue.match(/<el-table-column :label="tt\('流程卡'\)"/g) || []).length, 0,
    '别再单独写一段流程卡列(会和 v-for 那套分叉)')
})

test('制程记录查询:导出 Excel 也带正面照片/反面照片', () => {
  assert.match(vue, /const aoa = \[\[.*tt\('正面照片'\).*tt\('反面照片'\).*\]\]/s, '表头要有这两列')
  assert.match(vue, /fileNamesOf\(r, '正面照片'\)/, '导出取值走同一个 fileNamesOf')
  assert.match(vue, /fileNamesOf\(r, '反面照片'\)/, '导出取值走同一个 fileNamesOf')
})

test('制程记录查询:合并列索引跟着列序走', () => {
  // 列序 = 0 主批次 | 1 子批次 | 2 流程卡 | 3 配料表 | 4 正面照片 | 5 反面照片
  //        | 6 异常情况描述 | 7 录入人 | 8 材料名 | 9 录入日期 | 10 二维码
  assert.match(vue, /const MERGE_COLS = \[0, 7, 8, 10\]/, '合并列 = 主批次 / 录入人 / 材料名 / 二维码')
})

test('后端 selfmadeRows:选出 正面照片/反面照片 并解析这两个锚点', () => {
  assert.match(java, /AS 正面照片, /, 'SQL 要选出 正面照片')
  assert.match(java, /AS 反面照片, /, 'SQL 要选出 反面照片')
  assert.match(java, /row\.put\("正面照片", rs\.getString\("正面照片"\)\)/, '行值要带给前端')
  assert.match(java, /row\.put\("反面照片", rs\.getString\("反面照片"\)\)/, '行值要带给前端')
  assert.match(java, /N'正面照片-' \+ CAST\(d\.id AS varchar\(20\)\)/, '附件候选池要认 正面照片-<行id>')
  assert.match(java, /N'反面照片-' \+ CAST\(d\.id AS varchar\(20\)\)/, '附件候选池要认 反面照片-<行id>')
  assert.match(java, /row\.put\("正面照片附件"/, '返回清单键名 = 前端 attachList(row, \'正面照片\')')
  assert.match(java, /row\.put\("反面照片附件"/, '返回清单键名 = 前端 attachList(row, \'反面照片\')')
})
