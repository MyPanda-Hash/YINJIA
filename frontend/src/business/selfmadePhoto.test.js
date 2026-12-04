/**
 * selfmadePhoto.test.js — 自制料「子批次正反两面按顺序拍照」的口径单测(2026-12-05)
 *
 * 钉住四件事(这几条错了现场就是漏拍 / 拍错行 / 重拍跑到别的件上):
 *  ① 附件锚点 = `正面照片-<行id>` / `反面照片-<行id>`(与实验室记录页 `手机照片-<行id>` 同一套);
 *  ② 顺序:先正面、后反面,两面都有才算这件完成,然后才轮到下一件;
 *  ③ 「拍下一件」从当前件之后找,末了再回头找被清空重拍的那件;
 *  ④ 进度与列表状态文案。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FACES, hasPhoto, photoNames, anchorOf, rowProgress, photoProgress, nextPhotoTask, missingFaces, docPhotoState,
  docShootable,
} from './selfmadePhoto.js'

const row = (id, front = '', back = '') => ({ 行id: id, 序号: String(id), 正面照片: front, 反面照片: back })

test('锚点:面 + 行 id,没有行 id 就没有锚点', () => {
  assert.equal(anchorOf('front', 12), '正面照片-12')
  assert.equal(anchorOf('back', 12), '反面照片-12')
  assert.equal(anchorOf('front', 0), '')
  assert.equal(anchorOf('front', null), '')
  assert.equal(anchorOf('nope', 12), '')
  assert.deepEqual(FACES.map((f) => f.field), ['正面照片', '反面照片'], '先正后反')
})

test('照片判定:有空串/只有顿号都不算拍过', () => {
  assert.equal(hasPhoto(row(1, 'a.jpg'), 'front'), true)
  assert.equal(hasPhoto(row(1, '  '), 'front'), false)
  assert.equal(hasPhoto(row(1, '', ''), 'back'), false)
  assert.deepEqual(photoNames({ 正面照片: 'a.jpg、b.jpg' }, 'front'), ['a.jpg', 'b.jpg'])
  assert.deepEqual(photoNames({}, 'front'), [])
})

test('顺序:先正后反,拍完这件才下一件', () => {
  const rows = [row(1), row(2), row(3)]

  let task = nextPhotoTask(rows)
  assert.equal(task.rowIndex, 0)
  assert.equal(task.face, 'front')
  assert.equal(task.faceLabel, '正面')
  assert.equal(task.anchor, '正面照片-1')

  // 只拍了正面 ⇒ 还是这一件,轮到反面
  rows[0].正面照片 = 'a.jpg'
  task = nextPhotoTask(rows)
  assert.equal(task.rowIndex, 0)
  assert.equal(task.face, 'back')
  assert.equal(task.anchor, '反面照片-1')

  // 两面都有 ⇒ 下一件
  rows[0].反面照片 = 'b.jpg'
  task = nextPhotoTask(rows)
  assert.equal(task.rowIndex, 1)
  assert.equal(task.face, 'front')

  // 全部拍完 ⇒ null
  rows[1].正面照片 = 'c.jpg'; rows[1].反面照片 = 'd.jpg'
  rows[2].正面照片 = 'e.jpg'; rows[2].反面照片 = 'f.jpg'
  assert.equal(nextPhotoTask(rows), null)
})

test('「拍下一件」从当前件之后找,末了回头找被清空重拍的件', () => {
  const rows = [row(1), row(2), row(3)]
  // 第 1 件已拍完,从第 2 件往后找 ⇒ 第 2 件(index 1)
  rows[0].正面照片 = 'a'; rows[0].反面照片 = 'b'
  let task = nextPhotoTask(rows, 1)
  assert.equal(task.rowIndex, 1)

  // 后面的件都拍完了、前面那件被清空重拍 ⇒ 回头找到第 1 件(index 0)
  rows[1].正面照片 = 'c'; rows[1].反面照片 = 'd'
  rows[2].正面照片 = 'e'; rows[2].反面照片 = 'f'
  assert.equal(nextPhotoTask(rows, 1), null, '全拍完就该是 null')
  rows[0].反面照片 = ''   // 重拍第 1 件的反面
  task = nextPhotoTask(rows, 1)
  assert.equal(task.rowIndex, 0, '后面的都拍完了,回头补拍前面那件')
  assert.equal(task.face, 'back')

  // from 越界按"最后一行"算(不抛错,也不会算出 undefined)
  assert.equal(nextPhotoTask(rows, 99).rowIndex, 0)
})

test('进度与列表状态', () => {
  const rows = [
    row(1, 'a', 'b'),        // 完成
    row(2, 'c', ''),         // 只正面
    row(3, '', ''),          // 都没拍
  ]
  const p = photoProgress(rows)
  assert.equal(p.total, 3)
  assert.equal(p.done, 1)
  assert.equal(p.front, 2)
  assert.equal(p.back, 1)
  assert.equal(p.shot, 3)
  assert.equal(p.percent, 33)
  assert.deepEqual(photoProgress([]), { total: 0, done: 0, front: 0, back: 0, shot: 0, percent: 0 })

  assert.deepEqual(missingFaces(row(9, 'a', '')), ['back'])
  assert.deepEqual(missingFaces(row(9, 'a', 'b')), [])

  assert.deepEqual(rowProgress(row(9, 'a', 'b')), { front: true, back: true, done: true })

  assert.equal(docPhotoState({ 行数: 3, 完成行数: 3 }).text, '已拍完')
  assert.equal(docPhotoState({ 行数: 3, 完成行数: 1 }).text, '待拍照')
  assert.equal(docPhotoState({ 行数: 0, 完成行数: 0 }).text, '无子批次')
  assert.equal(docPhotoState({ 行数: 3, 完成行数: 3 }).complete, true)
})

/**
 * 2026-12-07 用户报「自制料拍照,怎么有这么多空数据,实际我看服务器只有两个未拍摄的」。
 * 钉住:列表卡片能不能拍,只看有没有子批次行;行数为 0 时说清楚该回电脑端做什么。
 */
test('列表卡片:只有子批次行 > 0 才拍得了;空壳 / 没录子批次分开说', () => {
  // 正常录入的单(有子批次)—— 哪怕一张都没拍,也是"能拍"
  assert.deepEqual(docShootable({ 行数: 2, 材料名: 'X14', 主批次: 'P1' }), { canShoot: true, tone: 'ok', text: '' })

  // 头填了、明细空:点进去确实没东西可拍 ⇒ 提示回电脑端补子批次
  assert.deepEqual(docShootable({ 行数: 0, 材料名: 'X14', 主批次: 'P1' }),
    { canShoot: false, tone: 'warn', text: '没录子批次' })
  assert.equal(docShootable({ 行数: 0, 材料名: '', 主批次: 'P1' }).tone, 'warn')

  // 连材料名/主批次都空 = 电脑端「新增」只建了空壳(截图里 19 条的形态)
  assert.deepEqual(docShootable({ 行数: 0, 材料名: '—', 主批次: '—' }).canShoot, false)
  assert.equal(docShootable({ 行数: 0, 材料名: '—', 主批次: '—' }).tone, 'blank')
  assert.equal(docShootable({}).tone, 'blank', '缺字段也按空壳处理,不能抛')
  assert.equal(docShootable(null).canShoot, false)
})
