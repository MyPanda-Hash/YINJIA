import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'
import { createPhotoSession } from './selfmadePhotoSession.js'
import { nextPhotoTask, rowProgress } from './selfmadePhoto.js'
import { en, ja } from '../i18n/selfmadePhoto.js'

const jpeg = new File(['photo'], 'new.jpg', { type: 'image/jpeg' })
const saved = { code: 200, data: { uploadedId: 31, names: 'new.jpg' } }
const deleted = { code: 200, data: { uploadedId: 0, names: '' } }
const fresh = () => reactive({ 行id: 21, 正面附件ID: [], 反面附件ID: [], 正面照片: '', 反面照片: '' })
const old = () => Object.assign(fresh(), { 正面附件ID: [11, 12], 正面照片: 'a.jpg、b.jpg' })

function setup({ post = () => saved, get = () => jpeg, download = () => jpeg } = {}) {
  const writes = [], reads = [], originals = [], freed = []
  let count = 0
  const photos = createPhotoSession({
    request: {
      post(path, form) { writes.push([path, Object.fromEntries(form)]); return post() },
      get(path) { reads.push(path); return get() },
    },
    original(id) { originals.push(id); return download() },
    urls: { createObjectURL: () => 'url-' + ++count, revokeObjectURL: url => freed.push(url) },
  })
  return { photos, writes, reads, originals, freed }
}

test('先显示本地照片，确认 ID 后才推进，连点不重复提交，预览无需再次下载', async () => {
  const { photos, writes, reads, originals, freed } = setup()
  const row = fresh()
  assert.equal(photos.stage(photos.target('D', row, 'front'), jpeg), true)
  const saving = photos.save()
  assert.equal(photos.preview(row, 'front').url, 'url-1')
  assert.equal(nextPhotoTask([row], 0).face, 'front')
  assert.equal(await photos.save(), null)
  assert.equal(await saving, row)
  assert.equal(writes.length, 1)
  assert.equal(writes[0][1].expectedIds, '0')
  assert.equal(nextPhotoTask([row], 0).face, 'back')
  assert.deepEqual(row.正面附件ID, [31])
  await photos.loadThumb(31)
  await photos.open(31, '流')
  assert.equal(photos.state.viewer.src, 'url-1')
  photos.close()
  assert.equal(photos.preview(row, 'front').url, 'url-1')
  assert.deepEqual([reads, originals, freed], [[], [], []])
  photos.reset()
  assert.deepEqual(freed, ['url-1'])
})

test('断网重拍后保留原照和待传文件，重试只向同一面提交一次替换', async () => {
  let online = false
  const { photos, writes, freed } = setup({ post() { if (!online) throw Error('offline'); return saved } })
  const row = old()
  const target = photos.target('DOC', row, 'front')
  await photos.loadThumb(11)
  photos.stage(target, jpeg)
  await assert.rejects(photos.save(), /offline/)
  assert.equal(photos.preview(row, 'front').url, 'url-1')
  assert.equal(photos.state.pending.file, jpeg)
  assert.deepEqual(row, old())
  assert.deepEqual(freed, [])
  assert.equal(await photos.save(target), null)
  online = true
  await photos.save()
  assert.equal(writes.length, 2)
  for (const [path, data] of writes) {
    assert.equal(path, '/px/selfmade/photo')
    assert.deepEqual(data, { docNo: 'DOC', rowId: '21', face: '正面照片', expectedIds: '11,12', file: jpeg })
  }
  assert.equal(photos.state.pending, null)
  assert.equal(photos.preview(row, 'front').url, 'url-2')
  assert.deepEqual(freed, ['url-1'])
})

test('不完整回执或业务冲突不算成功，取消只释放待传照片', async () => {
  for (const response of [{ code: 409, message: 'stale' }, { code: 200, data: { names: 'new.jpg' } }]) {
    const { photos, freed } = setup({ post: () => response })
    const row = old()
    photos.stage(photos.target('D', row, 'back'), jpeg)
    await assert.rejects(photos.save())
    assert.equal(rowProgress(row).done, false)
    photos.discard()
    assert.deepEqual(freed, ['url-1'])
    assert.deepEqual(row, old())
  }
})

test('切单后旧相机目标、上传回执均失效，不影响新单的忙碌状态或照片', async () => {
  const first = Promise.withResolvers(), second = Promise.withResolvers()
  const queue = [first, second]
  const { photos, freed } = setup({ post: () => queue.shift().promise })
  const a = fresh(), b = fresh()
  const t = photos.target('A', a, 'front')
  photos.stage(t, jpeg)
  const stale = photos.save()
  photos.reset()
  assert.equal(photos.stage(t, jpeg), false)
  photos.stage(photos.target('B', b, 'back'), jpeg)
  const current = photos.save()
  first.resolve(saved)
  assert.equal(await stale, null)
  assert.equal(photos.state.busy, true)
  assert.deepEqual(a, fresh())
  assert.deepEqual(b, fresh())
  second.resolve(saved)
  assert.equal(await current, b)
  assert.equal(b.反面照片, 'new.jpg')
  assert.deepEqual(freed, ['url-1'])
})

test('缩略图共享，失败仍标已拍，可单独重试，只有点开才读原图', async () => {
  let retry = false
  const { photos, reads, originals, writes, freed } = setup({ get: () => retry ? jpeg : new Blob(['error']) })
  const row = old()
  await Promise.all([photos.loadThumb(11), photos.loadThumb(11)])
  assert.deepEqual(reads, ['/px/selfmade/photo/11/thumbnail'])
  assert.equal(photos.preview(row, 'front').failed, true)
  assert.equal(rowProgress(row).front, true)
  retry = true
  await photos.loadThumb(11, true)
  assert.equal(photos.preview(row, 'front').url, 'url-1')
  assert.deepEqual(originals, [])
  await photos.open(11, '流')
  assert.deepEqual(originals, [11])
  photos.close()
  assert.deepEqual(freed, ['url-2'])
  assert.deepEqual(writes, [])
})

test('缩略图不可读时仍可点开原图，失败后重新预览兼容未登记 MIME 的旧附件', async () => {
  let retry = false
  const { photos, writes, originals } = setup({
    get: () => new Blob(['error']),
    download: () => retry ? new Blob(['photo'], { type: 'application/octet-stream' }) : new Blob(['error']),
  })
  await photos.loadThumb(11)
  await photos.open(11, '流')
  assert.equal(photos.state.viewer.failed, true)
  retry = true
  await photos.open(11, '流')
  assert.equal(photos.state.viewer.src, 'url-1')
  assert.deepEqual(originals, [11, 11])
  assert.deepEqual(writes, [])
})

test('切单后的缩略图和大图迟到不会复活或泄露预览资源', async () => {
  const gate = Promise.withResolvers()
  const { photos, freed } = setup({ get: () => gate.promise, download: () => gate.promise })
  const thumb = photos.loadThumb(11)
  const full = photos.open(11, 'A')
  photos.reset()
  gate.resolve(jpeg)
  await Promise.all([thumb, full])
  assert.equal(photos.state.viewer, null)
  assert.equal(photos.preview(old(), 'front'), undefined)
  await photos.loadThumb(11)
  assert.equal(photos.preview(old(), 'front').url, 'url-1')
  photos.reset()
  assert.deepEqual(freed, ['url-1'])
})

test('明确删除仅清同一面的附件，失败与过期目标不修改数据', async () => {
  const row = old()
  let ok = false
  const { photos, writes } = setup({ post: () => ok ? deleted : { code: 500 } })
  const target = photos.target('D', row, 'front')
  await assert.rejects(photos.save(target))
  assert.deepEqual(row, old())
  ok = true
  await photos.save(target)
  assert.deepEqual(row, fresh())
  assert.equal(await photos.save(target), null)
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[0], ['/px/selfmade/photo/delete', {
    docNo: 'D', rowId: '21', face: '正面照片', expectedIds: '11,12',
  }])
})

test('旧接口无 ID、已拍但缺失附件和非法目标一律拒绝写入', () => {
  const { photos } = setup()
  for (const ids of [undefined, [], [0], ['1'], [1.5]]) {
    assert.equal(photos.target('D', { ...old(), 正面附件ID: ids }, 'front'), null)
  }
  assert.equal(photos.target('D', fresh(), '流程卡'), null)
  assert.equal(photos.target('', fresh(), 'front'), null)
  assert.equal(photos.target('D', { ...fresh(), 行id: 0 }, 'front'), null)
})

test('英文和日文覆盖拍照新增提示', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ja).sort())
  for (const key of Object.keys(en)) {
    assert.ok(en[key] && ja[key])
    assert.notEqual(en[key], key)
    assert.notEqual(ja[key], key)
  }
})
