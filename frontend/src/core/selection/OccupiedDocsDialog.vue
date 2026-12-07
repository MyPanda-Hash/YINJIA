<template>
  <!-- 占用单据弹窗(2026-12-12 客户口径「双击能看是哪几张单占着,点单号能跳过去」)。
       只读展示:列这一行被哪几张**未转ERP 的采购入库单 / 未生入库的送料暂收单**占着,
       点单号跳那张单(面板列表带 ?docNo= 直接定位)。不新建页面、不改任何数据。 -->
  <el-dialog
    :model-value="modelValue"
    :title="tt('占用单据')"
    width="520px"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="odd">
      <div v-if="subtitle" class="odd-sub">{{ subtitle }}</div>
      <div v-if="!docs.length" class="odd-empty">{{ tt('这一行没有被在途单据占用') }}</div>
      <div v-for="d in docs" :key="d" class="odd-item">
        <el-button link type="primary" class="odd-no" @click="jump(d)">{{ d }}</el-button>
        <span class="odd-panel">{{ panelLabel(d) }}</span>
      </div>
      <div v-if="docs.length" class="odd-tip">
        {{ tt('这些单还没转ERP / 还没生成入库单，所以金蝶看不到它们占的量；转ERP（或作废）后占用自动释放') }}
      </div>
    </div>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">{{ tt('关闭') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { occupiedDocPanel } from '@core/selection/orderPending'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 占用单号数组(见 orderPending.occupiedDocsOf) */
  docs: { type: Array, default: () => [] },
  /** 触发这一行的摘要(行号 + 物料编码),纯展示 */
  subtitle: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'jump'])

const router = useRouter()
const docs = computed(() => (props.docs || []).filter(Boolean))

/** PI-… = 采购入库单、SL-… = 送料暂收单;认不出的前缀原样给空(只显示单号) */
function panelLabel(docNo) {
  const panel = occupiedDocPanel(docNo)
  if (panel === 'PURCHASE_IN') return tt('采购入库单')
  if (panel === 'QC_RECV') return tt('送料暂收单')
  return ''
}

/**
 * 跳到那张单。
 *
 * ⚠ 用 `?docNo=` 而不是 `?focus=`(2026-12-12):`?focus=` 只在本面板**已加载的当前页**里按单号找下标
 * (见 core/panel/docFocus.js),跨面板跳到采购入库单时目标单多半不在第一页 ⇒ 落在列表默认视图,
 * 看着就是"没跳"。跨页打开某张单的正确口径是 `?docNo=`(applyDocNoQuery → 条件 _docNo),
 * 这条规矩与 core/views/panelxDocNoJump.test.js 同一份。
 *
 * ⚠ `jump` 事件必须发给宿主弹窗,让宿主自己关掉(2026-12-12 实测):
 * 分批送料/生单窗是 `append-to-body` 的,路由换到目标面板后**它不会跟着卸载**
 * (PanelxList 同组件复用),实测跳过去目标单被这张大窗整个盖住 ⇒ 看着像"没跳"。
 */
function jump(docNo) {
  const panel = occupiedDocPanel(docNo)
  if (!panel) {
    ElMessage.warning(tt('这张单的单号前缀不认识，无法跳转'))
    return
  }
  emit('update:modelValue', false)
  emit('jump', docNo)
  router.push({ path: `/panelx/list/${panel}`, query: { docNo } })
}
</script>

<style scoped>
.odd {
  font-size: 13px;
}
.odd-sub {
  color: #606266;
  margin-bottom: 10px;
}
.odd-empty {
  color: #909399;
  padding: 8px 0;
}
.odd-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px dashed #ebeef5;
}
.odd-no {
  font-size: 14px;
  padding: 0;
}
.odd-panel {
  color: #909399;
  font-size: 12px;
}
.odd-tip {
  margin-top: 12px;
  color: #909399;
  font-size: 12px;
  line-height: 1.6;
}
</style>
