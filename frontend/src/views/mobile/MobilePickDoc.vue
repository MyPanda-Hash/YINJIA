<!-- 仓库按单扫码登记本轮实发。生产请领、出库审核、退料各有独立入口。 -->
<template>
  <div class="mp" :class="{ 'is-readonly': readOnly }">
    <div class="mp-top">
      <span class="mp-back" @click="goBack">‹</span>
      <div class="mp-head">
        <span class="mp-title">{{ tt('仓库发料') }}</span>
        <span class="mp-sub2">{{ doc.工单号 }}<i v-if="doc.工单行号"> #{{ doc.工单行号 }}</i></span>
      </div>
      <span v-if="doc.id" class="mp-state" :class="{ done: isDone }">{{ tt(issueState(doc)) }}</span>
      <!-- 刷新(2026-11-01):仓管审批、别处退料之后,这张单的状态要靠它拉最新 -->
      <el-button class="mp-refresh" size="small" :loading="loading" :disabled="busy" @click="refreshDoc">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>
    <PickRecallNotice v-if="!readOnly && doc.id && Number(doc.id) === docId" :key="docId"
      :doc-id="docId" :busy="busy || printing" :editing="editing"
      @reload="onRecall" @visible="recallOpen = $event" />

    <!-- 只读提示(2026-10-30:从开单工作台点进来,只能看不能操作) -->
    <div v-if="readOnly" class="mp-ro">
      {{ tt('只读查看，请在仓库发料中操作') }}
    </div>

    <!-- 抬头 -->
    <!-- 🔴 2026-11-04 用户口径:「生产领料和生成工单领料这两个面板的**主物料**都没有标明
         物料编码和规格型号和计量单位,信息不完全」。
         ⇒ 抬头里的产品 = 这张单的主物料,编码/规格型号/计量单位三件套必须和明细行同一口径
           (原来只有「规格」且名称不统一、编码与单位压根没显示)。 -->
    <section v-if="doc.id" class="mp-card">
      <div class="mp-kv"><span>{{ tt('工单号') }}</span><b>{{ doc.工单号 }}<i v-if="doc.工单行号"> #{{ doc.工单行号 }}</i></b></div>
      <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ doc.产品名称 || wo.产品名称 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ doc.产品编号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('规格型号') }}</span><b>{{ wo.规格型号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('计量单位') }}</span><b>{{ wo.计量单位 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('生产线') }}</span><b>{{ wo.生产线 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('领料单号') }}</span><b class="mono">{{ doc.领料单号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('类型') }}</span><b>{{ tt(doc.领料类型 || '组装') }}</b></div>
      <div class="mp-kv">
        <span>{{ tt('领料部门') }}</span>
        <b>{{ doc.领料部门名称 || doc.领料部门 || '—' }}</b>
      </div>
      <div v-if="!isMix" class="mp-kv">
        <span>{{ tt('批次号') }}</span>
        <b class="num">
          {{ doc.批次号 || 1 }}
          <span v-if="doc.历史批次" class="mp-flag">{{ tt('历史批次') }}</span>
        </b>
      </div>
      <div class="mp-kv">
        <span>{{ tt('发料进度') }}</span>
        <b v-if="isMix && mixProgress" class="num" :class="{ ok: mixDone }">
          {{ mixProgress }}
          <span v-if="doc.超领" class="mp-flag">{{ tt('超发') }}</span>
        </b>
        <b v-else class="num">{{ tt('发齐项数') }} {{ doc.领满项数 || 0 }} / {{ doc.需求项数 || doc.物料项数 || 0 }}</b>
        <span class="mp-times">{{ tt('已提交{n}次').replace('{n}', String(rounds.filter(r => !r.作废).length)) }}</span>
      </div>
      <div v-if="rounds.length" class="mp-rounds">
        <div
          v-for="r in rounds"
          :key="r.轮次"
          class="mp-round"
          :class="{ 'is-void': r.作废 }"
        >
          <span class="mp-round-seq">{{ tt('第{n}轮').replace('{n}', String(r.轮次 || 1)) }}</span>
          <span class="mono">{{ r.领料单号 }}</span>
          <span v-if="isMix && singleUnit" class="num">{{ fmtWeight(r.数量合计, singleUnit) }} {{ weightUnit(singleUnit) }}</span>
          <span class="mp-round-t">{{ r.提交时间 || '' }}</span>
          <span v-if="r.作废" class="mp-flag">{{ tt('已作废') }}</span>
          <span v-else>{{ tt(r.已审批 ? '已审核' : '待审核') }}</span>
        </div>
      </div>
    </section>

    <section v-if="doc.id && doc.revision && !readOnly && !isDone" class="mp-card">
      <div v-if="recallStale" class="mp-warn">{{ tt('已保留未写入的内容。请记下数量，刷新后重新扫码。') }}</div>
      <div class="mp-sec">
        <span>{{ tt('扫物料码 · 发料') }}</span>
        <span v-if="cur" class="mp-sec-ok">{{ cur.编码 }}</span>
      </div>
        <div class="mp-row">
          <el-input
            ref="matInput"
            :disabled="busy"
            v-model="matText"
            @input="pending = null; cur = null; scanInfo = null"
            :placeholder="tt('扫物料码或输入物料编码')"
            size="large"
            clearable
            @keyup.enter="scanMaterial"
          />
          <el-button size="large" :loading="matLoading" :disabled="busy || recallStale" @click="scanMaterial">{{ tt('查询') }}</el-button>
          <el-button v-if="nativeScan" size="large" :disabled="busy || recallStale" @click="scanInto">{{ tt('扫码') }}</el-button>
        </div>

        <SubstitutionTargets v-if="pending" :pending="pending" @choose="scanMaterial" @cancel="cancelLock" />
        <div v-if="cur" class="mp-mat">
          <div class="mp-mat-main">
            <div class="mp-mat-name">{{ cur.名称 || cur.编码 }}</div>
            <SubstitutionInfo :row="cur" pick />
            <div class="mp-mat-meta">
              {{ cur.编码 }} · {{ cur.规格 || '—' }} · {{ unitOf(cur) || '—' }}
            </div>
          </div>
          <div class="mp-mat-stock">
            <b class="num">{{ shown(cur, cur.可用总量) }}</b>
            <span>{{ tt('可用总量') }}</span>
          </div>
        </div>

        <!-- 二维码里带的批次/数量 + 连带出来的仓库(2026-12-02 用户口径
             「物料码会带批次号和数量,要显示他们的信息,最好可以连带出仓库信息。但是不影响实际逻辑」)
             ⇒ 纯展示:领多少、扣哪几批仍由勾选 + 本次数量决定。 -->
        <ScanCodeInfo v-if="scanInfo" v-bind="scanInfo" :kilograms="isMix" />

        <!-- 解锁区(2026-10-30):扫到物料才出现;「写入」或「取消」后**重新锁定**回到扫码 -->
        <template v-if="cur">
          <div class="mp-hint">
            {{ tt('请领') }} {{ shown(cur, cur.BOM用量) }} · {{ tt('已发（含待审）') }} {{ shown(cur, pickedShownQty(cur)) }}
            · {{ tt('待发') }} {{ shown(cur, remainingPick(cur)) }} {{ unitOf(cur) }}
          </div>
          <div v-if="exceedsRequest(cur, curQty)" class="mp-warn">
            {{ tt('超发') }} {{ shown(cur, round4(curQty - remainingPick(cur))) }} {{ unitOf(cur) }}
          </div>
          <div class="mp-row mp-qty">
            <span class="mp-qty-label">{{ tt('本轮实发') }}</span>
            <el-input-number
              v-model="shownQty"
              :disabled="busy"
              :min="0"
              :step="1"
              size="large"
              controls-position="right"
              @click="clearPrefilledQty"
              @change="onQtyChange"
            />
            <span class="mp-qty-unit">{{ unitOf(cur) || '' }}</span>
            <el-button type="primary" size="large" :loading="saving" :disabled="busy || !canSave" @click="saveQty">
              {{ tt('写入') }}
            </el-button>
            <el-button size="large" :disabled="busy" @click="cancelLock">{{ tt('取消') }}</el-button>
          </div>

          <!-- 批次勾选(2026-11-28 用户口径:「可勾选,按勾选的批次号再进行自动填入和排序,
               自动填入数量,按顺序扣批次号。并且把 PC0000 放在最上面」):
               · **只有勾上的批次参与本次出库**,数量由「本次」按顺序自动填(PC0000 → 日期在前);
               · 取消勾选就重算,勾选不够本次数量时提示「还差 X」,可再勾别的批次;
               · PC0000(金蝶不分批商品的默认批号)固定排最上面 —— 现场真正的货压在这一批上。 -->
          <div v-if="batchRows.length" class="mp-batches">
            <div class="mp-batches-head">
              <span class="mp-bh-lot">
                <el-checkbox
                  :disabled="busy"
                  :model-value="batchAllOn === true"
                  :indeterminate="batchAllOn === 'indeterminate'"
                  :title="tt('全选')"
                  @change="onBatchCheckAll"
                />
                <span>{{ tt('批号') }}</span>
              </span>
              <span class="mp-bh-wh">{{ tt('仓库') }}</span>
              <span class="mp-bh-avail">{{ tt('可用') }}</span>
              <span class="mp-bh-qty">{{ tt('本次') }}</span>
            </div>
            <div
              v-for="(b, i) in batchRows"
              :key="i"
              class="mp-batch-row"
              :class="{
                'is-checked': b.checked,
                'is-scanned': b.scanned,
                'is-skip': skipScanned && b.scanned && round4(b.qty) <= 0,
              }"
            >
              <span class="mp-bh-lot">
                <el-checkbox :disabled="busy" :model-value="b.checked" @change="(v) => onBatchCheck(i, v)" />
                <span class="mp-batch-lot" :class="{ mono: !!b.lot }">{{ b.lot || tt('无批次') }}</span>
                <span v-if="isDefaultLot(b.lot)" class="mp-batch-default" :title="tt('默认批（金蝶不分批商品的批号）')">
                  {{ tt('默认批') }}
                </span>
                <span v-if="b.scanned" class="mp-batch-scan">{{ tt('扫到') }}</span>
              </span>
              <span class="mp-bh-wh">{{ b.warehouse || '—' }}</span>
              <span class="mp-bh-avail num">{{ shown(cur, b.avail) }}</span>
              <span class="mp-bh-qty num">{{ b.qty > 0 ? shown(cur, b.qty) : '—' }}</span>
            </div>
            <div v-if="shortage > 0" class="mp-warn">
              {{ tt('库存不够') }}:{{ tt('还差') }} {{ shown(cur, shortage) }} {{ unitOf(cur) }}
              · {{ tt('可再勾选别的批次') }}
            </div>
            <!-- 2026-12-02 用户口径「可以不领这项批次号的料,但是标黄」:
                 扫到的那一批这次没出库 ⇒ 标黄提醒(只提醒,不拦提交)。 -->
            <div v-else-if="skipScanned" class="mp-warn mp-warn-skip">
              {{ tt('扫到的这一批') }}{{ scannedLotText }}{{ tt('本轮不发此批次') }}
            </div>
            <div v-else-if="nonFifo" class="mp-warn">{{ tt('当前不是先进先出,已写进明细备注') }}</div>
          </div>
        </template>

      <div v-if="!cur && !pending" class="mp-hint">
        {{ tt('扫码后可分次发料。库存不足时，确认发料仓库后可继续。') }}
      </div>
    </section>

    <section v-if="doc.id" class="mp-card" :class="{ 'mp-lines': !isDone && !readOnly && doc.revision }">
      <div class="mp-sec">
        <span>{{ tt('发料明细') }}</span>
        <span class="mp-sec-num">{{ rows.length }}</span>
      </div>
      <div v-if="!rows.length" class="mp-empty">{{ tt('没有明细') }}</div>
      <div
        v-for="r in rows"
        :key="r.行号"
        class="mp-line"
        :class="{ 'is-cur': (cur && cur.原物料编号 === r.编码) || (curRow && curRow.编码 === r.编码), 'is-ro': rowLocked }"
        @click="!rowLocked && pickRow(r)"
      >
        <span class="mp-line-dot" :class="{ on: pickedShownQty(r) > 0 }"></span>
        <div class="mp-line-main">
          <div class="mp-line-name">
            {{ r.名称 || r.编码 }}
            <!-- 半成品(2026-11-16):编码含 **TB,本厂不入库 ⇒ 只显示、不领料、可跳过 -->
            <span v-if="r.半成品" class="mp-semi">{{ tt('半成品·免领') }}</span>
          </div>
          <!-- 🔴 2026-11-04 用户口径:「表头是要带物料编码和规格型号和计量单位的,信息不完全」。
               原来是「编码 · 规格 · 批号」挤成一行小字,手机上一挤就看不全;改成三行标签对,
               编码/规格型号/单位各自成列,缺值显示 — (不省略行,避免看着像"没这个信息")。 -->
          <dl class="mp-line-fields">
            <div><dt>{{ tt('物料编码') }}</dt><dd>{{ r.编码 || '—' }}</dd></div>
            <div><dt>{{ tt('规格型号') }}</dt><dd>{{ r.规格 || '—' }}</dd></div>
            <div><dt>{{ tt('计量单位') }}</dt><dd>{{ unitOf(r) || '—' }}</dd></div>
            <template v-if="r.批号"><div><dt>{{ tt('批号') }}</dt><dd>{{ r.批号 }}</dd></div></template>
            <!-- 仓库(2026-11-24):明细已按 仓库+批号 分行,这一行到底从哪个仓出的必须看得见 -->
            <template v-if="r.仓库"><div><dt>{{ tt('仓库') }}</dt><dd>{{ r.仓库 }}</dd></div></template>
          </dl>
          <SubstitutionInfo :row="r" pick :closed="isDone" />
          <el-button v-if="isMix && !readOnly && !isDone && r.数量 > 0 && (r.可替代料.length || (r.实际物料编号 && r.实际物料编号 !== r.编码))"
                     link type="danger" :disabled="rowLocked || !!cur || !!pending"
                     @click.stop="clearDraft(r)">{{ tt('清除本轮暂存') }}</el-button>
          <!-- 批次分摊(2026-11-24):这一料从哪几个 仓库/批号 出的、各多少。
               提交后生产领料单按这份分摊**逐批拆明细行**(不同批次号和仓库分开记录),
               所以页面上必须先让人看得见"这批多少、那仓多少"。 -->
          <div v-if="r.批次明细.length > 1" class="mp-line-batches">
            <span v-for="(b, i) in r.批次明细" :key="i" class="mp-line-batch">
              <i>{{ b.批号 || tt('无批次') }}</i>
              <em v-if="b.仓库"> · {{ b.仓库 }}</em>
              <b class="num">{{ shown(r, b.数量) }}</b>
            </span>
          </div>
        </div>
        <div class="mp-line-qty">
          <div class="mp-q-row">
            <span class="mp-q-lab">{{ tt('请领') }}</span>
            <b class="num">{{ shown(r, r.BOM用量) }}</b><i>{{ unitOf(r) }}</i>
          </div>
          <template v-if="!r.半成品">
            <div v-if="r.已审核发料数量 == null" class="mp-q-row" :class="{ ok: !remainingPick(r) }">
              <span class="mp-q-lab">{{ tt('已发（含待审）') }}</span>
              <b class="num">{{ shown(r, pickedShownQty(r)) }}</b><i>{{ unitOf(r) }}</i>
            </div>
            <template v-else>
              <div class="mp-q-row" :class="{ ok: !remainingPick(r) && !r.待审核数量 }">
                <span class="mp-q-lab">{{ tt('已审核发料') }}</span>
                <b class="num">{{ shown(r, r.已审核发料数量) }}</b><i>{{ unitOf(r) }}</i>
              </div>
              <div v-if="r.待审核数量 > 0" class="mp-q-row">
                <span class="mp-q-lab">{{ tt('待审核') }}</span>
                <b class="num">{{ shown(r, r.待审核数量) }}</b><i>{{ unitOf(r) }}</i>
              </div>
            </template>
            <div v-if="pickedShownQty(r) > r.BOM用量" class="mp-q-row excess">
              <span class="mp-q-lab">{{ tt('超发') }}</span>
              <b class="num">{{ shown(r, pickedShownQty(r) - r.BOM用量) }}</b><i>{{ unitOf(r) }}</i>
            </div>
            <div v-else class="mp-q-row">
              <span class="mp-q-lab">{{ tt(isDone && remainingPick(r) > 0 ? '未发' : '待发') }}</span>
              <b class="num">{{ shown(r, remainingPick(r)) }}</b><i>{{ unitOf(r) }}</i>
            </div>
            <div v-if="!isDone" class="mp-q-row" :class="{ zero: !r.数量, excess: exceedsRequest(r, r.数量) }">
              <span class="mp-q-lab">{{ tt('本轮实发') }}</span>
              <b class="num">{{ shown(r, r.数量) }}</b><i>{{ unitOf(r) }}</i>
            </div>
          </template>
        </div>
      </div>
    </section>

    <div v-if="doc.id && !readOnly" class="mp-foot">
      <div v-if="cur" class="mp-hint">{{ tt('请先写入或取消本轮实发数量') }}</div>
      <div v-else-if="draft.excess && !isDone" class="mp-warn">
        {{ draft.excess.编码 }} · {{ tt('超发') }}
        {{ shown(draft.excess, round4(draft.excess.数量 - remainingPick(draft.excess))) }} {{ unitOf(draft.excess) }}
      </div>
      <el-button size="large" :loading="printing" @click="reprint">{{ tt('打印二维码') }}</el-button>
      <template v-if="!isDone">
        <el-button type="primary" size="large" :loading="submitting"
          :disabled="!canSubmit" @click="submit">{{ tt('提交本轮发料') }}</el-button>
        <el-button size="large" :loading="closing" :disabled="!canClose" @click="closeRound">{{ tt('结单') }}</el-button>
      </template>
      <el-button v-else-if="doc.可重开" :disabled="busy || !doc.revision" :loading="closing" @click="reopenRound">{{ tt(doc.完成方式 === '结单' ? '撤销结单' : '继续发料') }}</el-button>
    </div>
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, nextTick, ref, watch } from 'vue'
import { displayWeight, fmtWeight, sourceWeight, weightUnit } from '@/business/mobileWeight'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { parseMaterialCode } from '@/business/scanCode'
import { focusScanNow } from '@/business/scanFocus'
import { makeBatchRows, allocateScannedFirst, reallocate, pickedShownQty, remainingPick,
  suggestedPick, exceedsRequest, issueDraft, issueDraftPayload, issueState, issueParts, fmtQty, round4, isNonFifo } from '@/business/mobilePick'
import { isDefaultLot, checkAll, allCheckedState, skippedScanned } from '@/business/batchAlloc'
import ScanCodeInfo from './ScanCodeInfo.vue'
import PickRecallNotice from './PickRecallNotice.vue'
import { substitutionError, substitutionScan } from '@/business/materialSubstitution'
import SubstitutionInfo from './SubstitutionInfo.vue'
import SubstitutionTargets from './SubstitutionTargets.vue'
import { printWoQr } from '@/business/print-formats'
import { queueToPrintStation, PRINT_TYPE_PICK_SLIP } from '@/business/printStation'

const route = useRoute()
const router = useRouter()

// 跟随路由切单，避免 keep-alive 展示上一张的进度和暂存数量。
const docId = computed(() => Number(route.query.id) || 0)

const readOnly = computed(() => String(route.query.readOnly || '') === '1')
const doc = ref({})
const wo = ref({})
const rows = ref([])

const matInput = ref(null)
const matText = ref('')
const matLoading = ref(false)
/** 整页加载态(刷新按钮用) */
const loading = ref(false)
const cur = ref(null)
const pending = ref(null)
// 入库、出库分摊始终使用原单位。只在混料发料的展示和输入边界换算。
const curQty = ref(0)
let qtyPrefilled = false
const currentUnit = computed(() => cur.value?.单位)
const shownQty = computed({
  get: () => curQty.value == null || !isMix.value ? curQty.value : displayWeight(curQty.value, currentUnit.value),
  set: value => {
    qtyPrefilled = false
    curQty.value = isMix.value ? sourceWeight(value, currentUnit.value) : value
    // 清空和重新输入时同步更新「本次」，避免失焦前误报库存不够。
    recalcBatches()
  },
})
const unitOf = row => isMix.value ? weightUnit(row.单位) : row.单位
const shown = (row, qty) => isMix.value ? fmtWeight(qty, row.单位) : fmtQty(qty)
/** 被点中的明细行(只用于高亮与提示,不解锁 —— 见 pickRow 注释) */
const curRow = ref(null)
const batchRows = ref([])
/**
 * 这次扫的物料码里带的信息(2026-12-02):批号 / 数量 / 连带出来的仓库与该批可用量。
 * **只做展示**(用户口径「不影响实际逻辑」)—— 扣哪几批仍由勾选 + 本次数量决定。
 */
const scanInfo = ref(null)
const saving = ref(false)
const submitting = ref(false)
const printing = ref(false)
const errText = ref('')
const okText = ref('')

const nativeScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scan)

const isDone = computed(() => String(doc.value.状态 || '') === '已完成')

/** 领料类型(2026-12-11):混料 = 一张单反复领;组装 = 每批一张、每张分轮领 */
const isMix = computed(() => String(doc.value.领料类型 || '') === '混料')
/** 领料轮次列表(每轮一张材料出库单;方案 §3.3.1) */
const rounds = computed(() => (Array.isArray(doc.value.轮次) ? doc.value.轮次 : []))
// 老轮次只有原始合计，跨单位的值不能当公斤显示。发料进度按逐行明细计算。
const singleUnit = computed(() => {
  const units = new Set(rows.value.filter(r => !r.半成品).map(r => r.单位))
  return units.size === 1 ? [...units][0] : ''
})
const mixProgress = computed(() => {
  const lines = rows.value.filter(r => !r.半成品)
  if (!lines.length || lines.some(r => unitOf(r) !== 'kg')) return ''
  const sum = key => Number(lines.reduce((n, r) => n + displayWeight(r[key], r.单位), 0).toFixed(7))
  return [sum('已提交数量'), '/', sum('BOM用量'), 'kg'].join(' ')
})
/** 混料是否已领满(按数量) */
const mixDone = computed(() => Number(doc.value.需求数量合计) > 0
  && Number(doc.value.可领数量合计) === 0)
/** 结单中(混料「结单」按钮的 loading,与「提交本批」分开) */
const closing = ref(false)

const recallOpen = ref(false)
const recallStale = ref(false)
const editing = computed(() => !!(matText.value || cur.value || pending.value))
const busy = computed(() => loading.value || matLoading.value || saving.value || submitting.value || closing.value || recallOpen.value)
const rowLocked = computed(() => busy.value || recallStale.value || !doc.value.id || !doc.value.revision || readOnly.value || isDone.value)
const draft = computed(() => issueDraft(rows.value))
const canSave = computed(() => !recallStale.value && cur.value && Number.isFinite(curQty.value)
  && (curQty.value > 0 || (curQty.value === 0 && cur.value.当前数量 > 0)))
const canSubmit = computed(() => !rowLocked.value && !cur.value && !pending.value && draft.value.count > 0)
const canClose = computed(() => !rowLocked.value && !cur.value && !pending.value && !draft.value.count)
const shortage = computed(() => round4((Number(curQty.value) || 0) - batchRows.value.reduce((s, b) => s + round4(b.qty), 0)))
/** 表头「全选批次」勾选框状态:全勾 true / 全不勾 false / 一半 indeterminate */
const batchAllOn = computed(() => allCheckedState(batchRows.value))
const nonFifo = computed(() => isNonFifo(batchRows.value))
/**
 * 扫到的那一批这次没出库(别的批次有量)⇒ 标黄提醒。
 * 纯展示,不参与提交判定(用户口径「可以不领这项批次号的料,但是标黄」)。
 */
const skipScanned = computed(() => skippedScanned(batchRows.value))
/** 被跳过的那一批批号(提示语里点名,空则只说"这一批") */
const scannedLotText = computed(() => {
  const hit = batchRows.value.find((b) => b.scanned)
  return hit && hit.lot ? `(${hit.lot})` : ''
})

function clearMsg() { errText.value = ''; okText.value = '' }
function errMsgOf(e) { return substitutionError(e?.response?.data?.message || e?.message || '', tt) }

function goBack() { router.push(readOnly.value ? '/panelx/list/MOBILE_PICK_CREATE' : '/panelx/list/MOBILE_PICK') }

onMounted(() => {
  bindScan()
  loadDoc()
})

/** 本页的扫码回调(具名,便于按引用撤销别人的绑定) */
function onScanResult(code, ok) { if (ok && code) applyScan(code) }

function bindScan() {
  if (typeof window !== 'undefined') window.__yjScanResult = onScanResult
}

/**
 * 回到本页时自动重拉(2026-11-01)。
 *
 * <p>keep-alive 会保留实例,从别处回来时 onMounted 不再执行;
 * 而"仓管批了没""别处退了多少"都是**外部**改的状态,不重拉就一直是旧的。
 * 首次挂载已由 mounted 加载,这里跳过以免开页面发两次请求。
 *
 * <p>🔴 2026-11-02:激活时**必须重新绑定本页的扫码回调**。全局只有一个
 * `window.__yjScanResult` 槽,三个手机页都会覆盖它;从明细返回列表时
 * 若是本页的回调还留在槽里,列表页扫工单码会被按"物料"找 ⇒ 报"找不到"。
 */
let activatedOnce = false
onActivated(() => {
  bindScan()
  if (!activatedOnce) { activatedOnce = true; return }
  if (!editing.value) loadDoc()
})

// 切单或切换只读模式时清除当前单据及其暂存状态。
watch([docId, readOnly], () => {
  pendingToken = ''
  doc.value = {}
  wo.value = {}
  rows.value = []
  loadDoc()
})

/** 清掉扫码区与解锁态的临时状态(切单 / 提交后都用它) */
function softReset() {
  matText.value = ''
  pending.value = null
  cur.value = null
  curRow.value = null
  scanInfo.value = null
  batchRows.value = []
  curQty.value = 0
  clearMsg()
}

onDeactivated(() => {
  try { if (window.__yjScanResult === onScanResult) delete window.__yjScanResult } catch { /* ignore */ }
})

onBeforeUnmount(() => {
  try { if (window.__yjScanResult === onScanResult) delete window.__yjScanResult } catch { /* ignore */ }
})

function scanInto() {
  if (!(window.YjNative && typeof window.YjNative.scan === 'function')) {
    errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入')
    return
  }
  try { window.YjNative.scan() } catch { errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入') }
}

function applyScan(code) {
  if (rowLocked.value) return
  const raw = String(code == null ? '' : code).trim()
  const p = parseMaterialCode(raw)
  if (!p.ok) { errText.value = tt('这个码里没有物料编码'); return }
  matText.value = p.code
  // 🔴 2026-12-01 修:这里原来传的是 `p.batch` —— 把**批号当成原始码**再解析一遍,
  //   于是 code 变成 `20261130`,扫完直接报
  //   「物料 20261130 不在本单的领料明细里」(点「查询」把输入框里的编码再查一次才正常,
  //   但那样会丢掉码里带的批号)。正确做法是把**整串原始码**交给 scanMaterial,
  //   由它自己解析出 编码 / 批号 / 每箱数量。
  scanMaterial(raw)
}

// 退回后的版本不能直接用于提交旧数据。保留仍在手输的数量，用户刷新或取消输入后再换版本。
function onRecall() {
  if (editing.value) recallStale.value = true
  else loadDoc()
}
watch(editing, value => { if (!value && recallStale.value) loadDoc() })

async function refreshDoc() {
  if (busy.value) return
  await loadDoc()
  if (!errText.value) {
    okText.value = tt('已刷新')
    setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
  }
}

// 只采用最后一次加载结果。写操作捕获原单据对象及其版本，异步确认后也不能串单。
let loadVersion = 0
async function loadDoc() {
  const version = ++loadVersion
  const id = docId.value
  recallStale.value = false
  softReset()
  if (!id) {
    loading.value = false
    errText.value = tt('没有指定单据，请从仓库发料列表打开')
    return
  }
  loading.value = true
  try {
    const res = await request.get('/px/mobilePick/doc', { params: { id } })
    if (version !== loadVersion) return
    const d = unwrapStrict(res)
    if (doc.value.revision !== d.revision) pendingToken = ''
    doc.value = d
    wo.value = d.工单 || {}
    rows.value = (d.领料明细 || []).map(normalize)
    if (!readOnly.value && !d.revision) errText.value = tt('单据版本缺失，请刷新后重试')
  } catch (e) {
    if (version !== loadVersion) return
    doc.value = {}
    rows.value = []
    errText.value = errMsgOf(e) || tt('加载单据失败')
  } finally {
    if (version === loadVersion) {
      loading.value = false
      nextTick(() => matInput.value?.focus?.())
    }
  }
}

function currentDoc(base) {
  return base === doc.value && Number(base.id) === docId.value && !readOnly.value && !loading.value
}

function normalize(l) {
  const q = Number(l?.数量) || 0
  return {
    行号: String(l?.行号 ?? ''),
    明细id: l?.明细id ?? null,
    编码: String(l?.编码 ?? '').trim(),
    名称: String(l?.名称 ?? '').trim(),
    可替代料: Array.isArray(l?.可替代料) ? l.可替代料 : [],
    实际物料编号: String(l?.实际物料编号 || '').trim(),
    实际物料名称: String(l?.实际物料名称 || '').trim(),
    替代领料记录: Array.isArray(l?.替代领料记录) ? l.替代领料记录 : [],
    规格: String(l?.规格 ?? '').trim(),
    单位: String(l?.单位 ?? '').trim(),
    仓库: String(l?.仓库 ?? '').trim(),
    仓库编码: String(l?.仓库编码 ?? '').trim(),
    数量: round4(q),
    已提交数量: round4(l?.已提交数量 || 0),
    已审核发料数量: l?.已审核发料数量 == null ? null : round4(l.已审核发料数量),
    待审核数量: round4(l?.待审核数量 || 0),
    批号: String(l?.批号 ?? '').trim(),
    明细备注: String(l?.明细备注 ?? '').trim(),
    BOM用量: Number(l?.BOM用量) || 0,
    // 批次分摊(2026-11-24):本次这一料跨了哪些 仓库+批号、各多少 —— 提交后生产领料单
    // 就是按这份分摊**逐批拆明细行**的,所以页面上也要逐批显示
    批次明细: (Array.isArray(l?.批次明细) ? l['批次明细'] : []).map((b) => ({
      仓库: String(b?.仓库 ?? '').trim(),
      仓库编码: String(b?.仓库编码 ?? '').trim(),
      批号: String(b?.批号 ?? '').trim(),
      数量: round4(b?.数量 || 0),
    })),
    // 半成品(后端按编码含 **TB 判定,2026-11-16):只显示不领料、可跳过
    半成品: !!l?.['半成品'],
  }
}

/**
 * 点明细行 = **只做提示,不解锁**(2026-10-30 用户报障:
 * 「电脑端点击就可以添加领料了」—— 原来这里直接 `matText = 编码; scanMaterial()`,
 * 等于**点一下就把料"扫"进去了**,绕过了"必须扫物料码才解锁"的口径)。
 *
 * <p>现在:点一行只把它**高亮**(让人看清是哪个料),并提示"请扫物料码",
 * 解锁仍然只能靠扫物料码 / 扫码枪录码。手机上点行还有意义(看信息),
 * 电脑上点行不会误触发带料。
 */
function pickRow(r) {
  if (rowLocked.value) return
  // 半成品点了不进入扫码/填数(它不入库、不需要领料),只给一句说明
  if (r.半成品) {
    errText.value = `${tt('这一行是半成品（编码含 **TB），本厂不入库、不需要领料，直接跳过即可')}：${r.编码}`
    return
  }
  curRow.value = r
  okText.value = `${tt('请扫物料码')} ${r.实际物料编号 || r.编码} · ${r.实际物料名称 || r.名称}`
}

/**
 * 扫物料码 / 手输编码 → 后端校验并回可用量(领料)。
 *
 * <p>2026-12-02:物料标识卡二维码现在是 `公司代码@物料编码[@批号[@每箱数量]]`
 * ⇒ 这里**先解析**:物料编码照旧送后端查库存;批号仍只用于"排序优先"(口径不变);
 * 批号与每箱数量**只做展示**({@link ScanCodeInfo} 信息条),用户口径「不影响实际逻辑」。
 *
 * @param {string} [rawArg] 原始码(相机扫/壳回传会给);不传、或不是字符串(如回车事件对象)就用输入框里的
 */
async function scanMaterial(rawArg, selected) {
  if (rowLocked.value) return
  const base = doc.value
  const arg = typeof rawArg === 'string' ? rawArg.trim() : ''
  const raw = arg || String(matText.value || '').trim()
  const parsed = parseMaterialCode(raw)
  const code = parsed.ok ? parsed.code : raw
  const scanBatch = parsed.ok ? String(parsed.batch || '').trim() : ''
  // 码里的数量(每箱数量):老码没有 ⇒ 0,信息条里那一格不显示
  const scanQty = parsed.ok ? Number(parsed.boxQty) || 0 : 0
  clearMsg()
  pending.value = null
  cur.value = null
  curRow.value = null
  batchRows.value = []
  scanInfo.value = null
  if (!code) { errText.value = tt('请先扫描或输入物料编码'); return }
  const match = isMix.value ? substitutionScan(rows.value, code, raw, selected) : {}
  if (match.pending) { pending.value = match.pending; return }
  matLoading.value = true
  try {
    const res = await request.post('/px/mobilePick/scanMaterial', {
      id: base.id, code, batch: scanBatch, side: 'pick', 原物料编号: match.original,
    })
    if (!currentDoc(base)) return
    const d = unwrapStrict(res)
    cur.value = {
      编码: d.编码, 名称: d.名称, 规格: d.规格, 单位: d.单位,
      原物料编号: d.原物料编号 || match.original || code, 原物料名称: d.原物料名称,
      仓库: d.仓库, 仓库编码: d.仓库编码,
      可用总量: Number(d.可用总量 ?? d.允许上限) || 0,
      BOM用量: Number(d.BOM用量) || 0,
      已提交数量: pickedShownQty(d),
      当前数量: Number(d.当前数量) || 0,
    }
    batchRows.value = makeBatchRows(Array.isArray(d.批次) ? d.批次 : [], scanBatch)
    // 码里信息条(2026-12-02):批号/数量照实显示,并按「物料+批号」连带出那一批的仓库与可用量。
    //   码里没带批号 ⇒ 仓库/可用留空(不臆造),只显示物料编码。
    const hit = scanBatch ? batchRows.value.find((b) => b.lot === scanBatch) : null
    scanInfo.value = {
      code: String(cur.value.编码 || code),
      batch: scanBatch,
      qty: scanQty > 0 ? scanQty : null,
      warehouse: hit ? hit.warehouse : '',
      avail: hit ? hit.avail : null,
      unit: cur.value.单位 || '',
      notFound: !!scanBatch && !hit,
    }
    curQty.value = suggestedPick(d)
    qtyPrefilled = true
    // 扫完物料先按规则**默认勾选**(够本次数量为止;码里带批号 ⇒ 那一批最先),再按顺序填数量
    autoSelectBatches()
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('查询物料失败')
  } finally {
    matLoading.value = false
    // PDA 连扫(2026-11-16):扫完(命中/报错都算)光标回到物料扫码框;
    //   扫中后要填数量,「写入」成功后 saveQty / cancelLock 里各自再落一次
    // 扫码后立即点进数量框时，不抢走正在录入的焦点。
    focusScanNow(() => document.activeElement?.closest('.mp-qty') ? null : matInput.value, { delay: 120 })
  }
}

// 每次扫码只清一次预填值。手输或点过加减后保留修改，空值不能当作 0 写入并删除暂存。
function clearPrefilledQty(event) {
  if (!qtyPrefilled || busy.value || !event.target.closest('.el-input')) return
  shownQty.value = null
}

// 扫码时默认数量为 0 可能没有勾选。等数量输入完成再按完整数量选批，已有勾选保持不变。
function onQtyChange() {
  if (!batchRows.value.some((b) => b.checked)) autoSelectBatches()
}

/**
 * 扫到物料后的**默认勾选**:按顺序勾到「够本次数量」为止(不够就有货的全勾)。
 * 码里带了批号 ⇒ 那一批排最前(用户扫的就是这一批)。
 */
function autoSelectBatches() {
  const r = allocateScannedFirst(batchRows.value, curQty.value)
  batchRows.value = r.rows
}

/** 勾选 / 数量变了 → 按顺序重算「本次」,勾选状态保持不变 */
function recalcBatches() {
  const firstLot = String((batchRows.value.find((b) => b.scanned) || {}).lot || '').trim()
  const r = reallocate(batchRows.value, round4(Number(curQty.value) || 0), { firstLot })
  batchRows.value = r.rows
}

/** 勾 / 取消勾某一批:整行参与或退出本次出库,数量随即重算 */
function onBatchCheck(i, on) {
  const next = batchRows.value.slice()
  if (!next[i]) return
  next[i] = { ...next[i], checked: !!on }
  batchRows.value = next
  recalcBatches()
}

/** 表头全选 / 全不选(批次多的物料不用一行行点) */
function onBatchCheckAll(on) {
  batchRows.value = checkAll(batchRows.value, !!on)
  recalcBatches()
}

/** 覆盖该物料本轮暂存量。已提交的轮次不参与重写。 */
async function saveQty() {
  if (rowLocked.value || !canSave.value) return
  const base = doc.value
  const material = cur.value
  const qty = round4(curQty.value)
  saving.value = true
  clearMsg()
  try {
    recalcBatches()
    const batches = issueParts(batchRows.value, qty, cur.value)
    if (!batches) { errText.value = tt('请先选择发料仓库或批次'); return }
    if (shortage.value > 0) {
      const last = batches.at(-1)
      try {
        await ElMessageBox.confirm(
          tt('可用量不足，差额仍从以下仓库发出') + ' ' + last.仓库 + ' ' + last.批号 + ' · ' + shown(material, last.数量) + ' ' + unitOf(material),
          tt('库存不够'), { type: 'warning' })
      } catch { return }
    }
    await writeDraft(base, material.编码, material.原物料编号, qty, batches)
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('写入数量失败')
  } finally {
    saving.value = false
    nextTick(() => matInput.value?.focus?.())
  }
}

// 规则被停用后仍能按原料清除未提交的实物，不要求重扫已经不合规的替代料。
async function clearDraft(row) {
  if (rowLocked.value || cur.value || pending.value) return
  const base = doc.value
  const code = row.实际物料编号 || row.编码
  saving.value = true
  try {
    try {
      await ElMessageBox.confirm([code, shown(row, row.数量), unitOf(row)].join(' '), tt('清除本轮暂存'), {
        type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消'),
      })
    } catch { return }
    await writeDraft(base, code, row.编码, 0, [])
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('写入数量失败')
  } finally {
    saving.value = false
  }
}

async function writeDraft(base, actual, original, qty, batches) {
  if (!currentDoc(base)) return
  const res = await request.post('/px/mobilePick/setQty', issueDraftPayload(base, actual, original, qty, batches))
  if (!currentDoc(base)) return
  const d = unwrapStrict(res)
  pendingToken = ''
  if (!d.revision) { await loadDoc(); return }
  rows.value = (d.领料明细 || []).map(normalize)
  doc.value = { ...base, revision: d.revision, 物料项数: d.物料项数, 已领项数: d.已领项数 }
  softReset()
  okText.value = [qty > 0 ? tt('已写入') : tt('已清除本轮暂存'), actual].join(' ')
}

function cancelLock() {
  softReset()
  nextTick(() => matInput.value?.focus?.())
}

/** 打印工单二维码:优先发打印站点,没在线站点就用本机打印层 */
async function reprint() {
  printing.value = true
  clearMsg()
  try {
    const res = await request.post('/px/mobilePick/reprint', { id: docId.value })
    const payload = (res.data?.data || res.data || {}).打印 || {}
    // 类型 = 生产领料单(2026-11-04):服务端按类型派单,只有勾了这个类型的电脑才会出纸
    const queued = await queueToPrintStation({ ...payload, 类型: PRINT_TYPE_PICK_SLIP, 来源: 'mobilePick.doc' })
    // 2026-11-16 打印缓存:服务端**收了**就算成功(代理掉线时单子进缓存,回来补打),
    //   所以判 queued 而不是 online —— 否则掉线时手机上再打一遍,现场就是两张纸。
    if (queued && queued.queued) { okText.value = queued.message || tt('已发送到打印电脑'); return }
    // 没有电脑订阅/开关关着 ⇒ 退回本机打印层(现场至少打得出来)
    if (queued && queued.message) errText.value = queued.message
    await printWoQr(payload)
  } catch (e) {
    errText.value = errMsgOf(e) || tt('打印失败')
  } finally {
    printing.value = false
  }
}

// 请求失败沿用轮次键，切单、改量或确认成功后再更换。
let pendingToken = ''
async function submit() {
  if (!canSubmit.value) return
  const base = doc.value
  submitting.value = true
  try {
    try {
      await ElMessageBox.confirm(
        tt('本轮将生成一张待审核的生产领料单，剩余数量可分次发料。确定提交？'),
        tt('提交本轮发料'),
        { confirmButtonText: tt('确定提交'), cancelButtonText: tt('取消'), type: 'warning' },
      )
    } catch { return }
    if (!currentDoc(base)) return
    clearMsg()
    pendingToken ||= newRoundToken()
    const res = await request.post('/px/mobilePick/submit', {
      id: base.id, revision: base.revision, roundToken: pendingToken,
    })
    if (!currentDoc(base)) return
    const d = unwrapStrict(res)
    pendingToken = ''
    ElMessage.success(d.状态 !== '已完成' ? tt('本轮已提交，可继续发料') : tt('已提交:生产领料单已生成'))
    await loadDoc()
    if (Number(doc.value.id) === Number(base.id)) okText.value = tt('已提交') + ' ' + (d.领料单号 || '')
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('提交失败')
  } finally {
    submitting.value = false
  }
}

async function reopenRound() {
  if (busy.value || !doc.value.可重开 || !doc.value.revision || readOnly.value) return
  const base = doc.value
  closing.value = true
  try {
    try { await ElMessageBox.confirm(tt('重开后，未发部分将重新占用请领额度。'), tt('继续发料')) } catch { return }
    if (!currentDoc(base)) return
    await request.post('/px/mobilePick/reopen', { id: base.id, revision: base.revision })
    if (currentDoc(base)) await loadDoc()
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('操作失败')
  } finally {
    closing.value = false
  }
}

async function closeRound() {
  if (!canClose.value) return
  const base = doc.value
  closing.value = true
  try {
    try {
      await ElMessageBox.confirm(
        tt('结单后将释放未发的请领数量。确定结单？'), tt('结单'),
        { confirmButtonText: tt('确定结单'), cancelButtonText: tt('取消'), type: 'warning' },
      )
    } catch { return }
    if (!currentDoc(base)) return
    await request.post('/px/mobilePick/close', { id: base.id, revision: base.revision })
    if (!currentDoc(base)) return
    ElMessage.success(tt('已结单'))
    await loadDoc()
  } catch (e) {
    if (currentDoc(base)) errText.value = errMsgOf(e) || tt('结单失败')
  } finally {
    closing.value = false
  }
}

/**
 * 生成一个**轮次幂等键**(台账id + uuid)。
 *
 * <p>为什么放前端:后端每次请求都可能是"同一次点击的重发"(连点、断网重试),
 * 只有客户端知道"这是不是同一个动作"。后端用 `(台账id, 幂等键)` 的唯一索引兜底(方案 §3.3.2)。
 */
function newRoundToken() {
  const uuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${docId.value}-${uuid}`
}
</script>

<style scoped src="./MobilePickDoc.css"></style>
