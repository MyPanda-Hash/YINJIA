<template>
  <!-- 自制料·制程记录录入（2026-11-19 用户口径：版式照 Excel —— **横行表**）：
       一行 = 一个子批次；材料名 / 主批次 / 录入人 三列在左侧**纵向合并**（rowspan），
       与《新建 XLS 工作表.xls》的「制程记录录入」页签一致。
       子批次自动 = 主批次-N（1~10 行）；
       流程卡/配料表为附件格（图片或文件，可点开）；无审批、可修改。
       打印标识卡时填写本张重量。 -->
  <div class="sme-page">
    <div class="sme-bar">
      <el-input v-model="head['单据编号']" class="sme-no" readonly size="small" :placeholder="tt('单据编号')" />
      <el-date-picker v-model="head['单据日期']" type="date" value-format="YYYY-MM-DD" size="small" class="sme-date" :clearable="false" />
      <el-button size="small" @click="createNew">{{ tt('新增') }}</el-button>
      <el-button size="small" @click="openDrawer">{{ tt('打开已有单据') }}</el-button>
      <el-button size="small" type="primary" :loading="saving" @click="save">{{ tt('保存') }}</el-button>
      <el-button size="small" :disabled="!head['单据编号']" @click="removeDoc">{{ tt('删除') }}</el-button>
      <span class="sme-tip">{{ tt('子批次自动生成，最少 1 行最多 10 行') }}</span>
    </div>

    <!-- 打开已有单据 = 右侧抽屉（2026-11-19 用户口径：「做成侧边栏打开，侧边栏用设计库重新一遍」）
         设计口径（antd 设计库）：卡片 0 层用边框不用阴影、圆角 6、控件高 32、正文 14/22、
         间距 8 的倍数；列表行 hover 高亮、当前单左侧色条。 -->
    <el-drawer v-model="drawerOpen" :title="tt('打开已有单据')" direction="rtl" size="440px" append-to-body>
      <div class="smd-bar">
        <el-input v-model="drawerKw" size="default" clearable :placeholder="tt('模糊搜索：单号 / 材料名 / 主批次')" />
        <el-button type="primary" @click="loadDrawerDocs">{{ tt('查找') }}</el-button>
      </div>
      <div class="smd-count">{{ tt('共') }} {{ drawerTotal }} {{ tt('条') }}</div>
      <div class="smd-list">
        <div
          v-for="d in drawerList" :key="d.单据编号"
          class="smd-item" :class="{ on: d.单据编号 === head['单据编号'] }"
          @click="pickDoc(d.单据编号)"
        >
          <div class="smd-line1">
            <span class="smd-no">{{ d.单据编号 }}</span>
            <span class="smd-date">{{ d.单据日期 || '' }}</span>
          </div>
          <div class="smd-line2">
            <span class="smd-material">{{ d['材料名'] || tt('（未填材料名）') }}</span>
            <span class="smd-batch">{{ d['主批次'] || '—' }}</span>
          </div>
        </div>
        <div v-if="!drawerList.length" class="smd-empty">{{ tt('没有符合条件的单据') }}</div>
      </div>
      <div class="smd-pager">
        <el-button size="small" :disabled="drawerPage <= 1" @click="drawerPage--, loadDrawerDocs()">{{ tt('上一页') }}</el-button>
        <span>{{ drawerPage }} / {{ drawerPages }}</span>
        <el-button size="small" :disabled="drawerPage >= drawerPages" @click="drawerPage++, loadDrawerDocs()">{{ tt('下一页') }}</el-button>
      </div>
    </el-drawer>

    <table class="sme-table">
      <colgroup>
        <col class="sme-material-col"><col class="sme-main-col"><col class="sme-sub-col">
        <col style="width:12%"><col style="width:12%"><col><col class="sme-owner-col"><col class="sme-card-col"><col style="width:34px">
      </colgroup>
      <thead>
        <tr>
          <th>{{ tt('材料名') }}</th><th>{{ tt('主批次') }}</th><th>{{ tt('子批次') }}</th>
          <th>{{ tt('流程卡') }}</th><th>{{ tt('配料表') }}</th><th>{{ tt('异常情况描述') }}</th><th>{{ tt('录入人') }}</th>
          <!-- 2026-11-19 用户口径：「录入的二维码就加在录入人后边」 -->
          <th>{{ tt('二维码') }}</th>
          <!-- 删行按钮位（Excel 没有这一列，但录入需要；留窄列让表头与表体对齐） -->
          <th class="sme-op"></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows" :key="row.__k">
          <!-- 左侧三列合并（与 Excel 一致：一张单一个材料/主批次/录入人） -->
          <td v-if="i === 0" :rowspan="rows.length" class="sme-merge">
            <el-input v-model="head['材料名']" size="small" :placeholder="tt('如 BK1-D/10')" @input="renumber" />
          </td>
          <td v-if="i === 0" :rowspan="rows.length" class="sme-merge">
            <el-input v-model="head['主批次']" size="small" :placeholder="tt('如 261025')" @input="renumber" />
          </td>
          <td class="sme-sub">{{ row['子批次'] }}</td>
          <td class="sme-file-cell" @click="triggerUpload($event, row, '流程卡')">
            <FileAttachCell
              v-if="row.id && head['单据编号']" :panel-code="'RD_SELFMADE'" :doc-no="head['单据编号']"
              :field-key="`流程卡-${row.id}`" :model-value="String(row['流程卡'] || '')"
              hide-when-empty @update:model-value="(v) => { row['流程卡'] = v }"
            />
            <span v-else class="sme-hint">{{ tt('保存后可上传') }}</span>
          </td>
          <td class="sme-file-cell" @click="triggerUpload($event, row, '配料表')">
            <FileAttachCell
              v-if="row.id && head['单据编号']" :panel-code="'RD_SELFMADE'" :doc-no="head['单据编号']"
              :field-key="`配料表-${row.id}`" :model-value="String(row['配料表'] || '')"
              hide-when-empty @update:model-value="(v) => { row['配料表'] = v }"
            />
            <span v-else class="sme-hint">{{ tt('保存后可上传') }}</span>
          </td>
          <td><el-input v-model="row['异常情况描述']" size="small" type="textarea" :rows="1" :maxlength="1000" /></td>
          <td v-if="i === 0" :rowspan="rows.length" class="sme-merge">
            <el-input v-model="head['录入人']" size="small" />
          </td>
          <td v-if="i === 0" :rowspan="rows.length" class="sme-merge sme-qr-cell">
            <div class="sme-card">
              <div v-for="[key, value] in labelRows(preview)" :key="key" class="sme-card-line">
                <span>{{ tt(key) }}：</span>
                <strong>{{ value || (key === '物料重量' ? tt('打印时填写') : '') }}</strong>
              </div>
              <img v-if="lastLabel" :src="lastLabel.二维码图" alt="QR" />
              <div v-else class="sme-qr-empty">{{ tt('填写重量后生成二维码') }}</div>
            </div>
            <div class="sme-qr-text">{{ lastLabel?.二维码内容 || '—' }}</div>
            <el-button size="small" link type="primary" :disabled="!head.材料名.trim() || !head.主批次.trim()"
              @click="labelDialog.open(head)">{{ tt('打印标识卡') }}</el-button>
          </td>
          <td v-if="rows.length > 1" class="sme-op"><span class="sme-del no-print" @click="removeRow(i)">✕</span></td>
        </tr>
      </tbody>
    </table>
    <div class="sme-add no-print" @click="addRow">＋ {{ tt('新增子批次') }}（{{ rows.length }} / 10）</div>

    <SelfmadeLabelDialog ref="labelDialog" @submitted="lastLabel = $event" />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '@/core/request'
import FileAttachCell from '@/core/views/FileAttachCell.vue'
import { labelRows, selfmadeLabelOf } from '@/business/selfmadeLabel'
import SelfmadeLabelDialog from './SelfmadeLabelDialog.vue'
import { numberSubBatches } from '@/business/selfmadeRows'

const route = useRoute()

const head = reactive({ 单据编号: '', 单据日期: new Date().toISOString().slice(0, 10), 材料名: '', 主批次: '', 录入人: '练庆文' })
const rows = ref([])
const docList = ref([])
const openNo = ref('')
const saving = ref(false)
const labelDialog = ref(null)
// 只展示本单最近一次送往打印预览的卡片。下次打开弹窗仍需重新称重。
const lastLabel = ref(null)
const preview = computed(() => lastLabel.value || selfmadeLabelOf({ 材料名: head.材料名, 主批次: head.主批次 }))
watch(() => [head.单据编号, head.材料名, head.主批次], () => { lastLabel.value = null })
let seq = 0
const newRow = () => ({ __k: ++seq, id: null, 序号: '', 子批次: '', 流程卡: '', 配料表: '', 异常情况描述: '' })

/** 子批次由行序推导：主批次-N（用户口径：自动生成，不手填） */
function renumber() {
  numberSubBatches(rows.value, head.主批次)
}

/**
 * 整格可点上传（2026-11-19 用户口径「B：整格可点，点空白处即上传」）：
 * 点单元格空白处时，代为触发格内 FileAttachCell 的「上传附件」按钮；
 * 点在附件 chip / 删除 / 上传按钮上时不拦截（交给组件自己处理）。
 */
function triggerUpload(ev, row, field) {
  if (!row.id || !head['单据编号']) return           // 未保存的行没有锚点
  const t = ev.target
  if (t && t.closest && t.closest('.fac-chip, .fac-upload-btn, .fac-del')) return
  const td = ev.currentTarget
  const btn = td && td.querySelector('.fac-upload-btn')
  if (btn) btn.click()
}

function addRow() {
  if (rows.value.length >= 10) { ElMessage.warning(tt('子批次最多 10 个')); return }
  rows.value.push(newRow()); renumber()
}
function removeRow(i) { rows.value.splice(i, 1); if (!rows.value.length) addRow(); renumber() }

async function load(no) {
  const res = await request.post('/px/queryFormDataList', { panelCode: 'RD_SELFMADE', keyword: no || '', pageNo: 1, pageSize: 1 })
  const row = ((res?.data?.list) || [])[0]
  if (!row) { rows.value = []; addRow(); return false }
  head['单据编号'] = row['单据编号'] || ''
  head['单据日期'] = row['单据日期'] || head['单据日期']
  head['材料名'] = row['材料名'] || ''
  head['主批次'] = row['主批次'] || ''
  head['录入人'] = row['录入人'] || '练庆文'
  const items = (row.detail && row.detail.items) || []
  rows.value = items.length
    ? items.map((it) => ({ ...newRow(), ...it, __k: ++seq }))
    : [newRow()]
  renumber()
  return true
}

async function createNew() {
  try {
    const res = await request.post('/px/callButton', { panelCode: 'RD_SELFMADE', buttonName: '新增', formData: {}, buttonParam: {} })
    const no = res?.data?.编号 || res?.data?.单据编号 || ''
    await load(no)
  } catch (e) { ElMessage.error(tt('新增失败：') + (e?.response?.data?.message || e?.message || '')) }
}

async function save() {
  if (!String(head['材料名'] || '').trim()) { ElMessage.warning(tt('请先填写材料名')); return }
  if (!String(head['主批次'] || '').trim()) { ElMessage.warning(tt('请先填写主批次')); return }
  saving.value = true
  try {
    // ⚠ 必须带「编号」：后端 save() 只把 编号 当存量单号（单据编号 是表头数据键），
    //   缺了它就当新建单 ⇒ 每次保存另开一张头表单号，并把带 id 的明细行改挂到新单号，
    //   而附件还留在旧单号下（2026-11-20 生产库实测：ZL-…-0001 有 14 个附件、明细却在 0002）。
    // 保留历史行已有的数量，新增行不传数量，打印重量不回写制程记录。
    const items = rows.value.map((r) => ({
      id: r.id ?? undefined, 序号: r.序号, 子批次: r.子批次,
      ...(r.id && r.数量 != null ? { 数量: r.数量 } : {}),
      流程卡: r.流程卡 || '', 配料表: r.配料表 || '', 异常情况描述: r.异常情况描述 || '',
    }))
    const payload = { ...head, 编号: head['单据编号'], detail: { items } }
    const res = await request.post('/px/callButton', { panelCode: 'RD_SELFMADE', buttonName: '保存', formData: payload, buttonParam: {} })
    const no = res?.data?.编号 || head['单据编号']
    await load(no)   // 重新拉取拿回行 id（附件格要靠 id 做锚点）
    if (drawerOpen.value) await loadDrawerDocs()
    ElMessage.success(tt('已保存'))
  } catch (e) {
    ElMessage.error(tt('保存失败：') + (e?.response?.data?.message || e?.message || ''))
  } finally { saving.value = false }
}

async function removeDoc() {
  try { await ElMessageBox.confirm(tt('确定删除这张单吗？'), tt('删除确认'), { type: 'warning' }) } catch (e) { return }
  try {
    await request.post('/px/callButton', { panelCode: 'RD_SELFMADE', buttonName: '删除', formData: { 编号: head['单据编号'] }, buttonParam: {} })
    ElMessage.success(tt('已删除')); await createNew()
  } catch (e) { ElMessage.error(tt('删除失败：') + (e?.response?.data?.message || e?.message || '')) }
}

/* ── 打开已有单据：右侧抽屉（模糊搜索 + 分页）── */
const drawerOpen = ref(false)
const drawerKw = ref('')
const drawerPage = ref(1)
const drawerPageSize = 20
const drawerList = ref([])
const drawerTotal = ref(0)
const drawerPages = computed(() => Math.max(1, Math.ceil(drawerTotal.value / drawerPageSize)))

function openDrawer() { drawerOpen.value = true; drawerPage.value = 1; loadDrawerDocs() }

async function loadDrawerDocs() {
  try {
    const res = await request.post('/px/queryFormDataList', {
      panelCode: 'RD_SELFMADE', keyword: drawerKw.value, pageNo: drawerPage.value, pageSize: drawerPageSize,
    })
    const d = res?.data || {}
    drawerList.value = d.list || []
    drawerTotal.value = Number(d.total || (d.list || []).length)
  } catch (e) { drawerList.value = []; drawerTotal.value = 0 }
}

async function pickDoc(no) {
  await load(no)
  drawerOpen.value = false
}

/** 读最近单据列表（供「打开已有单据」下拉；不改当前编辑中的单） */
async function fetchDocs() {
  try {
    const res = await request.post('/px/queryFormDataList', { panelCode: 'RD_SELFMADE', pageNo: 1, pageSize: 50 })
    docList.value = ((res?.data?.list) || []).map((r) => ({ 单据编号: r['单据编号'], 材料名: r['材料名'] }))
  } catch (e) { docList.value = [] }
}

async function openDoc(no) {
  if (!no) return
  await load(no)
}

onMounted(async () => {
  // 2026-11-19 用户口径「不同材料不同单据」：进页面**空白新单**，不再自动打开上一张（避免误改）
  rows.value = [newRow()]
  renumber()
  await fetchDocs()
  // 2026-12-04：支持 `?docNo=<制程记录单号>` 直达（入口 = 检验数据记录（自制）纸面标题右侧那条
  //   「制程记录 <来源单号>」链接、以及任何按单号跳过来的地方）。没有 docNo 就保持上面的空白新单。
  const no = String(route.query?.docNo || '').trim()
  if (no) await load(no)
})

// 2026-12-04：页签已经打开时，再点另一张「制程记录 <单号>」链接 —— 路由 query 变了但组件
// 不会重新挂载（同一个 path，keep-alive），onMounted 不会再跑。这里跟着 docNo 换单；
// docNo 为空（例如从菜单重新进入）不动当前单，保持「进来自动空白新单」的既有口径。
watch(
  () => String(route.query?.docNo || '').trim(),
  (no) => { if (no) load(no) },
)
</script>

<style scoped>
.sme-page { container-type: inline-size; overflow-x: auto; padding: 16px; background: #fff; }

.sme-qr-cell { text-align: center; }
.sme-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.sme-no { width: 190px; }
.smd-bar { display: flex; gap: 8px; margin-bottom: 12px; }
.smd-count { font-size: 12px; color: #8c8c8c; margin-bottom: 8px; }
.smd-list { border: 1px solid #f0f0f0; border-radius: 6px; overflow: hidden; }
.smd-item { padding: 10px 16px; border-bottom: 1px solid #f0f0f0; cursor: pointer; position: relative; }
.smd-item:last-child { border-bottom: none; }
.smd-item:hover { background: #fafafa; }
.smd-item.on { background: #f5f9ff; }
.smd-item.on::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: #1677ff; }
.smd-line1 { display: flex; justify-content: space-between; align-items: baseline; }
.smd-no { font-size: 14px; color: #1f1f1f; font-weight: 500; font-variant-numeric: tabular-nums; }
.smd-date { font-size: 12px; color: #8c8c8c; }
.smd-line2 { display: flex; justify-content: space-between; margin-top: 2px; }
.smd-material { font-size: 13px; color: #595959; }
.smd-batch { font-size: 13px; color: #1f1f1f; font-variant-numeric: tabular-nums; }
.smd-empty { padding: 32px 16px; text-align: center; color: #8c8c8c; font-size: 14px; }
.smd-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 12px; font-size: 13px; color: #595959; } .sme-date { width: 150px; }
.sme-tip { font-size: 12px; color: #909399; }
.sme-table { width: 100%; min-width: 1000px; border-collapse: collapse; table-layout: fixed; }
.sme-material-col { width: 150px; }
.sme-main-col { width: 120px; }
.sme-sub-col { width: 130px; }
.sme-owner-col { width: 110px; }
.sme-card-col { width: 260px; }
@container (max-width: 1200px) {
  .sme-material-col, .sme-sub-col { width: 10%; }
  .sme-main-col { width: 9%; }
  .sme-owner-col { width: 8%; }
  .sme-card-col { width: 22%; }
}
.sme-table th, .sme-table td { border: 1px solid #8a8a8a; padding: 4px 6px; font-size: 13px; vertical-align: middle; }
.sme-table th { background: #f2f4f6; font-weight: 600; }
.sme-merge { background: #fafafa; vertical-align: top; }
.sme-merge :deep(.el-input) { width: 100%; }
/* 2026-11-19 用户口径：「不要填写条目框看起来很割裂」——
   表格里**不再看到独立输入框**：输入控件透明、无边框、无内边距，直接铺满单元格，
   由表格自身的线框承担边界（与 Excel 观感一致）。聚焦时也不额外描边（用单元格背景提示）。 */
.sme-table :deep(.el-input__wrapper),
.sme-table :deep(.el-textarea__inner) {
  box-shadow: none !important;
  background: transparent !important;
  border: none !important;
  border-radius: 0 !important;
  padding: 2px 4px !important;
  min-height: 22px;
  font-size: 13px;
  color: #222;
}
.sme-table :deep(.el-input__wrapper.is-focus),
.sme-table :deep(.el-textarea__inner:focus) {
  box-shadow: none !important;
  background: #f2f7fd !important;
}
.sme-table :deep(.el-textarea__inner) { resize: none; line-height: 20px; }
.sme-table :deep(.el-input__inner) { height: 22px; line-height: 22px; }
.sme-qr-cell { text-align: center; }
.sme-card { border: 1px solid #333; border-radius: 2px; padding: 7px 8px; background: white; }
.sme-card-line { display: flex; align-items: baseline; text-align: left; font-size: 11px; line-height: 18px; }
.sme-card-line strong { flex: 1; min-width: 0; min-height: 14px; border-bottom: 1px solid #999; overflow-wrap: anywhere; }
.sme-card img, .sme-qr-empty { display: block; width: 80px; height: 80px; margin: 5px 0 0 auto; }
.sme-qr-empty { display: grid; place-items: center; padding: 4px; box-sizing: border-box; overflow-wrap: anywhere;
  border: 1px dashed #c4d2eb; color: #737d8e; font-size: 11px; }
.sme-qr-text { overflow-wrap: anywhere; font-size: 11px; line-height: 18px; }
.sme-sub { overflow-wrap: anywhere; text-align: center; color: #222; }
.sme-hint { font-size: 12px; color: #bfbfbf; }
.sme-file-cell { cursor: pointer; }
.sme-file-cell:hover { background: #fafafa; }
.sme-op { width: 34px; text-align: center; }
.sme-del { color: #c45656; cursor: pointer; }
.sme-add { margin-top: 6px; border: 1px dashed #b7d2ee; background: #fbfdff; color: #2b6cb0; text-align: center; padding: 8px; cursor: pointer; font-size: 13px; }
</style>
