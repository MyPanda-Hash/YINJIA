/**
 * changeDeptRows.test.js —— 产品变更申请单「会签人 → 部门评审行」的钉子
 *
 * 用户口径（2026-12-02 第 5 条）：「根据会签人带入各个部门行」。
 *
 * 这里钉三件最容易翻车的事（纯函数，跑得了就没有"界面看着对、保存全空"的余地）：
 *   ① 账号 → 部门行只走 `yj_user.dept_id → yj_change_dept` 的映射，**按纸面顺序**、多人合并去重；
 *      admin / 没配部门的账号得空数组，不能凭空造行；
 *   ② 重建行时**已填内容必须原样保留**（意见/签字/日期/id 都不能丢），缺的补空行、多的移除；
 *   ③ 被移除但**已有内容**的行要能寄存回来（取消勾选又勾回来时内容不凭空消失）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CHANGE_DEPT_SECTION,
  deptRowsBySigners,
  parkRemovedRows,
  rebuildDeptRows,
  rowHasContent,
} from './changeDeptRows.js'

// ── 固定载荷:纸面部门顺序取自 yj_change_dept.sort（开发部10/成型工艺科20/组装车间30/销售部40/品质部50/计划组60/仓管部70）──
const PAYLOAD = {
  depts: ['开发部', '成型工艺科', '组装车间', '销售部', '品质部', '计划组', '仓管部'],
  users: [
    { username: 'admin', realName: '系统管理员', depts: [] },
    { username: 'cp', realName: '陈秀丽', depts: ['品质部'] },
    { username: 'Lily', realName: '张莉', depts: ['销售部'] },
    { username: 'xieqin', realName: '谢琴', depts: ['销售部'] },
    { username: 'cxy', realName: '崔晓云', depts: ['品质部'] },
    { username: 'zjl', realName: '冯总', depts: ['开发部'] },
    { username: 'user', realName: '屏幕演示', depts: [] },
  ],
}

// ── 一、账号 → 部门行 ──────────────────────────────────────────────────────
test('deptRowsBySigners:单账号取其所属部门；多账号按**纸面顺序**合并去重', () => {
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['cp']), ['品质部'])
  // 勾选顺序 品质部 → 开发部 → 销售部，输出仍按纸面 开发部 → 销售部 → 品质部
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['cp', 'zjl', 'Lily']), ['开发部', '销售部', '品质部'])
  // 两个账号同属销售部 ⇒ 只铺一行
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['Lily', 'xieqin']), ['销售部'])
  // 顿号分隔的账号串（库里的存储格式）同样认
  assert.deepEqual(deptRowsBySigners(PAYLOAD, 'cp、zjl'), ['开发部', '品质部'])
})

test('deptRowsBySigners:admin / 无部门账号 / 查无此账号 ⇒ 空数组（绝不造行）', () => {
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['admin']), [])
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['user']), [])
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['no-such-user']), [])
  // 混选:人事账号有部门的照铺，admin 不多铺一行
  assert.deepEqual(deptRowsBySigners(PAYLOAD, ['admin', 'cp']), ['品质部'])
  // 没选人 ⇒ 空数组（组件据此"什么都不做"，见下一条测试）
  assert.deepEqual(deptRowsBySigners(PAYLOAD, []), [])
})

test('deptRowsBySigners:接口没回来（payload 缺失）⇒ 空数组，组件不得据此清行', () => {
  // 组件侧的判据是"payload 未就绪 ⇒ 不重建"，纯函数只负责给空；两者配合才不丢用户已填内容
  assert.deepEqual(deptRowsBySigners(null, ['cp']), [])
  assert.deepEqual(deptRowsBySigners({}, ['cp']), [])
  // 映射表全空（depts 未配）时退回"账号自己带的部门"
  assert.deepEqual(deptRowsBySigners({ users: PAYLOAD.users }, ['cp']), ['品质部'])
})

// ── 二、重建行 ────────────────────────────────────────────────────────────
const row = (dept, extra = {}) => ({ 表区: CHANGE_DEPT_SECTION, 部门: dept, ...extra })

test('rebuildDeptRows:保留已填内容、补缺、移除不再属于所选会签人的行', () => {
  const items = [
    row('开发部', { id: 101, 变更后内容: '开发部意见' }),
    row('成型工艺科', { id: 102, 变更后内容: '成型意见' }),
    row('品质部', { id: 103, 变更后内容: '品质意见', 签字: '崔晓云', 日期: '2026-12-02' }),
    row('仓管部', { id: 104, 变更后内容: '仓管意见' }),
  ]
  // 目标清单来自 deptRowsBySigners ⇒ 已是纸面顺序（销售部 40 在 品质部 50 前）
  const r = rebuildDeptRows(items, ['销售部', '品质部'])
  // 输出顺序 = 目标部门顺序（不按来源行的先后、也不按勾选顺序）
  const got = r.items.map((x) => x.部门)
  assert.deepEqual(got, ['销售部', '品质部'])
  // 品质部那一行是**同一个对象**：id / 意见 / 签字 / 日期一字不动
  const q = r.items.find((x) => x.部门 === '品质部')
  assert.equal(q.id, 103)
  assert.equal(q.变更后内容, '品质意见')
  assert.equal(q.签字, '崔晓云')
  assert.equal(q.日期, '2026-12-02')
  // 销售部是补出来的空行（只带 表区 + 部门）
  const s = r.items.find((x) => x.部门 === '销售部')
  assert.deepEqual(s, { 表区: CHANGE_DEPT_SECTION, 部门: '销售部' })
  // 记账：补了谁、移了谁、留了谁
  assert.deepEqual(r.added, ['销售部'])
  assert.deepEqual(r.removed.sort(), ['仓管部', '开发部', '成型工艺科'].sort())
  assert.deepEqual(r.kept, ['品质部'])
  assert.equal(r.removedRows.length, 3, '被移除的行要交回调用方（可能还要寄存内容）')
})

test('rebuildDeptRows:同一部门的历史重复行只留第一行（纸上不能两条同部门）', () => {
  const items = [row('品质部', { id: 1, 变更后内容: '先填的' }), row('品质部', { id: 2, 变更后内容: '后填的' })]
  const r = rebuildDeptRows(items, ['品质部'])
  assert.equal(r.items.length, 1)
  assert.equal(r.items[0].id, 1, '保留第一条（与 ORDER BY id 的"第一行"同口径）')
  assert.equal(r.items[0].变更后内容, '先填的')
})

test('rebuildDeptRows:别的表区的行原样保留、相对次序不变，部门行插在原来的位置', () => {
  const items = [
    { 表区: '其它表', 部门: '', 变更后内容: '前' },
    row('开发部', { id: 7 }),
    row('品质部', { id: 8 }),
    { 表区: '其它表', 部门: '', 变更后内容: '后' },
  ]
  const r = rebuildDeptRows(items, ['品质部'])
  assert.deepEqual(r.items.map((x) => x.变更后内容 || x.部门), ['前', '品质部', '后'])
  assert.equal(r.items[0].表区, '其它表')
  assert.equal(r.items[2].表区, '其它表')
})

test('rebuildDeptRows:空清单 + 空目标 ⇒ 不动别的行（避免接口未就绪时清空）', () => {
  const items = [row('开发部', { id: 1, 变更后内容: 'x' })]
  // 目标为空 = 明确要"一行都不铺"（调用方只在真的没有会签人时才这么传）
  assert.deepEqual(rebuildDeptRows(items, []).items, [])
  // 目标为空且本来就没有部门行 ⇒ 原样返回
  const other = [{ 表区: '其它表', 变更后内容: 'keep' }]
  assert.deepEqual(rebuildDeptRows(other, []).items, other)
})

test('rebuildDeptRows:没写部门名的脏行留在原位，不因重建被吞掉', () => {
  const items = [row('', { id: 5, 变更后内容: '没部门的行' }), row('品质部', { id: 6 })]
  const r = rebuildDeptRows(items, ['品质部'])
  const dirty = r.items.find((x) => x.id === 5)
  assert.ok(dirty, '部门为空的脏行必须保留（删了就是丢数据）')
  assert.deepEqual(r.removed, [])
})

// ── 三、寄存与取回 ────────────────────────────────────────────────────────
test('rowHasContent:只有 表区/部门/id 的空行不算有内容', () => {
  assert.equal(rowHasContent(row('品质部', { id: 9 })), false)
  assert.equal(rowHasContent(row('品质部', { 变更后内容: '  ' })), false)
  assert.equal(rowHasContent(row('品质部', { 变更后内容: '有意见' })), true)
  assert.equal(rowHasContent(row('品质部', { 备注: '备注' })), true)
  assert.equal(rowHasContent(row('品质部', { 签字: '崔晓云' })), true)
  assert.equal(rowHasContent(null), false)
})

test('parkRemovedRows + rebuildDeptRows:取消勾选又勾回来，已填内容原样回来', () => {
  const items = [row('品质部', { id: 11, 变更后内容: '品质部已填的意见', 签字: '崔晓云' })]
  // ① 会签人改成只有销售部 ⇒ 品质部行被移除，且有内容 ⇒ 寄存
  const first = rebuildDeptRows(items, ['销售部'])
  assert.deepEqual(first.removed, ['品质部'])
  const parked = parkRemovedRows(null, first.removedRows)
  assert.equal(parked.size, 1, '有内容的行才寄存')
  // ② 再把品质部勾回来 ⇒ 取回寄存行，内容还在
  const second = rebuildDeptRows(first.items, ['品质部', '销售部'], { parked })
  const q = second.items.find((x) => x.部门 === '品质部')
  assert.equal(q?.id, 11)
  assert.equal(q?.变更后内容, '品质部已填的意见')
  assert.equal(q?.签字, '崔晓云')
  assert.deepEqual(second.added, [], '寄存回来的部门不算"补空行"')
})

test('parkRemovedRows:空行不寄存（补回来本来就是空行，不必占内存）', () => {
  const parked = parkRemovedRows(new Map(), [row('开发部', { id: 3 })])
  assert.equal(parked.size, 0)
  // 传 null 也能用（返回新 Map）
  assert.equal(parkRemovedRows(null, []).size, 0)
})
