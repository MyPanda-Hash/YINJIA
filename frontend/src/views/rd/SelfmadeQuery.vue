<template>
  <!-- 自制料制程记录查询（2026-11-19 用户口径，《记录查询界面》）：
       条件 = 材料名 + 批次起止；结果列 = 主批次/子批次/数量/流程卡/配料表/异常情况描述/录入人/录入日期。
       支持导出 Excel 与打印；每行可打印二维码（内容 = 材料名#主批次#总数量，交仓库入库用）。 -->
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
        <el-table-column prop="主批次" :label="tt('主批次')" width="130" />
        <el-table-column prop="子批次" :label="tt('子批次')" width="140" />
        <!-- 2026-12-09：子批次后面加「数量」（一行 = 一个子批次填的数量；二维码用它们的合计） -->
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
            <el-button link type="primary" size="small" @click="showQr(row)">{{ tt('打印二维码') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <p v-if="!loading && !rows.length" class="smq-empty">{{ tt('没有符合条件的记录') }}</p>
    </section>

    <el-dialog v-model="qr.open" :title="tt('标识卡')" width="440px">
      <!-- 标识卡预览（2026-12-10 用户口径：「物料编码：，物料批次：，物料重量：，还有二维码在旁边」）：
           左边三行、二维码在右边；与「打印标识卡」出纸是同一份卡面定义。 -->
      <div class="smq-lblcard">
        <div class="smq-lblcard-rows">
          <div v-for="r in qr.rows" :key="r.k" class="smq-lblcard-row">
            <span class="k">{{ tt(r.k) }}：</span><span class="v">{{ r.v }}</span>
          </div>
        </div>
        <div class="smq-lblcard-qr">
          <img v-if="qr.dataUrl" :src="qr.dataUrl" alt="QR" />
        </div>
      </div>
      <p class="smq-lblcard-text">{{ qr.text }}</p>
      <template #footer>
        <el-button size="small" @click="qr.open = false">{{ tt('关闭') }}</el-button>
        <el-button size="small" type="primary" :disabled="!qr.dataUrl" @click="printQr">{{ tt('打印标识卡') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '@/core/request'
import QRCode from 'qrcode'
import FileAttachCell from '@/core/views/FileAttachCell.vue'
import { qtyText } from '@/business/selfmadeQty'
import { labelRows, selfmadeLabelOf } from '@/business/selfmadeLabel'
import { printSelfmadeLabel } from '@/business/selfmadeLabelPrint'

const rows = ref([])
const loading = ref(false)
const denied = ref(false)
const FIELDS = ['主批次', '材料名', '子批次', '异常情况描述', '录入人', '单据日期']
/** 两个附件格（顺序 = 表格列序）。用户口径：手机拍的**正面**并进「流程卡」、**反面**并进「配料表」，
 *  所以这里永远只有这两格 —— 后端 `selfmadeRows` 已经把 `正面照片-/反面照片-` 两个锚点并进这两份清单。 */
const ATT_COLS = [{ key: '流程卡' }, { key: '配料表' }]
const q = reactive({ name: '', batchFrom: '', batchTo: '', field: '主批次', keyword: '' })
/** 标识卡弹窗：card = 卡面数据（物料编码/物料批次/物料重量/二维码内容），rows = 卡面三行 */
const qr = reactive({ open: false, dataUrl: '', text: '', no: '', card: null, rows: [] })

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

/**
 * 标识卡内容（2026-12-10 用户口径）：
 * 物料编码 ← 材料名、物料批次 ← 主批次、物料重量 ← 整单总数量（后端 `/px/selfmadeQuery` 的 `总数量`），
 * 二维码内容仍由 `selfmadeQrText` 决定 = `材料名#主批次#总数量`（2026-12-09 口径不变）。
 */
async function showQr(row) {
  const card = selfmadeLabelOf(row)
  qr.card = card
  qr.no = row['单据编号'] || ''
  qr.rows = labelRows(card).map(([k, v]) => ({ k, v }))
  qr.text = card.二维码内容
  qr.dataUrl = card.二维码内容 ? await QRCode.toDataURL(card.二维码内容, { width: 240, margin: 1 }) : ''
  qr.open = true
}

/** 打印标识卡：出纸走共用模块（与录入页同一张卡，不各写一套） */
async function printQr() {
  const ok = await printSelfmadeLabel(qr.card, { no: qr.no, qrImage: qr.dataUrl })
  if (!ok) ElMessage.warning(tt('材料名和主批次填全后才能打印标识卡'))
}

onMounted(load)
</script>

<style scoped>
.smq-page { padding: 16px; }
.smq-title { margin: 0 0 12px; font-size: 18px; font-weight: 600; color: #222; }
.smq-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.smq-label { font-size: 13px; color: #606266; }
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
/* 标识卡预览（2026-12-10）：与出纸同构 —— 三行在上、二维码在右下（纸型 75×100 竖版） */
.smq-lblcard { display: flex; flex-direction: column; gap: 8px; align-items: stretch; border: 1px solid #333; border-radius: 2px; padding: 10px 12px; }
.smq-lblcard-rows { flex: 1; min-width: 0; }
.smq-lblcard-row { display: flex; align-items: flex-start; font-size: 13px; line-height: 1.9; }
.smq-lblcard-row .k { flex: none; color: #606266; white-space: pre; line-height: 1.9; }
.smq-lblcard-row .v { flex: 1; min-width: 0; border-bottom: 1px solid #999; color: #222; font-weight: 600; word-break: break-all; }
.smq-lblcard-qr { flex: none; align-self: flex-end; width: 110px; height: 110px; }
.smq-lblcard-qr img { width: 110px; height: 110px; display: block; }
.smq-lblcard-text { margin: 8px 0 0; font-size: 12px; color: #8c8c8c; word-break: break-all; }
</style>
