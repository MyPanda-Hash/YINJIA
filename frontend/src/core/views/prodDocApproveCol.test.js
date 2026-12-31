/**
 * 产品文件列表「批准」按钮：独立成列放在表格最右 + 权限两个面板都认（2026-12-01）。
 *
 * 【用户口径】
 *  · 「这个批准功能现在只有管理员才能看到，而且组织架构的权限配置里面找不到对应的配置的按钮」
 *    —— 实测：矩阵里「规格书批准」列挂在**规格书**(RD_SPEC_DOC)行，用户在**产品文件列表**
 *    (RD_PROD_DOCLIST)行找/勾，只认前者时勾了也不生效。
 *  · 「把这个批准按钮挪到最后边」—— 新增最右一列「批准」，不再挤在「状态」格里。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prodDocHeaders } from '../prod/prodDocSearch.js'

const vue = readFileSync(new URL('./ProdDocListSheet.vue', import.meta.url), 'utf8')
const px = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/PxController.java', import.meta.url), 'utf8')

test('「批准」是表格最右一列，且按钮不在「状态」格里', () => {
  // 表头：受控日期之后紧跟「批准」列
  assert.equal(prodDocHeaders([], x => x).at(-1).label, '受控日期')
  assert.match(vue, /<th v-for="h in headers"[\s\S]*?<\/th>\s*<!--[\s\S]*?-->\s*<th class="pds-c-approve">{{ tt\('批准'\) }}<\/th>/,
    '表头必须在「受控日期」之后新增「批准」列')
  // 行体：批准格在「受控日期」格之后
  assert.match(vue, /pds-c-date">{{ row\['受控日期'\] \|\| '' }}<\/td>[\s\S]{0,600}class="pds-c-approve"/,
    '批准格必须排在「受控日期」之后（行末）')
  // 状态格只留状态徽标：不得再出现批准按钮/落款
  const statusCell = vue.match(/class="pds-c-status pds-c-jump"[\s\S]*?<\/td>/)
  assert.ok(statusCell, '找不到状态格')
  assert.doesNotMatch(statusCell[0], /pds-approve|pds-approved/, '状态格里不应再有批准按钮（已挪到最右列）')
})

test('触发条件：全部文件都开发完毕才出按钮（不是单个规格书）', () => {
  const cell = vue.match(/<td class="pds-c-approve">[\s\S]*?<\/td>/)
  assert.ok(cell, '找不到批准格')
  assert.match(cell[0], /canApprove\(\) && allDeveloped\(row\)/, '按钮必须挂在"全部文件开发完毕"上')
  assert.doesNotMatch(cell[0], /statusOf\(row, specCol\.panelCode\) === '开发完毕'/,
    '不能只看规格书一列的状态（用户口径：4 个文件都完成才批准）')
  const fn = vue.match(/function allDeveloped\(row\)[\s\S]*?\n\}/)
  assert.ok(fn, '缺 allDeveloped')
  assert.match(fn[0], /every\(/, '必须对全部文件列求 every')
})

test('批准 → 受控：同一句 UPDATE 写 受控标记，前端回填「是否受控/受控日期」', () => {
  const dev = readFileSync(
    new URL('../../../../backend/src/main/java/com/yinjia/mes/service/DevTaskService.java', import.meta.url), 'utf8')
  const fn = dev.match(/public Map<String, Object> specApprove\(String docNo\)[\s\S]*?\n    \}/)
  assert.ok(fn, '找不到 specApprove')
  assert.match(fn[0], /备用1 = N'是'/, '批准后必须置「是否受控=是」（备用1）')
  assert.match(fn[0], /备用2 = CONVERT\(nvarchar\(20\), GETDATE\(\), 120\)/,
    '受控日期（备用2）必须与批准同一时间源（GETDATE），否则两列对不上')
  // 前端拿返回值就地刷新那两列
  assert.match(vue, /row\['是否受控'\] = '是'/, '前端要回填是否受控')
  assert.match(vue, /row\['受控日期'\] = ctl/, '前端要回填受控日期')
})

test('权限：规格书 与 产品文件列表 两个面板认同一词（specapprove）', () => {
  const fn = vue.match(/function canApprove\(\)[\s\S]*?\n\}/)
  assert.ok(fn, '找不到 canApprove')
  assert.match(fn[0], /RD_SPEC_DOC/, '要认规格书面板的 specapprove')
  assert.match(fn[0], /RD_PROD_DOCLIST/, '也要认产品文件列表面板的 specapprove（用户就在这行配）')
  // 后端同源放宽
  assert.match(px, /hasAnyPerm\("RD_SPEC_DOC", "specapprove"\)[\s\S]{0,200}hasAnyPerm\("RD_PROD_DOCLIST", "specapprove"\)/,
    'PxController.specApprove 必须两个面板都检查')
})
