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
  docShootable, docComplete, listGroupOf, groupDocs, isSavedDoc,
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

/**
 * 2026-12-08 用户口径:「这里不要叫正反叫流程卡和配料表」。
 * 只改**称呼**,不改数据键 —— 锚点/照片列必须还是 正面照片 / 反面照片,否则存量照片全部失联。
 */
test('两面的称呼改成 流程卡 / 配料表,但数据键不动', () => {
  assert.deepEqual(FACES.map((f) => f.label), ['流程卡', '配料表'])
  assert.deepEqual(FACES.map((f) => f.short), ['流', '配'])
  assert.deepEqual(FACES.map((f) => f.key), ['front', 'back'])
  assert.equal(anchorOf('front', 7), '正面照片-7', '流程卡面仍写 正面照片-<id>')
  assert.equal(anchorOf('back', 7), '反面照片-7', '配料表面仍写 反面照片-<id>')
  assert.equal(hasPhoto({ 正面照片: 'a.jpg' }, 'front'), true)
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
  assert.equal(task.faceLabel, '流程卡', '「正面」这一面现在叫「流程卡」')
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

/**
 * 2026-12-08 用户口径:「单据显示只显示已保存的单据(现在显示的垃圾单据太多了)」。
 * 钉住:点过保存 / 录过子批次 / 拍过照片 任一 ⇒ 保留;其余(只有单号、只有材料名)⇒ 不显示。
 */
test('只显示已保存的单据:点过保存 / 录过子批次 / 拍过照片,其余挡掉', () => {
  // ① 电脑端点过保存(saved='Y'),哪怕还没录子批次也保留
  assert.equal(isSavedDoc({ 单据编号: 'ZL-1', 行数: 0, 已保存: true }), true)
  // ② 录过子批次号(哪怕只是保存为草稿)—— 这是"电脑端录完整了"的样子
  assert.equal(isSavedDoc({ 单据编号: 'ZL-2', 行数: 3, 已填子批次行数: 3 }), true)
  // ③ 已经拍过照片:拍了一半、电脑端又没保存的单**不许**从列表消失
  assert.equal(isSavedDoc({ 单据编号: 'ZL-3', 行数: 2, 已拍数: 1, 已保存: false, 已填子批次行数: 0 }), true)
  // 只有材料名/主批次、一行子批次都没录 ⇒ 挡住(截图里那堆垃圾单)
  assert.equal(isSavedDoc({ 单据编号: 'ZL-4', 行数: 0, 材料名: 'HP-12', 主批次: '261104' }), false)
  // 有明细行但子批次号一行都没填 ⇒ 也挡(点进去拍不了)
  assert.equal(isSavedDoc({ 单据编号: 'ZL-5', 行数: 2, 已填子批次行数: 0, 已保存: false }), false)
  assert.equal(isSavedDoc(null), false)
})

/**
 * 2026-12-08 用户口径:「已拍照完成(照片数量完整)的在最下方多一行,也是可收缩可扩展的」。
 */
test('列表三段:没录子批次 / 待拍 / 已拍照完成(完整),已完成排最下方', () => {
  assert.equal(docComplete({ 行数: 3, 完成行数: 3 }), true)
  assert.equal(docComplete({ 行数: 3, 完成行数: 2 }), false)
  assert.equal(docComplete({ 行数: 0, 完成行数: 0 }), false, '0 件不算拍完')

  assert.equal(listGroupOf({ 行数: 0 }), 'noBatch')
  assert.equal(listGroupOf({ 行数: 2, 完成行数: 1 }), 'shoot')
  assert.equal(listGroupOf({ 行数: 2, 完成行数: 2 }), 'done')

  // 故意打乱顺序传进去:输出必须按 noBatch → shoot → done 归位
  const docs = [
    { 单据编号: 'D1', 行数: 2, 完成行数: 2 }, // done
    { 单据编号: 'S1', 行数: 3, 完成行数: 1 }, // shoot
    { 单据编号: 'N1', 行数: 0 },              // noBatch
    { 单据编号: 'S2', 行数: 4, 完成行数: 0 }, // shoot
  ]
  const g = groupDocs(docs)
  assert.deepEqual(g.rows.map((d) => d.单据编号), ['N1', 'S1', 'S2', 'D1'], '已完成的一定在最后')
  assert.deepEqual(g.sections.map((s) => s.key), ['noBatch', 'shoot', 'done'])
  assert.deepEqual(g.sections.map((s) => s.total), [1, 2, 1])
  // 段边界与打平行对齐(折叠段 from===to)
  assert.deepEqual(g.sections.map((s) => [s.from, s.to]), [[0, 1], [1, 3], [3, 4]])
  // ②「待拍照」段标题报的是件数进度;③ 报的是张数
  assert.equal(g.sections[1].done, 1)
  assert.equal(g.sections[2].done, 1, 'done 段按张数计 1')
  assert.equal(g.sections[2].complete, true)
})

test('列表三段:收起某段只去掉那一段的行,边界跟着收缩', () => {
  const docs = [
    { 单据编号: 'N1', 行数: 0 },
    { 单据编号: 'S1', 行数: 2, 完成行数: 1 },
    { 单据编号: 'D1', 行数: 2, 完成行数: 2 },
    { 单据编号: 'D2', 行数: 1, 完成行数: 1 },
  ]
  const all = groupDocs(docs)
  assert.deepEqual(all.rows.map((d) => d.单据编号), ['N1', 'S1', 'D1', 'D2'])

  // 默认收起「已拍照完成」(页面初始状态)
  const g = groupDocs(docs, { done: true })
  assert.deepEqual(g.rows.map((d) => d.单据编号), ['N1', 'S1'])
  assert.equal(g.sections[2].collapsed, true)
  assert.equal(g.sections[2].total, 2, '收起不影响条数显示')
  assert.deepEqual([g.sections[2].from, g.sections[2].to], [2, 2])

  // 收起中间那段:后面的段下标整体前移
  const g2 = groupDocs(docs, { shoot: true })
  assert.deepEqual(g2.rows.map((d) => d.单据编号), ['N1', 'D1', 'D2'])
  assert.deepEqual(g2.sections.map((s) => [s.from, s.to]), [[0, 1], [1, 1], [1, 3]])

  // 全收起 ⇒ 一行都没有,但三段标题仍在(条数照报)
  const g3 = groupDocs(docs, { noBatch: true, shoot: true, done: true })
  assert.deepEqual(g3.rows, [])
  assert.deepEqual(g3.sections.map((s) => s.total), [1, 1, 2])

  // 没有的单据段也要出现(条数 0),页面按条数决定要不要显示标题
  const g4 = groupDocs([{ 单据编号: 'D1', 行数: 1, 完成行数: 1 }])
  assert.deepEqual(g4.sections.map((s) => s.total), [0, 0, 1])
})

test('列表三段:keep 过滤(只留已保存)在分段之前生效', () => {
  const docs = [
    { 单据编号: 'JUNK', 行数: 0, 材料名: 'HP-12', 已保存: false },
    { 单据编号: 'OK', 行数: 2, 已填子批次行数: 2 },
  ]
  const g = groupDocs(docs, {}, isSavedDoc)
  assert.deepEqual(g.rows.map((d) => d.单据编号), ['OK'])
  assert.deepEqual(g.sections.map((s) => s.total), [0, 1, 0])
  assert.deepEqual(groupDocs(null).rows, [], '非数组不抛')
})

/**
 * 2026-12-08 用户口径:「每个展开应该是自己对应的,而不是合在一个大块里面」。
 * 页面按 `rows.slice(sec.from, sec.to)` 给每一段各自渲染一张卡 —— 这里钉住"切出来的就是这一段的单",
 * 收起某段只会让**它自己**切出空数组,别段的单不会被卷进去、也不会跑到别人的卡里。
 */
test('每段切出来的就是自己那几张单(收起只影响自己)', () => {
  const docs = [
    { 单据编号: 'D1', 行数: 2, 完成行数: 2 }, // done
    { 单据编号: 'S1', 行数: 3, 完成行数: 1 }, // shoot
    { 单据编号: 'N1', 行数: 0 },              // noBatch
    { 单据编号: 'S2', 行数: 4, 完成行数: 0 }, // shoot
    { 单据编号: 'D2', 行数: 1, 完成行数: 1 }, // done
  ]
  const sliceOf = (g, key) => {
    const s = g.sections.find((x) => x.key === key)
    return g.rows.slice(s.from, s.to).map((d) => d.单据编号)
  }

  // 全展开:每段只拿到自己的单,且三段合起来 = 全部单(不重不漏)
  const g = groupDocs(docs)
  assert.deepEqual(sliceOf(g, 'noBatch'), ['N1'])
  assert.deepEqual(sliceOf(g, 'shoot'), ['S1', 'S2'])
  assert.deepEqual(sliceOf(g, 'done'), ['D1', 'D2'])
  assert.deepEqual([...sliceOf(g, 'noBatch'), ...sliceOf(g, 'shoot'), ...sliceOf(g, 'done')].sort(),
    ['D1', 'D2', 'N1', 'S1', 'S2'])

  // 收起「待拍照」:它自己切出空,另外两段一张不少(这正是"合在一个大块里"做不到的)
  const c = groupDocs(docs, { shoot: true })
  assert.deepEqual(sliceOf(c, 'shoot'), [], '收起的段自己是空的')
  assert.deepEqual(sliceOf(c, 'noBatch'), ['N1'], '别段不受影响')
  assert.deepEqual(sliceOf(c, 'done'), ['D1', 'D2'], '别段不受影响')
  assert.equal(c.sections.find((x) => x.key === 'shoot').total, 2, '收起后条数照报')

  // 收起最后一段:前面的段切片不变
  const c2 = groupDocs(docs, { done: true })
  assert.deepEqual(sliceOf(c2, 'done'), [])
  assert.deepEqual(sliceOf(c2, 'shoot'), ['S1', 'S2'])
})
