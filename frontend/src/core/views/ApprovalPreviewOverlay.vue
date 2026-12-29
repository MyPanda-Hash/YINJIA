<template>
  <Teleport to="body">
    <div v-if="visible" class="apv-mask" :style="{ zIndex: overlayZIndex }" @click.self="emit('close')">
      <section class="apv-panel" :class="{ 'apv-approval': isApproval, 'apv-product': isProduct }" role="dialog" aria-modal="true" :aria-label="tt(titleText || '单据预览')">
        <!-- ① 页头：标题 + 计数 + 返回（返回放在**左侧**，符合「返回类按钮靠左」的导航习惯） -->
        <header class="apv-head">
          <div class="apv-head-main">
            <button class="apv-back" type="button" @click="emit('close')">
              <span aria-hidden="true">←</span> {{ tt('返回') }}
            </button>
            <div class="apv-titles">
              <h1 class="apv-title">{{ tt(titleText || '单据预览') }}</h1>
              <p class="apv-sub">
                {{ props.subject ? tt(props.subject) + ' · ' : '' }}{{ tt('按归属人筛选') }}
              </p>
            </div>
          </div>
          <div class="apv-head-act">
            <span class="apv-count">{{ tt('共') }} <b>{{ result.totalSize }}</b> {{ tt('条') }}</span>
            <el-pagination
              class="apv-pagination"
              layout="sizes, prev, pager, next"
              :hide-on-single-page="false"
              :page-sizes="[10, 20, 50, 100, 200]"
              :total="result.totalSize"
              :current-page="pageNo"
              :page-size="pageSize"
              :disabled="loading"
              :pager-count="5"
              @update:current-page="load"
              @update:page-size="setSize"
            />
          </div>
        </header>

        <div class="apv-bar">
          <el-radio-group :model-value="scope" class="apv-scope" @change="setScope">
            <el-radio-button value="mine">{{ tt('我的') }} ({{ result.scopeCounts.我的 }})</el-radio-button>
            <el-radio-button value="all">{{ tt('全部') }} ({{ result.scopeCounts.全部 }})</el-radio-button>
          </el-radio-group>
          <el-input v-model="draft.keyword" class="apv-search" clearable :placeholder="tt(searchHint)"
                    @keyup.enter="search" @clear="search">
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select
            :model-value="status"
            class="apv-sel"
            clearable
            :value-on-clear="''"
            :placeholder="tt('单据状态')"
            :aria-label="tt('单据状态')"
            @change="pickTree"
          >
            <el-option v-for="node in treeNodes" :key="node.key" :label="tt(node.label)" :value="node.key" />
          </el-select>
          <el-select
            v-if="gradeOptions.length"
            v-model="draft.grade"
            clearable
            class="apv-sel apv-bar-item"
            :placeholder="tt('项目等级')"
          >
            <el-option v-for="g in gradeOptions" :key="g" :label="g" :value="g" />
          </el-select>
          <div v-if="config.dateField" class="apv-date-range apv-bar-item">
            <span>{{ tt(config.dateField) }}</span>
            <el-date-picker
              v-model="draft.dateRange"
              type="daterange"
              value-format="YYYY-MM-DD"
              class="apv-date"
              :start-placeholder="tt('开始日期')"
              :end-placeholder="tt('结束日期')"
              unlink-panels
            />
          </div>
          <el-button type="primary" :loading="loading" @click="search">{{ tt('查询') }}</el-button>
          <el-button class="apv-bar-item" @click="resetFilter">{{ tt('重置') }}</el-button>
          <span class="apv-me apv-bar-item">
            {{ tt('当前登录人') }}：<b>{{ meName || '—' }}</b>
          </span>
        </div>

        <!-- ③ 内容：左侧「单据状态」分类树 + 右侧表格
             （2026-11-17 参考金蝶「商品列表」：左树给"看哪一类"、右表给"逐条比"） -->
        <div class="apv-body">
          <aside class="apv-tree" :aria-label="tt('按状态分类')">
            <div class="apv-tree-head">{{ tt('状态') }}</div>
            <ul class="apv-tree-list">
              <li
                v-for="n in treeNodes"
                :key="n.key || 'all'"
                class="apv-tree-item"
                :class="{ on: n.key === status }"
                :title="tt('在当前的「我的/全部」范围内按状态筛选')"
                @click="pickTree(n.key)"
              >
                <span class="apv-tree-label">{{ tt(n.label) }}</span>
                <span class="apv-tree-count">{{ n.count }}</span>
              </li>
            </ul>
          </aside>
          <div v-loading="loading" class="apv-table-wrap">
          <el-table
            v-if="result.list.length"
            :data="result.list"
            :row-key="previewRowKey"
            size="small"
            border
            height="100%"
            class="apv-table"
            @row-click="(row) => emit('jump', row)"
          >
            <el-table-column :label="tt('序号')" :width="isProduct ? 50 : 64" align="right">
              <template #default="{ $index }">
                <span class="apv-num">{{ (pageNo - 1) * pageSize + $index + 1 }}</span>
              </template>
            </el-table-column>
            <!-- 立项申请优先展示纸面编号、项目名称和申请日，跳转仍用内部单据编号。 -->
            <el-table-column
              v-for="c in cols"
              :key="c.key"
              :label="tt(c.label)"
              :min-width="c.minWidth || undefined"
              :width="previewColumnWidth(c)"
              :fixed="c.fixed"
              :align="c.kind === 'num' ? 'right' : c.fixed ? 'center' : undefined"
              show-overflow-tooltip
            >
              <template #default="{ row }">
                <span v-if="c.kind === 'status'" class="apv-chip" :class="'is-' + statusTone(row[c.key])">
                  {{ tt(String(row[c.key] || '—')) }}
                </span>
                <span v-else-if="c.kind === 'bom'" class="apv-chip apv-bom" :data-state="row[c.key]">
                  {{ tt(productBomStateLabel(row[c.key])) }}
                </span>
                <span v-else :class="c.kind === 'num' ? 'apv-num' : (previewCellText(row, c.key) ? '' : 'apv-muted')">
                  {{ previewCellText(row, c.key) || '—' }}
                </span>
              </template>
            </el-table-column>
            <!-- 操作列固定右侧：文字按钮（表格内面积小、视觉最弱） -->
            <el-table-column :label="tt('操作')" :width="isProduct ? 64 : isApproval ? 80 : 120" fixed="right" align="center">
              <template #default="{ row }">
                <el-button link type="primary" @click.stop="emit('jump', row)">
                  {{ tt('跳转') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-else-if="!loading" class="apv-empty">
            <p class="apv-empty-t">{{ tt('没有符合条件的单据') }}</p>
            <el-button v-if="scope === 'mine'" @click="setScope('all')">{{ tt('查看全部单据') }}</el-button>
            <el-button v-else @click="resetFilter">{{ tt('清空筛选') }}</el-button>
          </div>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage, useZIndex } from 'element-plus'
import { useApprovalPreview } from './useApprovalPreview'
import { productBomStateLabel } from './productBomApproval.js'
import { Search } from '@element-plus/icons-vue'
import { tt } from '@/i18n'
import { previewCellText, previewColumnsOf } from '@/core/panel/docPreview'

const props = defineProps({
  visible: { type: Boolean, default: false },
  fields: { type: Array, default: () => [] },
  baseQuery: { type: Object, default: () => ({}) },
  queryPreview: { type: Function, required: true },
  /** 当前登录人姓名（= 表头「申请立项人」/「编辑人」里的值，用来判「我申请的」） */
  me: { type: String, default: '' },
  /** 归属人字段名（按面板探测，2026-11-20）：立项=申请立项人 / 产品信息=编辑人 /
   *  样品单=申请 / 记录表=测试负责人 / 工艺清单=表单管理人…；探不到时=发起人。
   *  由父组件 resolvePreviewOwnerKey 统一算出，本组件只按这个键判「我的」。 */
  ownerKey: { type: String, default: '' },
  /** 副标题里的面板名（如「项目立项申请」「产品信息表」） */
  subject: { type: String, default: '' },
  /** 面板码：决定表格出哪些业务列（见 docPreview.PREVIEW_TABLE_COLUMNS） */
  panelCode: { type: String, default: '' },
  /** 浮层标题：产品信息表=产品信息查询 / 立项申请=立项查询 / 其余=单据预览（2026-11-19） */
  titleText: { type: String, default: '' },
});
const emit = defineEmits(['close', 'jump'])

const {
  config, result, treeNodes, draft, scope, status, loading, pageNo, pageSize,
  open, close, search, resetFilter, setScope, pickTree, setSize, load,
} = useApprovalPreview(props, error => ElMessage.error(error?.message || tt('加载失败')))
const gradeOptions = computed(() => config.value.gradeOptions)
const meName = computed(() => String(props.me || '').trim())

const isApproval = computed(() => props.panelCode === 'RD_APPROVAL')
const isProduct = computed(() => props.panelCode === 'RD_PROD_INFO')
// 英文 Pending approval 等长译文要留足标签宽度。
function previewColumnWidth(column) {
  if (column.kind === 'bom' && tt('待审批').length > 6) return 146
  return column.width || undefined
}

/**
 * 搜索提示按面板给（2026-11-19 产品信息表/立项申请各有专名；
 * 2026-11-20 其余研发面板统一用通用提示 —— 关键字本来就是**整行字段匹配**，
 * 写死「单据编号 / 客户名 / 申请立项人」会让人以为只能搜这三样）。
 */
const searchHint = computed(() => {
  const p = String(props.panelCode || '')
  if (p === 'RD_PROD_INFO') return '产品编号 / 产品名称 / 客户名称'
  if (isApproval.value) return '立项编号、项目名称、客户、申请人或单据编号'
  return '输入编号或任意内容快速筛选'
})

const cols = computed(() => {
  const fields = previewColumnsOf(props.panelCode, props.ownerKey)
  // 未指定状态列位置的面板沿用末列展示。
  return fields.some(c => c.kind === 'status') ? fields
    : [...fields, { key: '单据状态', label: '状态', width: 120, kind: 'status' }]
})

/**
 * 行键：单号键序走 previewCellText（单据编号 → 编号）。
 * X烧结工艺清单/共享文件库的表头没有「单据编号」，写死 row-key="单据编号" 会让多行同键
 * （Vue 只警告、表格高亮/滚动会错位）。
 */
function previewRowKey(row) {
  return previewCellText(row, '单据编号') || String(row?.id || '')
}

/** 状态胶囊配色：完成=绿 / 进行中=蓝 / 草稿等=灰（与列表页同一套语义） */
function statusTone(s) {
  const v = String(s || '')
  if (v === '已归档' || v === '已审核' || v === '已完成') return 'done'
  if (v === '会签中' || v === '审批中' || v === '待二级审批' || v === '待批准' || v === '修改中') return 'doing'
  return 'none'
}

// 日期和每页条数选择器的弹层共用 Element Plus 层级。
const { nextZIndex } = useZIndex()
const overlayZIndex = ref()
watch([() => props.visible, () => props.panelCode], ([visible]) => {
  if (!visible) return close()
  overlayZIndex.value = nextZIndex()
  open()
}, { immediate: true })
onBeforeUnmount(close)

/** Esc 关闭（全屏浮层的常规预期） */
function onKey(e) { if (e.key === 'Escape' && props.visible) emit('close') }
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>
<style scoped>
/* ═══ 全屏单据预览 ═══
   数值全部取自 antd 6.6.8 设计库：
   padding 24/16/8、controlHeight 32、borderRadius 6、fontSize 14/lineHeight 22、
   colorBorderSecondary #f0f0f0、colorFillQuaternary rgba(0,0,0,.02)。
   卡片 0 层 → 白底 + 1px 边框，**不加阴影**；层级靠边框与留白。 */
.apv-mask {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
  box-sizing: border-box;
}
.apv-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  max-width: 1440px;
  min-width: 0;
  background: #fff;
  border: 1px solid #f0f0f0;
  border-radius: 6px;
  overflow: hidden;
  box-sizing: border-box;
}

/* ① 页头：返回在左，标题居中偏左，右侧计数 */
.apv-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 24px;
  border-bottom: 1px solid #f0f0f0;
  flex: none;
}
.apv-head-main { display: flex; align-items: center; gap: 16px; min-width: 0; }
/* 返回按钮：默认态（非主按钮），控件高 32、圆角 6 */
.apv-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  background: #fff;
  color: rgba(0, 0, 0, 0.88);
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
  flex: none;
  transition: border-color 0.15s, color 0.15s;
}
.apv-back:hover { border-color: #1677ff; color: #1677ff; }
.apv-back:focus-visible { outline: 2px solid #1677ff; outline-offset: 1px; }
.apv-titles { min-width: 0; }
.apv-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: rgba(0, 0, 0, 0.88); }
.apv-sub { margin: 2px 0 0; font-size: 12px; line-height: 20px; color: rgba(0, 0, 0, 0.45); }
.apv-head-act { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.apv-count { font-size: 13px; color: rgba(0, 0, 0, 0.45); }
.apv-count b { color: rgba(0, 0, 0, 0.88); font-variant-numeric: tabular-nums; }

/* ② 筛选区 */
.apv-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  max-height: 35vh;
  overflow-y: auto;
  flex-wrap: wrap;
  padding: 16px 24px;
  border-bottom: 1px solid #f0f0f0;
  flex: none;
}
.apv-scope { flex: none; }
.apv-bar .el-button + .el-button { margin-left: 0; }
.apv-pagination { max-width: 100%; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.apv-search { width: 320px; max-width: 100%; }
.apv-approval .apv-search { width: 360px; }
.apv-product .apv-search { width: 260px; }
.apv-date-range {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  flex-wrap: wrap;
  color: var(--el-text-color-regular);
  font-size: 14px;
}
.apv-me { font-size: 13px; color: rgba(0, 0, 0, 0.45); }
.apv-me b { color: rgba(0, 0, 0, 0.88); font-weight: 600; }

/* ③ 内容区：左「状态树」+ 右表格（2026-11-17 参考金蝶「商品列表」）
   树宽 200px 固定；表格占余下全部并内部滚动。
   取值仍是设计库：borderRadius 6 / colorBorderSecondary #f0f0f0 / padding 8·12 */
.apv-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 16px 24px 24px;
  box-sizing: border-box;
  display: flex;
  gap: 16px;
  flex-direction: row;
}
.apv-tree {
  flex: none;
  width: 200px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid #f0f0f0;
  border-radius: 6px;
  overflow: hidden;
  background: #fff;
}
.apv-tree-head {
  flex: none;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 20px;
  color: rgba(0, 0, 0, 0.45);
  border-bottom: 1px solid #f0f0f0;
  background: rgba(0, 0, 0, 0.02);
}
.apv-tree-list { flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0; padding: 4px; list-style: none; }
.apv-tree-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  line-height: 22px;
  color: rgba(0, 0, 0, 0.88);
}
.apv-tree-item:hover { background: rgba(0, 0, 0, 0.04); }
.apv-tree-item.on { background: #e6f4ff; color: #1677ff; font-weight: 600; }
.apv-tree-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.apv-tree-count {
  flex: none;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.45);
  font-variant-numeric: tabular-nums;
}
.apv-tree-item.on .apv-tree-count { color: #1677ff; }
.apv-table-wrap { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.apv-table { flex: 1 1 auto; min-height: 0; }
/* 查询栏控件宽度：下拉 140、日期 260，避免把一行挤爆 */
.apv-sel { width: 154px; max-width: 100%; }
.apv-date-range :deep(.el-date-editor) { width: 260px; max-width: 100%; }
/* 数字列右对齐 + 等宽（设计库硬规则） */
.apv-num { font-variant-numeric: tabular-nums; color: rgba(0, 0, 0, 0.88); }
.apv-no { font-variant-numeric: tabular-nums; letter-spacing: 0.2px; }
.apv-muted { color: rgba(0, 0, 0, 0.25); }

/* 状态胶囊：完成=绿 / 进行中=蓝 / 其它=灰 */
.apv-chip {
  display: inline-block;
  padding: 0 8px;
  line-height: 22px;
  border-radius: 4px;
  font-size: 12px;
  border: 1px solid transparent;
}
.apv-chip.is-done, .apv-bom[data-state="APPROVED"] { color: #389e0d; background: #f6ffed; border-color: #b7eb8f; }
.apv-product .apv-chip { padding: 0 5px; line-height: 20px; }
.apv-bom[data-state="PENDING"] { color: #975606; background: #fffbe6; border-color: #ffe58f; }
.apv-bom[data-state="CHANGED"] { color: #ad2102; background: #fff2e8; border-color: #ffbb96; }
.apv-chip.is-doing { color: #0958d9; background: #e6f4ff; border-color: #91caff; }
.apv-chip.is-none, .apv-bom[data-state="EMPTY"] { color: rgba(0, 0, 0, 0.45); background: #fafafa; border-color: #f0f0f0; }

/* 空态：标题 + 一句话说明 + 一个可点的下一步（不是裸的「暂无数据」） */
.apv-empty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px dashed #f0f0f0;
  border-radius: 6px;
  padding: 32px;
}
.apv-empty-t { margin: 0; font-size: 14px; line-height: 22px; color: rgba(0, 0, 0, 0.88); font-weight: 600; }


/* 响应式三档：1440 / 768 / 375 都不得横向溢出 */
@media (max-width: 1440px) {
  .apv-approval .apv-tree, .apv-product .apv-tree { width: 148px; }
  .apv-product .apv-body { padding-inline: 16px; gap: 12px; }
}
@media (min-width: 901px) and (max-width: 1340px) {
  .apv-mask:has(.apv-product) { padding-inline: 10px; }
  .apv-product .apv-tree { width: 128px; }
}
@media (max-width: 600px) {
  .apv-product :deep(.el-table-fixed-column--right:not(:last-child)) { position: static; }
}
@media (max-width: 900px) {
  /* 窄屏：树改成横向一排，不占满高度 */
  .apv-body { flex-direction: column; }
  .apv-tree, .apv-approval .apv-tree { width: 100%; max-height: 132px; }
  .apv-tree-list { display: flex; flex-wrap: wrap; gap: 4px; }
}
@media (max-width: 768px) {
  .apv-mask { padding: 0; }
  .apv-panel { border-radius: 0; border: none; }
  .apv-head { padding: 12px 16px; flex-wrap: wrap; gap: 8px; }
  .apv-bar { padding: 12px 16px; gap: 8px; }
  .apv-body { padding: 12px 16px 16px; }
  .apv-search { width: 100%; }
  .apv-me { width: 100%; }
}
</style>
