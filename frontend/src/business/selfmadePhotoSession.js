import { reactive, shallowReactive } from 'vue'
import { FACES, hasPhoto } from './selfmadePhoto.js'

const idsKey = { front: '正面附件ID', back: '反面附件ID' }
const remote = (row, key) => row?.[idsKey[key]]?.[0]

/** 同一单据内任务卡和行列表共享图片。切单、刷新、离开页面都会使上一次异步结果失效。 */
export function createPhotoSession({ request, original, urls = URL }) {
  const images = reactive(new Map())
  const state = shallowReactive({ busy: false, pending: null, viewer: null })
  let epoch = 0

  function release(id) {
    const img = images.get(id)
    if (img?.url) urls.revokeObjectURL(img.url)
    images.delete(id)
  }

  function discard() {
    if (state.pending) urls.revokeObjectURL(state.pending.url)
    state.pending = null
  }

  function close() {
    if (state.viewer?.downloaded) urls.revokeObjectURL(state.viewer.src)
    state.viewer = null
  }

  function reset() {
    epoch++
    close()
    discard()
    for (const id of images.keys()) release(id)
    state.busy = false
  }

  // 只在照片进入视口后请求缩略图。失败不清空已拍标记，也不重复上传。
  async function loadThumb(id, retry = false) {
    if (!id || (images.has(id) && !retry)) return
    release(id)
    images.set(id, { loading: true })
    const image = images.get(id)
    try {
      const blob = await request.get('/px/selfmade/photo/' + id + '/thumbnail', { responseType: 'blob' })
      if (!blob?.type?.startsWith('image/')) throw new Error()
      if (images.get(id) === image) images.set(id, { url: urls.createObjectURL(blob) })
    } catch {
      if (images.get(id) === image) images.set(id, { failed: true })
    }
  }

  function thumbError(id) {
    release(id)
    if (id) images.set(id, { failed: true })
  }

  function preview(row, face) {
    const pending = state.pending
    if (state.busy && pending && pending.target.row === row && pending.target.key === face) {
      return { url: pending.url, pending: true }
    }
    return images.get(remote(row, face))
  }

  async function open(id, caption) {
    close()
    const img = images.get(id)
    const item = reactive({ id, caption, src: img?.local ? img.url : '', failed: false })
    state.viewer = item
    if (item.src) return
    try {
      const blob = await original(id)
      // 老照片若缺少 MIME，原下载接口会返回 application/octet-stream。由 img 尝试解码。
      if (!blob?.type?.startsWith('image/') && blob?.type !== 'application/octet-stream') throw new Error()
      if (state.viewer !== item) return
      item.src = urls.createObjectURL(blob)
      item.downloaded = true
    } catch {
      if (state.viewer === item) item.failed = true
    }
  }

  // 打开相机前固定单号、明细行、面和旧附件 ID。绝不能在相机回调时用屏幕上当前的行号拼请求。
  function target(docNo, row, key) {
    const ids = row?.[idsKey[key]]
    const face = FACES.find(f => f.key === key)
    const field = face?.field
    if (!field || !docNo || !row?.行id || !Array.isArray(ids) ||
        ids.some(id => !Number.isSafeInteger(id) || id <= 0) ||
        (hasPhoto(row, key) && !ids.length)) return null
    return {
      row, key, ids, epoch, label: face.label,
      params: { docNo, rowId: row.行id, face: field, expectedIds: ids.join(',') || '0' },
    }
  }
  const active = t => t?.epoch === epoch && t.row[idsKey[t.key]] === t.ids && t.row.行id === t.params.rowId

  function stage(t, file) {
    if (!active(t) || state.busy || !file || state.pending) return false
    close()
    state.pending = { target: t, file, url: urls.createObjectURL(file) }
    return true
  }

  /** 无参数时发送当前待传图片。只有显式删除才传目标，重拍永不请求删除接口。 */
  async function save(deleting = null) {
    const pending = state.pending
    const t = deleting || pending?.target
    if (state.busy || !active(t) || (deleting && (pending || !t.ids.length))) return null
    state.busy = true
    close()
    try {
      const form = new FormData()
      for (const [k, v] of Object.entries(t.params)) form.append(k, v)
      if (!deleting) form.append('file', pending.file)
      const response = await request.post('/px/selfmade/photo' + (deleting ? '/delete' : ''), form, { timeout: 120000 })
      if (!active(t)) return null
      const { uploadedId, names } = response?.data || {}
      if (response?.code !== 200 || (deleting ? uploadedId !== 0 :
          (!Number.isSafeInteger(uploadedId) || uploadedId <= 0 || !names))) {
        throw new Error(response?.message || '')
      }
      if (t.ids.includes(state.viewer?.id)) close()
      t.ids.forEach(release)
      if (!deleting) {
        images.set(uploadedId, { url: pending.url, local: true })
        state.pending = null
      }
      t.row[t.params.face] = deleting ? '' : names
      t.row[idsKey[t.key]] = deleting ? [] : [uploadedId]
      return t.row
    } catch (e) {
      if (active(t)) throw e
      return null
    } finally {
      if (t.epoch === epoch) state.busy = false
    }
  }
  return { state, remote, loadThumb, thumbError, preview, open, close, target, active, stage, save, discard, reset }
}
