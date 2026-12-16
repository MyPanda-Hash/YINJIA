<template>
  <!-- 自制料制程记录查询（2026-11-19 用户口径，《记录查询界面》）：
       条件 = 材料名 + 批次起止；结果列 = 主批次/子批次/数量/流程卡/配料表/异常情况描述/录入人/录入日期。
       支持导出 Excel 与打印；每行可打印二维码（内容 = 材料名#主批次#本次重量，交仓库入库用）。 -->
  <div class="smq-page">
    <header class="smq-head">
      <h1 class="smq-title">{{ tt('自制功能料制程记录查询') }}</h1>
    </header>

    <div class="smq-bar">
      <!-- 字段查询（2026-11-19 用户口径）：「查询可以根据字段内容进行查询，字段加入主批次、材料名」 -->
      <el-select v-model="q.field" class="smq-in-sm2" size="default" :placeholder="tt('字段')">
        <el-option v-for="f in FIELDS" :key="f" :label="tt(f)" :value="f" />
      </el-select>
      <el-input v-model="q.keyword" class="smq-in" clearable :placeholder="tt('关键字（片段）')" />
      <span class="smq-label">{{ tt('批次起止') }}</span>
      <el-input v-model="q.batchFrom" class="smq-in smq-in-sm" clearable :placeholder="tt('起')" />
      <span class="smq-dash">~</span>
      <el-input v-model="q.batchTo" class="smq-in smq-in-sm" clearable :placeholder="tt('止')" />
      <el-button type="primary" :loading="loading" @click="load">{{ tt('查询') }}</el-button>
      <el-button :disabled="!rows.length" @click="exportExcel">{{ tt('导出 Excel') }}</el-button>
      <el-button v-if="canDelete" type="danger" plain :disabled="loading || !selected.length" :loading="deleting"
        @click="removeRows(selected)">{{ tt('删除选中行') }}（{{ selected.length }}）</el-button>
    </div>

    <section v-if="denied" class="smq-card smq-denied">{{ tt('没有自制料面板的查看权限') }}</section>
    <section v-else class="smq-card">
      <!-- 合并单元格（2026-11-19 用户口径：「主批次合并，录入人、材料名、打印二维码合并」）：
         el-table 的 span-method 按「同一张单（单据编号）」把这几列纵向合并。 -->
      <el-table :data="rows" size="small" border max-height="560" v-loading="loading" :span-method="mergeSpan">
        <!-- 列序照 Excel《记录查询界面》：主批次 | 子批次 | 流程卡 | 配料表 | 异常 | 录入人，
             其后是本系统补充的 材料名 / 录入日期 / 二维码。
             2026-12-04 用户口径：「**正面图片就是对应流程卡，反面就是对应配料表，不用额外增加**」
             ⇒ 手机「自制料制程拍照」拍的两面并进 流程卡 / 配料表 这两格（后端已把 `正面照片-/反面照片-`
             两个锚点并进这两份清单），这张表**不再多开「正面照片 / 反面照片」两列**。 -->
        <el-table-column prop="主批次" :label="tt('主批次') + ' / ' + tt('单据编号')" width="166">
          <template #default="{ row }">
            <strong>{{ row.主批次 }}</strong>
            <div class="smq-doc">{{ row.单据编号 }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="子批次" :label="tt('子批次')" width="150">
          <template #default="{ row }">
            <el-checkbox v-if="canDelete" :model-value="checked.has(row.明细id)" :disabled="loading || deleting"
              @change="(value) => value ? checked.add(row.明细id) : checked.delete(row.明细id)">
              {{ row.子批次 || '—' }}
            </el-checkbox>
            <span v-else>{{ row.子批次 || '—' }}</span>
          </template>
        </el-table-column>
        <!-- 保留历史数量供查阅和导出，打印时单独称重。 -->
        <el-table-column :label="tt('数量')" width="100" align="right">
          <template #default="{ row }">{{ qtyText(row['数量']) }}</template>
        </el-table-column>
        <!-- 附件格可点开预览（2026-11-19 用户口径）：只读 FileAttachCell。
             两格共用同一段模板（避免各写一套分叉）；清单由后端 selfmadeRows 统一解析
             （行 id 本单/跨单 → 序号 → 文件名 → 字段名单行兜底），前端不再自己猜锚点 ——
             历史单据保存换号后，附件可能还挂在旧单号下。
             清单为空但列里存着文件名时，**保留文件名文本**（2026-11-20 用户报障：不能把已有信息藏成「—」），
             点击提示「仅记录文件名，原文件未入库」；真没有才显示「—」。 -->
        <el-table-column v-for="c in ATT_COLS" :key="c.key" :label="tt(c.key)" :width="150">
          <template #default="{ row }">
            <FileAttachCell
              v-if="attachList(row, c.key).length" :panel-code="'RD_SELFMADE'" :doc-no="row['单据编号']"
              :field-key="row['明细id'] ? `${c.key}-${row['明细id']}` : c.key" :attachments="attachList(row, c.key)"
              :can-edit="false"
            />
            <span
              v-else-if="legacyText(row, c.key)" class="smq-file smq-legacy"
              @click="showLegacyOnly(row, c.key)"
            >{{ legacyText(row, c.key) }}</span>
            <span v-else class="smq-file">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="异常情况描述" :label="tt('异常情况描述')" min-width="180" show-overflow-tooltip />
        <el-table-column prop="录入人" :label="tt('录入人')" width="100" />
        <el-table-column prop="材料名" :label="tt('材料名')" min-width="120" show-overflow-tooltip />
        <el-table-column prop="录入日期" :label="tt('录入日期')" width="110" align="center" />
        <el-table-column :label="tt('二维码')" width="100" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="labelDialog.open(row)">{{ tt('打印二维码') }}</el-button>
          </template>
        </el-table-column>
        <el-table-column v-if="canDelete" fixed="right" :label="tt('操作')" width="80" align="center">
          <template #default="{ row }">
            <el-button link type="danger" size="small" :disabled="loading || deleting"
              @click="removeRows([row])">{{ tt('删除') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <p v-if="!loading && !rows.length" class="smq-empty">{{ tt('没有符合条件的记录') }}</p>
    </section>

    <SelfmadeLabelDialog ref="labelDialog" />
  </div>
</template>

<script setup>
import { computed, h, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '@/stores/user'
import { canPanelDo } from '@core/auth/panelAccess'
import { deletionTargets } from '@/business/selfmadeRows'
import { tt } from '@/i18n'
import request from '@/core/request'
import SelfmadeLabelDialog from './SelfmadeLabelDialog.vue'
import FileAttachCell from '@/core/views/FileAttachCell.vue'
import { qtyText } from '@/business/selfmadeQty'

const rows = ref([])
const loading = ref(false)
const denied = ref(false)
const FIELDS = ['主批次', '材料名', '子批次', '异常情况描述', '录入人', '单据日期']
/** 两个附件格（顺序 = 表格列序）。用户口径：手机拍的**正面**并进「流程卡」、**反面**并进「配料表」，
 *  所以这里永远只有这两格 —— 后端 `selfmadeRows` 已经把 `正面照片-/反面照片-` 两个锚点并进这两份清单。 */
const ATT_COLS = [{ key: '流程卡' }, { key: '配料表' }]
const q = reactive({ name: '', batchFrom: '', batchTo: '', field: '主批次', keyword: '' })
const labelDialog = ref(null)
const user = useUserStore()
const canDelete = computed(() => ['add', 'modify', 'del'].some((word) => canPanelDo(user, 'RD_SELFMADE', word)))
const checked = reactive(new Set())
const selected = computed(() => rows.value.filter((r) => checked.has(r.明细id)))
const deleting = ref(false)

async function removeRows(list) {
  if (!canDelete.value || deleting.value || loading.value || !list.length) return
  if (list.some((r) => r.单据行数 == null)) return ElMessage.warning(tt('当前服务版本不支持按行删除，请更新后端'))
  const targets = deletionTargets(list)
  if (!targets.length) return ElMessage.warning(tt('制程记录已变化，请重新查询后再删除'))
  const whole = [...new Set(targets.filter((r) => r.作废整单).map((r) => r.单据编号))]
  const message = h('div', [
    h('strong', tt('确认删除以下 {n} 行制程记录？').replace('{n}', targets.length)),
    h('div', { style: 'max-height:220px;overflow:auto;margin:10px 0;overflow-wrap:anywhere' },
      targets.map((r) => h('div', [r.单据编号, r.材料名, r.子批次].join(' · ')))),
    whole.length ? h('strong', { style: 'color:var(--el-color-danger)' },
      tt('以下单据的全部明细均已选中，将作废整单') + '：' + whole.join('、')) : null,
    h('div', tt('不会删除关联的检验记录或附件文件')),
  ])
  try {
    await ElMessageBox.confirm(message, tt('删除确认'), {
      type: 'warning', confirmButtonClass: 'el-button--danger',
      confirmButtonText: tt('确认删除'), cancelButtonText: tt('取消'),
    })
    deleting.value = true
    const result = await request.post('/px/selfmadeQuery/deleteRows', targets)
    if (result?.code !== 200 || result.data?.删除行数 !== targets.length) {
      throw new Error(result?.message || tt('删除失败'))
    }
    ElMessage.success(tt('已删除'))
    await load()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(tt(e?.response?.data?.message || e?.message || '删除失败'))
  } finally {
    deleting.value = false
  }
}

/**
 * 查询页附件清单（后端 selfmadeRows 已按「行 id 本单/跨单 → 序号 → 文件名 → 字段名」解析好）。
 * 键 = 字段名 + '附件'；没有清单时返回空数组。
 */
function attachList(row, field) {
  const list = row?.[`${field}附件`]
  return Array.isArray(list) ? list : []
}
/**
 * 列里存的文件名文本（2026-11-20 用户报障）：
 * 附件行没解析出来时，**不能把列里已有的文件名也藏成「—」** —— 保留文本至少让人知道上传过什么；
 * 点击由 showLegacyOnly 提示「仅记录文件名，原文件未入库」。
 */
function legacyText(row, field) {
  if (attachList(row, field).length) return ''
  return String(row?.[field] || '').trim()
}
/** legacy 文本点击：说明只有文件名、原文件没入库（不假装能预览） */
function showLegacyOnly(row, field) {
  const names = legacyText(row, field)
  ElMessageBox.alert(
    `${tt('仅记录文件名，原文件未入库')}：${names}`,
    tt('提示'),
    { type: 'info', confirmButtonText: tt('知道了') },
  )
}
/** 导出/展示用：优先用解析出的真实附件名，旧数据没有清单时退回表内文件名串 */
function fileNamesOf(row, field) {
  const names = attachList(row, field).map((a) => a?.fileName).filter(Boolean).join('、')
  return names || String(row?.[field] || '')
}

/**
 * 合并列（索引按当前列序）：0 主批次 / 6 录入人 / 7 材料名 / 9 二维码。
 * 列序 = 0 主批次 | 1 子批次 | 2 数量 | 3 流程卡 | 4 配料表 | 5 异常情况描述 | 6 录入人 | 7 材料名 | 8 录入日期 | 9 二维码
 */
const MERGE_COLS = [0, 6, 7, 9]
/** 按「单据编号」把行分组（一张单 = 一个主批次），得到每组的首行下标 → 行数 */
const groupSpans = computed(() => {
  const map = {}
  rows.value.forEach((r, i) => {
    const k = String(r['单据编号'] || '') + '|' + String(r['主批次'] || '') + '|' + String(r['材料名'] || '')
    if (!map[k]) map[k] = { start: i, count: 0 }
    map[k].count += 1
  })
  const startOf = {}
  const countOf = {}
  Object.values(map).forEach((g) => { startOf[g.start] = g.count; countOf[g.start] = g.count })
  return { startOf, countOf }
})
function mergeSpan({ rowIndex, columnIndex }) {
  if (!MERGE_COLS.includes(columnIndex)) return [1, 1]
  const { startOf, countOf } = groupSpans.value
  const count = countOf[rowIndex]
  if (!count) return [0, 0]              // 非组首行：隐藏该格（被上一行的 rowspan 覆盖）
  return [count, 1]
}

async function load() {
  checked.clear()
  loading.value = true
  denied.value = false
  try {
    const res = await request.get('/px/selfmadeQuery', { params: { name: q.name, batchFrom: q.batchFrom, batchTo: q.batchTo, field: q.field, keyword: q.keyword } })
    rows.value = Array.isArray(res?.data) ? res.data : []
  } catch (e) {
    denied.value = true
    rows.value = []
  } finally {
    loading.value = false
  }
}

async function exportExcel() {
  const XLSX = await import('xlsx')
  const aoa = [[tt('主批次'), tt('子批次'), tt('数量'), tt('材料名'), tt('流程卡'), tt('配料表'), tt('异常情况描述'), tt('录入人'), tt('录入日期')]]
  for (const r of rows.value) {
    aoa.push([r['主批次'] || '', r['子批次'] || '', qtyText(r['数量']), r['材料名'] || '', fileNamesOf(r, '流程卡'), fileNamesOf(r, '配料表'), r['异常情况描述'] || '', r['录入人'] || '', r['录入日期'] || ''])
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '自制料制程记录')
  XLSX.writeFile(wb, `自制料制程记录-${new Date().toISOString().slice(0, 10)}.xlsx`)
}

onMounted(load)
</script>

<style scoped>
.smq-page { padding: 16px; }
.smq-title { margin: 0 0 12px; font-size: 18px; font-weight: 600; color: #222; }
.smq-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.smq-label { font-size: 13px; color: #606266; }
.smq-doc { color: var(--el-text-color-secondary); font-size: 12px; }
.smq-in { width: 200px; }
.smq-in-sm { width: 110px; }
.smq-in-sm2 { width: 130px; }
.smq-dash { color: #909399; }
.smq-card { border: 1px solid #f0f0f0; border-radius: 6px; padding: 12px; }
.smq-denied { padding: 24px; text-align: center; color: #909399; }
.smq-empty { margin: 16px 0 0; text-align: center; color: #909399; font-size: 13px; }
.smq-file { font-size: 12px; color: #909399; }
/* legacy 文件名：可点，但只给提示（原文件没入库，不能假装可预览） */
.smq-legacy { color: #1d6fd1; cursor: pointer; text-decoration: underline dotted; word-break: break-all; }
.smq-legacy:hover { color: #0a58ca; }
</style>
