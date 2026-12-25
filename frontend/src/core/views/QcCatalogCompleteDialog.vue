<template>
  <!-- 完成弹窗:确认 + 是否合格(必填,候选 = 标准库 qc.catalog_result) -->
  <el-dialog v-model="completeVisible" :title="tt('完成检验')" width="460px" append-to-body>
    <div class="csd-head">
      <span>{{ tt('物料') }}：<b>{{ completeRow && completeRow[K.MAT] }}</b></span>
      <span>{{ tt('批次号') }}：<b>{{ completeRow && completeRow[batchKey] }}</b></span>
    </div>
    <div class="cs-dlg-row">
      <span class="cs-dlg-label">{{ tt('是否合格') }}<i class="cs-req" :title="tt('必填')">*</i></span>
      <el-select
        v-model="completeQualified"
        filterable
        size="default"
        style="width: 190px"
        :placeholder="tt('请选择')"
      >
        <el-option v-for="o in qualifiedOptions" :key="o.value" :label="tt(o.label)" :value="o.value" />
      </el-select>
      <span
        class="cs-lib-btn no-print"
        :title="tt('维护「是否合格」的标准库候选：可新增 / 停用条目，改完即时生效')"
        @click.stop="openQualifiedLib"
      >⧉ {{ tt('标准库维护') }}</span>
    </div>
    <div class="csd-tip">
      <div class="csd-tip-req">{{ tt('「是否合格」为必填项，未选择不能完成检验。') }}</div>
      <div>{{ tt('完成前会校验：关联的检验单已审核、检验数据记录已审批（归档）。') }}</div>
    </div>
    <template #footer>
      <el-button @click="completeVisible = false">{{ tt('取消') }}</el-button>
      <el-button type="primary" :loading="acting" @click="doComplete">{{ tt('确定') }}</el-button>
    </template>
  </el-dialog>

  <!-- 是否合格 · 标准库维护(条目在 yj_std_lib 里增删;关闭后重新取候选) -->
  <el-dialog v-model="stdLibVisible" :title="tt('标准库维护') + ' · ' + tt('是否合格')" width="680px" append-to-body>
    <StdLibManager :lib="qualifiedLib" @changed="loadQualifiedOptions" />
    <template #footer>
      <el-button @click="stdLibVisible = false">{{ tt('关闭') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import request from '@/core/request'
import StdLibManager from './StdLibManager.vue'

const props = defineProps({
  fields: { type: Array, default: () => [] },
  batchKey: { type: String, default: '批次号' },
  submit: { type: Function, required: true },
})
const K = { MAT: '物料名称', INSP: '检验单号', REC: '检验数据记录单号', OK: '是否合格' }
const completeVisible = ref(false)
const completeRow = ref(null)
const completeQualified = ref('')
const acting = ref(false)
const fieldMap = computed(() => new Map(props.fields.map((f) => [f.dataName || f.code, f])))
function optionsOf(key) {
  const f = fieldMap.value.get(key)
  return (f?.options || []).map((o) => (typeof o === 'object'
    ? { value: o.value ?? o.label, label: o.label ?? o.value }
    : { value: o, label: o }))
}

/* ══════════ 是否合格 = 标准库(2026-12-02)══════════
 * 用户口径:「合不合格用标准库来维护。可以增加,并且是必填才能完成。」
 *   · 候选词表 = yj_std_lib(库编码由 yj_field.dict_sql 下发,即 field.stdLib);
 *     元数据没跟上的老账套/旧缓存 ⇒ 退回 yj_field 的 options,再到内置兜底,下拉不会空;
 *   · 「⧉ 标准库维护」直接改这个库(增/停用条目),改完立刻重取候选;
 *   · 未选不能完成(doComplete 挡第一道,QcCatalogService.completeRow 挡第二道)。
 */
const QUALIFIED_LIB_FALLBACK = 'qc.catalog_result'
const BUILTIN_QUALIFIED = ['合格', '不合格']
/** 该库的启用条目(空 = 未取到/库为空,交给下面的回退) */
const qualifiedLibEntries = ref([])
const qualifiedLib = computed(() => {
  const lib = String(fieldMap.value.get(K.OK)?.stdLib || '').trim()
  return lib || QUALIFIED_LIB_FALLBACK
})
/** 是否合格候选(字典值=中文数据键;顺序按标准库 seq) */
const qualifiedOptions = computed(() => {
  const fromLib = qualifiedLibEntries.value.map((v) => ({ value: v, label: v }))
  if (fromLib.length) return fromLib
  const fromField = optionsOf(K.OK)
  if (fromField.length) return fromField
  return BUILTIN_QUALIFIED.map((v) => ({ value: v, label: v }))
})

/** 取标准库候选(只取 enabled=1,停用条目不进业务下拉) */
async function loadQualifiedOptions() {
  try {
    const res = await request.get('/stdlib/list', { params: { lib: qualifiedLib.value } })
    const rows = Array.isArray(res?.data) ? res.data : []
    qualifiedLibEntries.value = rows.map((r) => String(r?.content ?? '').trim()).filter(Boolean)
  } catch {
    qualifiedLibEntries.value = []   // 取不到就走 optionsOf 回退,不把下拉弄空
  }
}

const stdLibVisible = ref(false)
function openQualifiedLib() {
  stdLibVisible.value = true
}

function open(row) {
  if (acting.value) return
  if (!row?.id || !row?.[K.INSP] || !row?.[K.REC]) {
    return ElMessage.warning(tt('该目录行缺少关联的检验单或检验数据记录，无法完成'))
  }
  completeRow.value = row
  completeQualified.value = row[K.OK] || ''
  completeVisible.value = true
  // 弹窗打开即取最新候选(标准库刚维护过也能立刻看到;取不到用元数据 options 回退)
  loadQualifiedOptions()
}

async function doComplete() {
  const row = completeRow.value
  if (!row || acting.value) return
  // 必填:未选「是否合格」不许提交(服务端 QcCatalogService.completeRow 同样硬拦)
  const qualified = String(completeQualified.value ?? '').trim()
  if (!qualified) {
    return ElMessage.warning(tt('请先选择「是否合格」再完成检验（必填）'))
  }
  acting.value = true
  try {
    const res = await props.submit('完成', { id: row.id, 是否合格: qualified })
    if (!res) return
    completeVisible.value = false
    ElMessage.success(tt('已标记为已完成检验'))
  } finally {
    acting.value = false
  }
}

defineExpose({ open })
</script>

<style scoped>
.cs-dlg-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 12px; }
.cs-dlg-label { width: 100px; text-align: right; color: #333; font-weight: 600; }
/* 必填红星(与 QcInspRecSheet 的 .qr-req 同口径:必填项要看得出来) */
.cs-req { margin-left: 2px; color: #f56c6c; font-style: normal; font-weight: 600; }
/* 「⧉ 标准库维护」入口:与检验报告的 .qr-lib-btn 同款文字链接,不抢弹窗主按钮的注意力 */
.cs-lib-btn {
  font-size: 12px; color: #1c4f8a; cursor: pointer; white-space: nowrap;
  border-bottom: 1px dashed #8fb4e0;
}
.cs-lib-btn:hover { color: #1677ff; border-bottom-color: #1677ff; }
.csd-tip-req { color: #d9822b; font-weight: 600; }
.csd-head { display: flex; gap: 18px; align-items: baseline; margin-bottom: 8px; font-size: 13px; color: #303133; }
.csd-tip { font-size: 12px; color: #8a97a6; line-height: 1.6; }
</style>
