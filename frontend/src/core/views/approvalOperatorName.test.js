import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const vue = readFileSync(fileURLToPath(new URL('./ApprovalHistoryDialog.vue', import.meta.url)), 'utf8')
const svc = readFileSync(fileURLToPath(new URL('../../../../backend/src/main/java/com/yinjia/mes/service/ButtonService.java', import.meta.url)), 'utf8')

/**
 * 2026-12-12 用户报障：「填写人是李梓维，为什么审批情况显示 lily」。
 *   operator 存的是**登录账号**（Lily 的真实姓名是张莉）⇒ 弹窗改显示「姓名（账号）」。
 */
test('① 后端：留痕查询带出真实姓名（LEFT JOIN yj_user，取不到不丢行）', () => {
  const at = svc.indexOf('public List<Map<String, Object>> queryApprovalHistory')
  assert.ok(at > 0, '缺 queryApprovalHistory')
  // 规格与 BOM 独立审批增加了查询范围的判断，按方法边界查完整映射，避免固定字符窗口截断。
  const end = svc.indexOf('\n    }', at)
  assert.ok(end > at, '缺 queryApprovalHistory 方法结尾')
  const body = svc.slice(at, end)
  assert.ok(body.includes('LEFT JOIN yj_user u ON u.username = a.operator'), '要关联 yj_user 取姓名')
  assert.ok(body.includes('AS operator_name'), '要带出 operator_name')
  assert.ok(body.includes('m.put("operatorName", rs.getString("operator_name"))'), '真实姓名要下发给前端')
  assert.ok(body.includes('m.put("operator", rs.getString("operator"))'), '账号也要保留')
})

test('② 前端：操作人显示「姓名（账号）」，缺名退回账号', () => {
  assert.ok(vue.includes('function operatorText(row)'), '缺 operatorText')
  assert.match(vue, /\{\{\s*operatorText\(row\)\s*\}\}/, '列没用 operatorText')
  assert.ok(vue.includes("name + '（' + acc + '）'"), '要拼成 姓名（账号）')
  assert.ok(vue.includes('if (!name) return acc'), '取不到姓名要退回账号')
  assert.ok(!vue.includes('<el-table-column label="操作人" prop="operator"'), '不能再直接渲染账号')
})
