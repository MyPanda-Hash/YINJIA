<template>
  <div class="tas-page projects" v-if="access.view">
    <div class="tas-toolbar">
      <div class="tas-head">
        <span class="tas-title">{{ tt('项目汇总表') }}</span>
        <span v-if="dataTime" class="tas-datatime">{{ tt('数据时间') }}<em>{{ dataTime }}</em></span>
        <el-button v-if="access.exportable" class="tas-export" type="success" plain size="small" :icon="Download"
                   :disabled="loading || !rows.length" :loading="exporting" @click="exportExcel">
          {{ tt('导出 Excel') }}
        </el-button>
      </div>
      <div class="tas-controls">
        <span>{{ tt('申请立项日期') }}</span>
        <DateRangeQuery v-model="filters.range" clearable />
        <el-select v-model="filters.level" size="small" class="project-filter" clearable :placeholder="tt('项目等级')"
                   :aria-label="tt('项目等级')">
          <el-option v-for="level in levels" :key="level" :value="level" :label="tt(level)" />
        </el-select>
        <el-select v-model="filters.status" size="small" class="project-filter" clearable :placeholder="tt('立项状态')"
                   :aria-label="tt('立项状态')">
          <el-option v-for="status in statuses" :key="status" :value="status" :label="tt(status)" />
        </el-select>
        <el-input v-model="filters.keyword" class="project-search" size="small" clearable
                  :placeholder="tt('项目、单号、客户或人员')" @keyup.enter="load" />
        <el-checkbox v-if="access.plans" v-model="filters.overdue" size="small">{{ tt('只看阶段逾期') }}</el-checkbox>
        <el-button size="small" type="primary" :icon="Search" :loading="loading" @click="load">{{ tt('查询') }}</el-button>
        <el-button size="small" @click="reset">{{ tt('重置') }}</el-button>
      </div>
    </div>

    <el-alert v-if="error" type="error" show-icon :closable="false" :title="error" />
    <template v-else>
      <div class="tas-stats">
        <span v-for="(count, key) in stats" :key="key" class="tas-stat"
              :class="{ 'is-item': key === '立项申请数', 'is-wait': key === '阶段逾期项目数' && count }">
          <em>{{ tt(key) }}</em><b>{{ count }}</b>
        </span>
        <span class="tas-tip">{{ tt('按立项申请汇总，排除空白草稿和作废单。未填申请立项日期时使用单据日期。') }}</span>
      </div>
      <section class="tas-body" v-loading="loading">
        <el-table :data="pageRows" size="small" stripe border row-key="立项单号"
                  :empty-text="tt('没有符合条件的立项申请')" scrollbar-always-on max-height="64vh">
          <el-table-column v-for="[key, width] in columns" :key="key" :min-width="width" :label="tt(key)"
                           :fixed="key === '项目编号'" :show-overflow-tooltip="key !== '实施计划单号'">
            <template #default="{ row }">
              <el-link v-if="key === '项目编号'" type="primary" underline="never"
                       @click="openDoc(APPLICATION, row.立项单号)">{{ row.项目编号 }}</el-link>
              <el-tag v-else-if="key === '立项状态'" :type="statusTag(row.立项状态)" size="small">
                {{ tt(row.立项状态) }}
              </el-tag>
              <template v-else-if="key === '实施计划单号'">
                <div class="project-plan" v-for="plan in row.计划" :key="plan.单号">
                  <el-link type="primary" underline="never" @click="openDoc(PLAN, plan.单号)">{{ plan.单号 }}</el-link>
                  <small>{{ tt(plan.状态) }}</small>
                </div>
                <span v-if="!row.计划.length">—</span>
              </template>
              <span v-else :class="{ late: key === '阶段完成' && (row.逾期阶段 || row.计划待核) }">
                {{ projectCell(row, key, tt) || '—' }}
              </span>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination v-if="rows.length > pageSize" v-model:current-page="page" :page-size="pageSize"
                       :total="rows.length" layout="total, prev, pager, next, jumper" background small />
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onActivated, onDeactivated, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Download, Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { canViewPanel } from '@core/auth/panelAccess'
import DateRangeQuery from '@core/ui/DateRangeQuery.vue'
import { queryFormDataList, rdFlowUsers } from '@/business/engine'
import { useUserStore } from '@/stores/user'
import { tt } from '@/i18n'
import { statusTag } from './labSummary.js'
import {
  APPLICATION, PLAN, filterProjects, loadProjects, projectCell, projectColumns, projectStats, summaryAccess,
} from './projectSummary.js'

const user = useUserStore()
const router = useRouter()
const access = computed(() => summaryAccess(user))
const records = shallowRef([])
const loading = ref(false)
const exporting = ref(false)
const dataTime = ref('')
const error = ref('')
const defaults = () => ({ range: [], status: '', level: '', keyword: '', overdue: false })
const filters = reactive(defaults())
const levels = computed(() => [...new Set(records.value.map(row => row.项目等级).filter(Boolean))].sort())
const statuses = computed(() => [...new Set(records.value.map(row => row.立项状态).filter(Boolean))])
const rows = computed(() => filterProjects(records.value, filters))
const columns = computed(() => projectColumns(access.value.plans))
const stats = computed(() => projectStats(rows.value, access.value.plans))
const page = ref(1)
const pageSize = 50
const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(filters, () => { page.value = 1 })

function reset() {
  Object.assign(filters, defaults())
}

// 从原单切回时保留筛选条件和页码，但重新取数，防止旧请求完成得晚、覆盖新结果。
let revision = 0
async function load() {
  const requestId = ++revision
  loading.value = true
  error.value = ''
  try {
    const list = await loadProjects(user, queryFormDataList, rdFlowUsers)
    if (requestId !== revision) return
    if (!list) throw new Error(tt('未取全单据，无法汇总，请重新查询'))
    records.value = list
    page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.value.length / pageSize)))
    dataTime.value = new Date().toLocaleString()
  } catch (e) {
    if (requestId !== revision) return
    records.value = []
    dataTime.value = ''
    error.value = e?.response?.data?.message || e?.message || tt('加载失败')
  } finally {
    if (requestId === revision) loading.value = false
  }
}

let active = false
onActivated(() => { active = true; load() })
onDeactivated(() => { active = false })

// 权限刷新可能发生在页签保持打开时。清空旧数据，避免从已隐藏的计划信息命中检索。
watch([() => access.value.view, () => access.value.plans], () => {
  revision++
  records.value = []
  dataTime.value = ''
  filters.overdue = false
  if (active && access.value.view) load()
})

function openDoc(panel, docNo) {
  if (!docNo || !canViewPanel(user, panel)) return
  router.push({ path: '/panelx/list/' + panel, query: { docNo } })
}

async function exportExcel() {
  if (!access.value.exportable || !rows.value.length || exporting.value) return
  exporting.value = true
  try {
    const XLSX = await import('xlsx')
    if (!access.value.exportable || !rows.value.length) return
    const title = tt('项目汇总表')
    const data = [columns.value.map(([key]) => tt(key)),
      ...rows.value.map(row => columns.value.map(([key]) => projectCell(row, key, tt)))]
    const sheet = XLSX.utils.aoa_to_sheet(data)
    sheet['!cols'] = columns.value.map(([, width]) => ({ wpx: width }))
    sheet['!autofilter'] = { ref: sheet['!ref'] }
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, title)
    XLSX.writeFile(book, title + '.xlsx')
  } catch (e) {
    ElMessage.error(e?.message || tt('导出失败'))
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped src="./labSummary.css"></style>
<style scoped>
.projects { background: var(--t-content-bg); }
.tas-toolbar, .tas-stats, .tas-body { background: var(--t-card-bg); border-color: var(--t-border); }
.tas-title, .tas-stat b { color: var(--t-text-1); }
.tas-datatime, .tas-datatime em, .tas-stat, .tas-tip, .project-plan small { color: var(--t-text-2); }
.tas-stat.is-item b { color: var(--t-primary); }
.tas-stat.is-wait b, .late { color: var(--el-color-danger); }
.tas-stat em { font-style: normal; }
.tas-controls { color: var(--t-text-2); font-size: 13px; }
.project-filter { width: 145px; }
.project-search { width: 246px; max-width: 100%; }
.tas-head { flex-wrap: wrap; align-items: center; }
.tas-body { padding-top: 14px; min-width: 0; }
.project-plan { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.el-pagination { justify-content: flex-end; margin-top: 12px; }
</style>
