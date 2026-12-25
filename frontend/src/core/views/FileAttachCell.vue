<template>
  <!-- ═══ 单据附件格(yj_attachment):上传(原文件名保留)/点击查看/删除 ═══
       通用组件,两种模式:
       ① 单列位:锚点=panelCode+docNo+fieldKey(recordSheetConfigs type:'file' 字段);
       ② 多列位(slots,如附件表 附件1..附件6):页面单格聚合展示,上传按序占用第一个
          空余列位(每列位 1 个文件),删除按行删——表设计 6 个字段占位,页面只有 1 个附件位。
       打印(.no-print)只留文件名——纸张/导出 PDF 仅显示原文件名

       ⚠ 可编辑与否只影响「能不能上传/删除」,**不影响能不能看**:2026-10-16 用户报障
       「产品信息表上传的附件保存之后不能查看」—— 根因是调用方只在 editable 时才渲染本组件,
       普通用户一保存(单据转审批中)附件名就退化成纯文本、谁都点不开。只读时同样要渲染
       (canEdit=false),附件名仍可点击查看/下载。 -->
  <div v-if="shouldShow" class="fac-cell">
    <div v-if="!files.length && legacyText" class="fac-legacy">{{ legacyText }}</div>
    <div class="fac-list">
      <span
        v-for="a in files"
        :key="a.id"
        class="fac-chip"
        :title="chipTitle(a)"
        @click="openFile(a)"
      >
        <span class="fac-name">{{ a.fileName }}</span>
        <span v-if="!busy && canEdit" class="fac-del no-print" :title="tt('删除')" @click.stop="removeFile(a)">✕</span>
      </span>
      <span v-if="!files.length && !legacyText" class="fac-empty">{{ tt('暂无附件') }}</span>
    </div>
    <div v-if="canEdit" class="fac-actions no-print">
      <span class="fac-upload-btn" @click="pickFile">⬆ {{ tt('上传附件') }}</span>
      <input ref="fileInput" type="file" multiple hidden @change="onFiles" />
    </div>
  </div>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { tt } from '@/i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@/core/request'
import { unwrapStrict } from '@core/panel-engine'
import { isRdEditPanel } from './productDraft.js'
import { openAttachmentPreview, triggerDownload } from '@core/panel/attachmentPreview'

const props = defineProps({
  panelCode: { type: String, required: true },
  /** 无单号时，支持本地新单的面板在选定文件后才向父级请求单号。 */
  docNo: { type: String, default: '' },
  /** 单列位模式:字段中文键(=头表列名) */
  fieldKey: { type: String, default: '' },
  /** 头字段当前值(文件名串;无附件时可能为历史遗留文本,只读展示) */
  modelValue: { type: String, default: '' },
  /** 多列位模式:头表附件列位数组(如 ['附件1','附件2',...]),与 fieldKey 二选一 */
  slots: { type: Array, default: null },
  /** 多列位模式:各列位当前头值(遗留文本只读展示用) */
  values: { type: Object, default: null },
  /** 可编辑=允许上传/删除;已审核锁定单据只保留查看/下载 */
  canEdit: { type: Boolean, default: true },
  /**
   * 「空着就不占位」:只读(不能上传删除)且这个字段一个附件都没有、也没有历史文件名时整格不渲染。
   * 用途:文书式纸张上把附件格无条件渲染后(见上方注释),没有附件的单据不该多出「暂无附件」一行。
   * 可编辑时永远渲染(要露出「上传附件」入口)。
   */
  hideWhenEmpty: { type: Boolean, default: false },
  /**
   * 只下载、不预览(2026-11-09 用户口径「附件可以下载,不支持预览」)。
   * 用于「实验室记录手机登记」纸面逐行照片格:现场照片只要取回原图,不需要在线渲染;
   * 其它面板不传=false,行为与改造前逐字一致。
   */
  downloadOnly: { type: Boolean, default: false },
  /**
   * 只读附件清单（2026-11-19，自制料制程记录查询页）：
   * 后端已在 selfmadeRows 里按「行锚点 → 文件名 → 字段名」三级兜底解析好该行的附件
   * （历史数据可能上传在旧锚点，前端拿 字段-行id 精确查会查空 ⇒ 退化成不可点文本）。
   * 传入数组时组件**不再请求 /attachment/list**，直接用这份清单渲染可点 chip；
   * 元素字段与 /attachment/list 一致：id / fileName / fileSize / contentType / uploader / uploadTime。
   * 查询页配合 :can-edit="false" 使用：只能点开预览/下载，不能上传/删除。
   */
  attachments: { type: Array, default: null },
})
const emit = defineEmits(['update:modelValue', 'change'])

const files = ref([])
const busy = ref(false)
const fileInput = ref(null)
const edit = inject('rdEditAttachments', null)
const rdEdit = computed(() => isRdEditPanel(props.panelCode) ? edit : null)

// 同一控件会跨单复用。换单后丢弃旧响应，上传/删除完成后也不能被较早发出的列表请求覆盖。
let readId = 0
let picking = null
let disposed = false
onBeforeUnmount(() => { disposed = true })

const isMulti = computed(() => Array.isArray(props.slots) && props.slots.length > 0)
const slotsKey = computed(() => (isMulti.value ? props.slots.join(',') : ''))
const anchor = computed(() => [props.panelCode, props.docNo, props.fieldKey, slotsKey.value, props.attachments])
// 属性改变的同一轮微任务里，列表 watch 可能还没执行，因此异步回包直接比对锚点。
function sameTarget(target) {
  return !disposed && anchor.value === target
}
const legacyText = computed(() => {
  if (files.value.length) return ''
  if (isMulti.value) {
    return props.slots.map((s) => String(props.values?.[s] || '').trim()).filter(Boolean).join('、')
  }
  return String(props.modelValue || '').trim()
})
/** 整格是否渲染:能上传时要露出入口;只读时只在真有东西(附件或历史文件名)时才占位。
 *  ⚠ 必须声明在 legacyText **之后** —— 引用后声明的 const 会命中 TDZ(本仓已踩过多次) */
const shouldShow = computed(() => !props.hideWhenEmpty || !!props.canEdit || files.value.length > 0 || !!legacyText.value)

function fmtSize(n) {
  if (!n && n !== 0) return ''
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(2) + ' MB'
}
function chipTitle(a) {
  return [tt('文件大小') + ' ' + fmtSize(a.fileSize), tt('上传人') + ' ' + (a.uploader || ''),
    tt('上传时间') + ' ' + (a.uploadTime || '')].join('\n')
}

async function loadField(field) {
  const res = await request.get('/attachment/list', { params: { panelCode: props.panelCode, docNo: props.docNo, field } })
  return (res?.data || []).map((x) => ({ ...x, _field: field }))
}

/** 多列位:聚合全部列位附件;emitNames=true 时把各列位文件名串回抛父级(同步头列模型,不触发 dirty) */
async function loadAll(emitNames) {
  if (!props.docNo) {
    files.value = []
    return
  }
  const target = anchor.value
  const id = ++readId
  try {
    const lists = await Promise.all(props.slots.map((f) => loadField(f).catch(() => [])))
    if (!sameTarget(target) || readId !== id) return
    files.value = lists.flat()
    if (emitNames) emitChange()
  } catch { /* 列表加载失败不阻塞表单 */ }
}

/** 单列位:原逻辑 */
async function load(emitNames) {
  if (!props.docNo) {
    files.value = []
    return
  }
  const target = anchor.value
  const id = ++readId
  try {
    const res = await request.get('/attachment/list', { params: { panelCode: props.panelCode, docNo: props.docNo, field: props.fieldKey } })
    if (!sameTarget(target) || readId !== id) return
    files.value = res?.data || []
    // 服务端已同步头字段列;前端头模型跟随,列表/翻页/打印一致(不触发 dirty,真源在库)
    if (emitNames && files.value.length)
      emit('update:modelValue', files.value.map((f) => f.fileName).join('、'))
  } catch { /* 列表加载失败不阻塞表单 */ }
}

/** 多列位:把各列位文件名串抛给父级 {附件1:'a.pdf',附件2:'b.pdf',...} */
function emitChange() {
  if (!isMulti.value) return
  const map = {}
  for (const f of props.slots) {
    map[f] = files.value.filter((x) => x._field === f).map((x) => x.fileName).join('、')
  }
  emit('change', map)
}

watch(anchor, () => {
  files.value = []
  // 只读清单模式（查询页）：后端已解析好，不再按锚点请求 /attachment/list
  if (Array.isArray(props.attachments)) {
    files.value = props.attachments.map((a) => ({ ...a }))
    return
  }
  isMulti.value ? loadAll(true) : load(true)
}, { immediate: true })

function pickFile() {
  if (!props.canEdit || busy.value) return
  if (!props.docNo && !rdEdit.value) {
    ElMessage.warning(tt('请先保存单据再上传附件'))
    return
  }
  picking = anchor.value
  fileInput.value?.click()
}

/** 多列位:第一个空余列位(每列位 1 个文件,6 个占位=最多 6 个附件) */
function pickSlot() {
  return props.slots.find((f) => !files.value.some((x) => x._field === f))
}

async function onFiles(e) {
  const list = [...(e.target.files || [])]
  e.target.value = ''
  const chosen = picking
  picking = null
  if (!list.length || busy.value || !props.canEdit || (chosen && !sameTarget(chosen))) return
  const { panelCode } = props
  const editor = rdEdit.value
  busy.value = true
  try {
    let docNo = props.docNo
    if (!docNo) {
      docNo = await editor?.ensureDoc(panelCode)
      await nextTick()
      if (!docNo || disposed || panelCode !== props.panelCode || docNo !== props.docNo) return
    }
    const target = anchor.value
    for (const f of list) {
      if (!props.canEdit || !sameTarget(target)) break
      const field = isMulti.value ? pickSlot() : props.fieldKey
      if (field == null) {
        ElMessage.warning(tt('附件占位已满') + '（' + props.slots.length + '）')
        break
      }
      const fd = new FormData()
      fd.append('file', f)
      fd.append('panelCode', panelCode)
      fd.append('docNo', docNo)
      fd.append('field', field)
      try {
        const headers = editor?.headers(panelCode, docNo)
        const data = unwrapStrict(await request.post('/attachment/upload', fd, { headers, timeout: 120000 }))
        if (!sameTarget(target)) return
        readId++
        editor?.saved(panelCode, docNo, data)
        if (isMulti.value) {
          // 服务端返回该列位全部附件;替换本地对应分组后再为下一个文件选位
          const group = (data.files || []).map((x) => ({ ...x, _field: field }))
          files.value = files.value.filter((x) => x._field !== field).concat(group)
          emitChange()
        } else {
          files.value = data.files || files.value
          if (data.names !== undefined) emit('update:modelValue', data.names)
        }
      } catch (err) {
        ElMessage.error(tt('附件上传失败') + (err?.response?.data?.message ? '：' + err.response.data.message : ''))
        if (editor) break
      }
    }
  } catch {
    ElMessage.error(tt('附件上传失败'))
  } finally {
    busy.value = false
  }
}

async function removeFile(a) {
  if (busy.value || !props.canEdit) return
  const target = anchor.value
  try {
    await ElMessageBox.confirm(tt('确认删除该附件？'), tt('删除确认'), { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') })
  } catch { return /* 取消 */ }
  if (!sameTarget(target) || busy.value || !props.canEdit) return
  const { panelCode, docNo } = props
  const editor = rdEdit.value
  busy.value = true
  try {
    const headers = editor?.headers(panelCode, docNo)
    const data = unwrapStrict(await request.post('/attachment/delete', { id: a.id }, { headers }))
    if (!sameTarget(target)) return
    readId++
    editor?.saved(panelCode, docNo, data)
    if (isMulti.value) {
      await loadAll(true)
    } else {
      files.value = data.files
      /* 2026-11-18 用户报障:「上传附件删除后会显示这些文字,刷新后才会消失」——
         删掉附件后必须把**头列文本模型**同步给父级(删空也要发空串),否则父级 modelValue
         还留着旧文件名串,模板里 `!files.length && legacyText` 那条"历史文件名"分支就把它
         当成遗留文本继续显示,只有刷新重读单据才消失。
         ⚠ 这里不能改成"load 时一律回抛":历史只有文本、没有 yj_attachment 行的老单会被清空。 */
      emit('update:modelValue', files.value.map((f) => f.fileName).join('、'))
    }
    ElMessage.success(tt('附件已删除'))
  } catch (err) {
    ElMessage.error(tt('附件删除失败') + (err?.response?.data?.message ? '：' + err.response.data.message : ''))
  } finally {
    busy.value = false
  }
}

/**
 * 点击文件名=**预览**(2026-10-28 用户口径「加预览,不用每次都下载再看,归档的也一样」):
 *  图片/PDF/文本/JSON 浏览器直开;.docx 用 docx-preview 渲染;.xlsx/.xls/.csv 用 SheetJS 转表格;
 *  老 .doc、压缩包等无原生渲染能力的类型保底下载。实现见 @core/panel/attachmentPreview.js。
 *  ⚠ 与 canEdit 无关:未保存新单里传的、审批中、已归档的附件都能点开 ——
 *    能不能看只由后端 requirePanelView(面板查看权)把关。
 *  ⚠ downloadOnly(2026-11-09 用户口径「附件可以下载,不支持预览」):按「直接下载」处理,
 *    不进预览窗。用于实验室记录手机登记的逐行照片格(现场照片只需要取回原图,不需要在线看)。
 */
async function openFile(a) {
  if (props.downloadOnly) {
    try {
      const blob = await request.get(`/attachment/${a.id}/download`, { responseType: 'blob', timeout: 120000 })
      triggerDownload(URL.createObjectURL(blob), a.fileName || 'attachment')
    } catch (err) {
      ElMessage.error(tt('附件下载失败'))
    }
    return
  }
  await openAttachmentPreview(a, {
    loadBlob: () => request.get(`/attachment/${a.id}/download`, { responseType: 'blob', timeout: 120000 }),
    // 老 .doc(OLE2)前端解析不了 ⇒ 后端 HWPF 转 HTML 回来,直接写进预览窗
    loadLegacyDocHtml: () => request.get(`/attachment/${a.id}/preview-doc`, { responseType: 'text', timeout: 120000 }),
    onInfo: (msg) => ElMessage.info(tt(msg)),
    onError: (msg) => ElMessage.error(tt(msg)),
  })
}
</script>

<style scoped>
.fac-cell { display: flex; flex-direction: column; gap: 4px; width: 100%; }
.fac-legacy { color: #606266; font-size: 12.5px; white-space: pre-wrap; word-break: break-all; }
.fac-list { display: flex; flex-wrap: wrap; gap: 4px 6px; }
.fac-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 1px 8px; border: 1px solid #b3d8ff; border-radius: 3px;
  background: #f0f7ff; color: #1d6fd1; font-size: 12.5px;
  cursor: pointer; max-width: 100%; line-height: 20px;
}
.fac-chip:hover { border-color: #409eff; color: #0a58ca; }
.fac-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fac-del { color: #909399; font-size: 11px; padding: 0 2px; }
.fac-del:hover { color: #f56c6c; }
/* 2026-11-13：导出到 A4（733px 重排）后备注列变窄，「暂无附件」被拆成「暂无附/件」。
   它是**一个词**，不该从中间断 —— keep-all 让整个词一起换行。 */
.fac-empty { color: #b0b3b8; font-size: 12px; word-break: keep-all; }
.fac-actions { margin-top: 2px; }
.fac-upload-btn {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12.5px; color: #409eff; border: 1px dashed #b3d8ff;
  border-radius: 3px; padding: 1px 8px; cursor: pointer; line-height: 20px;
}
.fac-upload-btn:hover { border-color: #409eff; background: #f0f7ff; }
/* 打印/导出 PDF:只留文件名,隐藏上传入口与删除标记 */
@media print { .no-print { display: none !important; } }
</style>
