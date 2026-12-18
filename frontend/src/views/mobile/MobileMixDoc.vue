<template>
  <div class="mp">
    <div class="mp-top">
      <span class="mp-back" @click="goBack">‹</span>
      <div class="mp-head">

        <span class="mp-title">{{ readOnly ? (head.单号 || tt('混料单')) : tt('混料单') }}</span>
        <span class="mp-sub2">{{ head.工单号 }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></span>
      </div>
      <span class="mp-state" :class="{ done: readOnly }">{{ readOnly ? tt('已完成') : tt('未完成') }}</span>
      <!-- 刷新:秤/别人改的状态/打印次数都靠它拉最新(与生产领料单同一个理由) -->
      <el-button class="mp-refresh" size="small" :loading="loading" :disabled="matLoading || saving || submitting" @click="refreshDoc">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <!-- 只读提示:已保存的混料单只做核对;这一工单行还有料没混完,底栏可直接「继续下一锅」 -->
    <div v-if="readOnly" class="mp-ro">
      {{ tt('已提交的混料单只能查看;这一工单行还有剩余时,底栏「继续下一锅」接着配下一锅;「去称重 / 打半成品标」接着做半成品') }}
    </div>

    <section class="mp-card">
      <div class="mp-kv"><span>{{ tt('工单号') }}</span><b>{{ head.工单号 || '—' }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></b></div>
      <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ head.产品名称 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ head.产品编码 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('规格型号') }}</span><b>{{ head.规格型号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('计量单位') }}</span><b>{{ weightUnit(head.计量单位) || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('生产线') }}</span><b>{{ head.生产线 || '—' }}</b></div>

      <div class="mp-kv"><span>{{ tt('配方版本号') }}</span><b class="mono">{{ head.配方版本号 || '—' }}</b></div>
      <div v-if="!readOnly" class="mp-kv"><span>{{ tt('排产数量') }}</span><b class="num">{{ fmtQty(head.排产数量) }}</b></div>
      <!-- 未完成时还没有本锅单号(提交才生成),这里显示的是**这张工单行上一锅**已保存的号 -->
      <div v-if="!readOnly" class="mp-kv">
        <span>{{ tt('混料主单号') }}</span>
        <b class="mono">{{ head.混料主单号 || tt('未生成') }}</b>
      </div>
      <div class="mp-kv">
        <span>{{ readOnly ? tt('混料单号') : tt('上锅记录号') }}</span>
        <b class="mono">{{ head.单号 || (readOnly ? '—' : tt('未生成')) }}</b>
      </div>
      <div class="mp-kv">
        <span>{{ tt('混料进度') }}</span>
        <b class="num" :class="{ ok: progress.ok }">{{ progress.done }} / {{ progress.total }}</b>
      </div>

      <template v-if="readOnly">
        <div class="mp-kv"><span>{{ tt('配料批次号') }}</span><b class="mono">{{ head.配料批次号 || '—' }}</b></div>
        <div class="mp-kv">
          <span>{{ tt('本锅混料重量') }}</span>
          <b class="num">{{ head.混料重量 > 0 ? fmtQty(head.混料重量) + ' kg' : '—' }}</b>
        </div>
        <div class="mp-kv">
          <span>{{ tt('混料批次') }}</span>
          <b class="num">{{ head.混料批次 > 0 ? `${tt('第')} ${head.混料批次} ${tt('锅')}` : '—' }}</b>
        </div>
      </template>
    </section>

    <section v-if="lastBatch" class="mp-card mp-batch-done">
      <div class="mp-sec">
        <span>{{ tt('本锅已提交') }}</span>
        <span class="mp-sec-num">{{ tt('第') }} {{ lastBatch.混料批次 }} {{ tt('锅') }}</span>
      </div>
      <div class="mp-kv"><span>{{ tt('配料批次号') }}</span><b class="mono">{{ lastBatch.配料批次号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('混料记录号') }}</span><b class="mono">{{ lastBatch.单据编号 || '—' }}</b></div>
      <div class="mp-kv">
        <span>{{ tt('本锅计划重量') }}</span>
        <b class="num">{{ fmtQty(lastBatch.混料重量) }} kg</b>
      </div>
      <div v-if="lastBatch.实际用量合计 != null" class="mp-kv">
        <span>{{ tt('本锅实投重量') }}</span>
        <b class="num">{{ fmtQty(lastBatch.实际用量合计) }} kg</b>
      </div>
      <div class="mp-kv">
        <span>{{ tt('剩余应投合计') }}</span>
        <b class="num">{{ fmtQty(lastBatch.剩余应投合计) }} kg</b>
      </div>
      <div class="mp-row mp-done-actions">
        <el-button type="primary" size="large" @click="goSemiPrintBy(lastBatch.单据编号)">
          {{ tt('去称重 / 打半成品标') }}
        </el-button>
        <el-button v-if="!lastBatch.是否混完" size="large" @click="continueNext">
          {{ tt('继续下一锅') }}
        </el-button>
      </div>
      <div class="mp-hint">
        {{ lastBatch.是否混完
          ? tt('本工单行的料已经全部混完：去称这一锅的半成品、打标识卡即可')
          : tt('剩余物料可继续下一锅，本锅半成品可先称重打标。') }}
      </div>
    </section>

    <section v-if="!readOnly" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('分锅混料') }}</span>
        <span class="mp-sec-num">{{ tt('第') }} {{ (head.已混批次 || 0) + 1 }} {{ tt('锅') }}</span>
      </div>
      <div class="mp-kv"><span>{{ tt('整单应投合计') }}</span><b class="num">{{ mixSummary(head.整单应投合计) }} kg</b></div>
      <div class="mp-kv"><span>{{ tt('已投合计') }}</span><b class="num">{{ fmtQty(head.已投合计) }} kg</b></div>
      <div class="mp-kv"><span>{{ tt('剩余应投合计') }}</span><b class="num">{{ mixSummary(head.剩余应投合计) }} kg</b></div>
      <div class="mp-row mp-weight">
        <span class="mp-qty-label">{{ tt('最大混料重量') }}</span>
        <el-input
          ref="weightInput"
          v-model="maxWeightText"
          :disabled="matLoading || saving || submitting"
          size="large"
          clearable
          inputmode="decimal"
          :placeholder="tt('如 50（kg）')"
          @input="onWeightInput"
        />
      </div>
      <div v-if="invalidLimit" class="mp-foot-note">{{ tt('请输入有效锅重，最多四位小数') }}</div>
      <div v-else class="mp-batch-info">
        <span>{{ tt('本锅混料重量') }} <b>{{ mixSummary(head.本批混料重量) }} kg</b></span>
        <span>
          {{ tt('上一锅配料批次号') }} <b class="mono">{{ head.上次配料批次号 || '—' }}</b>
        </span>
      </div>
      <div class="mp-hint">
        {{ tt('留空按全部剩余量计算。已投料的本锅可在本页刷新后恢复锅重。') }}
        {{ tt('同一天、同一工单行，全部原料和批次与上一锅一致时沿用配料批次号。') }}
      </div>
      <!-- 2026-12-10 用户口径:「实际投的重量会存在些许偏差值……剩余应投合计要按前面实际投的重量计算,
           而不是填写的理论最大混料重量」⇒ 剩余/已投一律取电子秤实投,不按计划量(这句是给现场看的解释) -->
      <div class="mp-hint">
        {{ tt('已投合计 / 剩余应投合计按前面各锅的实投(电子秤)计算,不按填写的最大混料重量') }}
      </div>
    </section>

    <!-- 扫码区:只在未完成(可作业)时出现;已保存的单整块不渲染 -->
    <section v-if="!readOnly" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('扫物料码 · 确认投料') }}</span>
        <span v-if="cur" class="mp-sec-ok">{{ cur.编码 }}</span>
      </div>

      <!-- 电子秤(与生产领料的唯一硬件差别):只读实时读数,稳定才允许确认,页面不提供任何手输入口 -->
      <div class="mp-scale" :class="{ live: scaleOk }">
        <div class="mp-scale-main">
          <span class="mp-scale-label">{{ tt('台车电子秤') }}</span>
          <span class="mp-scale-num">{{ scaleText }}</span>
          <span class="mp-scale-hint">{{ scaleHint }}</span>
        </div>
      </div>

      <div class="mp-row">
        <el-input
          ref="matInput"
          v-model="matText"
          :disabled="matLoading || saving || submitting"
          @input="pending = null; cur = null"
          :placeholder="tt('扫物料码或输入物料编码')"
          size="large"
          clearable
          @keyup.enter="scanMaterial"
        />
        <el-button size="large" :loading="matLoading" @click="scanMaterial">{{ tt('查询') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>

      <SubstitutionTargets v-if="pending" :pending="pending" @choose="scanMaterial" @cancel="cancelLock" />
      <template v-if="cur">
        <div class="mp-mat">
          <div class="mp-mat-main">
            <div class="mp-mat-name">{{ cur.名称 || cur.编码 }}</div>
            <SubstitutionInfo :row="cur" />
            <div class="mp-mat-meta">
              {{ cur.编码 }} · {{ cur.规格 || '—' }} · {{ weightUnit(cur.单位) || '—' }}
              · {{ tt('物料批次') }} {{ cur.批号 || '—' }}
              · {{ tt('称量目标') }} {{ fmtWeight(cur.称量目标, cur.单位) }} · {{ tt('累计实投') }} {{ fmtWeight(cur.实投, cur.单位) }}
              <div v-if="cur.工艺比例">{{ tt('工艺比例') }} {{ cur.工艺比例 }}</div>
              <div v-if="cur.允许下限 != null">{{ tt('允许范围') }} {{ rangeText(cur) }}</div>
            </div>
          </div>
          <div class="mp-mat-stock">
            <b class="num">{{ fmtWeight(Math.abs(cur.待投), cur.单位) }}</b>
            <span>{{ cur.待投 < 0 ? tt('超出应投') : tt('待投') }} {{ weightUnit(cur.单位) }}</span>
          </div>
        </div>
        <div v-if="cur.实投 > 0" class="mp-qty-tip warn">{{ tt('只称本次新增的净重，确认后计入本锅累计实投。') }}</div>
        <div class="mp-row mp-qty">
          <span class="mp-qty-label">{{ tt('本秤净重') }}</span>
          <!-- 只能看不能改:数字直接跟着电子秤跳,避免手抄/手改把实际用量写歪 -->
          <div
            class="mp-live"
            :class="{ ok: scaleOk, zero: !(liveQty > 0) }"
            data-test="mix-live-qty"
          >
            <b class="num">{{ liveQty > 0 ? fmtWeight(liveQty, cur.单位) : '—' }}</b>
            <i class="mp-live-unit">{{ weightUnit(cur.单位) || '' }}</i>
            <em class="mp-live-badge">{{ scaleOk ? tt('实时') : tt('未稳定') }}</em>
          </div>
          <el-button type="primary" size="large" :loading="saving" :disabled="!canConfirm" @click="saveQty">
            {{ tt('记入本秤') }}
          </el-button>
          <el-button size="large" :disabled="saving" @click="cancelLock">{{ cur.实投 > 0 ? tt('结束续称') : tt('取消') }}</el-button>
        </div>
        <div class="mp-qty-tip" :class="{ warn: !scaleOk }">{{ qtyTip }}</div>
      </template>

      <div v-if="!cur && !pending" class="mp-hint">
        {{ tt('请扫描配方原料或可替代料，重量由电子秤实时读取。') }}
      </div>
      <div v-else-if="cur" class="mp-hint">
        {{ tt('同一物料可分次称重，累计实投在允许范围内即合格。') }}
      </div>
    </section>

    <!-- 明细 -->
    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('混料明细') }}</span>
        <span class="mp-sec-num">{{ rows.length }}</span>
      </div>
      <button v-if="allRemaining" class="mp-reminder" type="button" @click="focusWeight">
        {{ tt('未设锅重，当前按整单剩余量计算。点此设置锅重。') }}
      </button>
      <div v-if="!rows.length" class="mp-empty">
        {{ readOnly
          ? tt('没有明细')
          : tt('该产品在「混料物料清单」里还没有维护用料,请先在 数据建模 → 物料及价格 → 混料物料清单 维护,或归档烧结工艺清单/X烧结工艺清单') }}
      </div>
      <div
        v-for="r in rows"
        :key="r.行号 + r.编码"
        class="mp-line"
        :class="{ 'is-cur': cur && cur.原物料编号 === r.编码, 'is-ro': readOnly }"
        @click="!readOnly && pickRow(r)"
      >
        <span class="mp-line-dot" :class="{ on: r.实投 > 0, partial: !readOnly && r.实投 > 0 && !r.已确认 }"></span>
        <div class="mp-line-main">
          <div class="mp-line-name">{{ r.名称 || r.编码 }}</div>
          <dl class="mp-line-fields">
            <div><dt>{{ tt('物料编码') }}</dt><dd>{{ r.编码 || '—' }}</dd></div>
            <div><dt>{{ tt('规格型号') }}</dt><dd>{{ r.规格 || '—' }}</dd></div>
            <div><dt>{{ tt('计量单位') }}</dt><dd>{{ weightUnit(r.单位) || '—' }}</dd></div>
            <div v-if="r.工艺比例"><dt>{{ tt('工艺比例') }}</dt><dd>{{ r.工艺比例 }}</dd></div>
            <template v-if="r.批号"><div><dt>{{ tt('批号') }}</dt><dd>{{ r.批号 }}</dd></div></template>
            <template v-if="readOnly && r.比例"><div><dt>{{ tt('添加比例') }}</dt><dd>{{ r.比例 }}</dd></div></template>
          </dl>
          <SubstitutionInfo :row="r" :closed="readOnly || !(r.本批应投 > 0)" />
          <MixWeighHistory v-if="!readOnly" :items="r.称量明细" :unit="weightUnit(r.单位)"
                           :format="qty => fmtWeight(qty, r.单位)" />
          <el-button v-if="!readOnly && r.实投 > 0 && r.行id" link type="danger"
                     :disabled="loading || matLoading || saving || submitting" @click.stop="undoLast(r)">{{ tt('撤回上一秤') }}</el-button>
          <span v-else-if="!readOnly && !r.本批应投 && !r.实投" class="mp-qty-tip">{{ tt('本锅无需投料') }}</span>
        </div>

        <div class="mp-line-qty">
          <div class="mp-q-row">
            <span class="mp-q-lab">{{ readOnly ? tt('本批应投') : allRemaining ? tt('整单余量') : tt('称量目标') }}</span>
            <b class="num">{{ r.本批应投 > 0 ? fmtWeight(r.称量目标 ?? r.本批应投, r.单位) : '—' }}</b>
            <i>{{ weightUnit(r.单位) }}</i>
          </div>
          <div v-if="r.允许下限 != null && r.本批应投 > 0" class="mp-range">
            {{ tt('允许范围') }} ±{{ r.允许误差百分比 }}%<br>{{ rangeText(r) }}
          </div>
          <div class="mp-q-row" :class="{ ok: readOnly || r.已确认, zero: !(r.实投 > 0) }">
            <span class="mp-q-lab">{{ tt('累计实投') }}</span>
            <b class="num">{{ fmtWeight(r.实投, r.单位) }}</b>
            <i>{{ weightUnit(r.单位) }}</i>
          </div>
          <div v-if="!readOnly && r.已确认" class="mp-range ok">{{ tt('投料合格') }}</div>
          <div v-else-if="!readOnly && r.实投 > 0 && r.待投" class="mp-q-row partial">
            <span class="mp-q-lab">{{ r.待投 > 0 ? tt('待投') : tt('超出应投') }}</span>
            <b class="num">{{ fmtWeight(Math.abs(r.待投), r.单位) }}</b>
            <i>{{ weightUnit(r.单位) }}</i>
          </div>
          <div v-if="!readOnly" class="mp-q-scale">
            {{ tt('整单') }} {{ mixSummary(r.应投, r.单位) }} · {{ tt('剩余') }} {{ mixSummary(r.剩余应投, r.单位) }}
          </div>
        </div>
      </div>
    </section>

    <section v-if="!readOnly" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('工艺参数') }}</span>
        <span class="mp-sec-num">{{ tt('提交前填写') }}</span>
      </div>
      <div :key="timeKey" class="mp-param">
        <MixTimeField v-model="params.开始时间" :label="tt('开始时间')" :disabled="!timeKey || submitting"
                      @update:model-value="editTime('开始时间', $event)" />
        <MixTimeField v-model="params.结束时间" :label="tt('结束时间')" :disabled="!timeKey || submitting"
                      @update:model-value="editTime('结束时间', $event)" />
        <div v-if="checkMixParams(params).reason === 'end-before-start'" class="mp-err" role="alert">
          {{ tt('结束时间不能早于开始时间') }}
        </div>
        <label class="mp-param-row">
          <span class="mp-param-lab">{{ tt('转速') }}</span>

          <el-autocomplete
            v-model="params.转速"
            size="large"
            clearable
            :fetch-suggestions="querySpeeds"
            :placeholder="tt('选择或输入转速')"
            value-key="value"
          />
        </label>
      </div>
      <div class="mp-hint">
        {{ tt('开始和结束时间必填。点时间栏取手机当前时间，点「调整」可改日期和时分。转速选填，物料水分在称重提交时填写。') }}
      </div>
    </section>

    <!-- 只读(已提交的单):把落库的工艺参数摊开,和纸面对得上 -->
    <section v-if="readOnly && hasParams" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('工艺参数') }}</span>
      </div>
      <div class="mp-kv"><span>{{ tt('开始时间') }}</span><b class="mono">{{ head.开始时间 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('结束时间') }}</span><b class="mono">{{ head.结束时间 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('转速') }}</span><b>{{ head.转速 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('物料水分') }}</span><b>{{ head.物料水分 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('配料人') }}</span><b>{{ head.配料人 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('确认人') }}</span><b>{{ head.确认人 || '—' }}</b></div>
    </section>

    <!-- 底栏:未完成 = 提交本锅(全部确认才可点);已完成 = 去半成品称重/打标 + 继续下一锅 -->
    <div class="mp-foot">
      <template v-if="readOnly">
        <el-button type="primary" size="large" class="mp-foot-btn" @click="goSemiPrint">
          {{ tt('去称重 / 打半成品标') }}
        </el-button>

        <el-button
          v-if="remainInfo && Number(remainInfo.剩余应投合计) > 0"
          size="large"
          class="mp-foot-btn mp-foot-btn-second"
          @click="continueNextFromDoc"
        >
          {{ tt('继续下一锅') }}
        </el-button>
      </template>
      <template v-else>
        <div v-if="!weighed.ok" class="mp-foot-note">
          <template v-if="weighed.missing.length">{{ tt('还有') }} {{ weighed.missing.length }} {{ tt('项未达标，少投请补称，多投请撤回上一秤。') }}</template>
          <template v-else>{{ tt('本锅无需投料') }}</template>
        </div>
        <el-button
          type="primary"
          size="large"
          class="mp-foot-btn"
          :loading="submitting"
          :disabled="!weighed.ok || saving || matLoading || !!cur || !!pending || loading"
          @click="submit"
        >
          {{ tt('提交本锅') }}
        </el-button>
      </template>
    </div>
  </div>
</template>

<script setup>
// 行模型和秤值校验见 mixScan.js，候选选择与 MobilePickDoc 共用。
import { computed, h, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { finishRequestId } from '@/business/finishLabel'
import { draftLimit, mixDraftKey, weighError } from '@/business/mixWeighing'
import { fmtWeight, weightUnit } from '@/business/mobileWeight'
import { useMixScale } from './useMixScale'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import MixWeighHistory from '@core/components/MixWeighHistory.vue'
import { tt } from '@/i18n'
import { errMsg, unwrapStrict } from '@/business/engine'
import { parseBarcode } from '@/business/scanPick'
import { substitutionError, substitutionScan } from '@/business/materialSubstitution'
import SubstitutionInfo from './SubstitutionInfo.vue'
import SubstitutionTargets from './SubstitutionTargets.vue'
import MixTimeField from './MixTimeField.vue'
import { mixTimeDraft, mixTimeKey } from './mixTime.js'
import {
  toMixRows,
  mixLimits,
  mixSummary,
  toSavedRows,
  mixProgress,
  applyConfirm,
  buildScanPayload,
  buildSaveDocPayload,
  checkMixParams,
  scaleQty,
} from '@/business/mixScan'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'

const route = useRoute()
const fmtQty = fmtWeight
const router = useRouter()
const user = useUserStore()

const nativeScan = hasNativeScan()

/**
 * 单据标识 —— ⚠ 必须**响应式**(与 MobilePickDoc 同一个坑)。
 *
 * <p>vue-router 对同一路由页复用组件实例:从 A 单返回、再点 B 单进来时 onMounted 不重跑。
 * 写成 `const x = Number(route.query.line)` 就只会取到第一次的值,页面永远停在第一张单上。
 */
const woNo = computed(() => String(route.query.wo || '').trim())
const lineNo = computed(() => Number(route.query.line) || 0)
const docNo = computed(() => String(route.query.docNo || '').trim())
/** 已保存的单据(只读;可跳去半成品称重打标)= 带了 docNo */
const readOnly = computed(() => !!docNo.value)

const loading = ref(false)
const matInput = ref(null)
const matText = ref('')
const matLoading = ref(false)
const saving = ref(false)
const submitting = ref(false)

/**
 * 锅重上限不写库。仅有称量草稿时，刷新可从当前标签页恢复。
 */
const maxWeightText = ref('')
const weightInput = ref(null)
const invalidLimit = computed(() => !!maxWeightText.value.trim() &&
  (!/^(?:\d+\.?\d{0,4}|\.\d{1,4})$/.test(maxWeightText.value.trim()) ||
    !Number.isFinite(Number(maxWeightText.value)) || Number(maxWeightText.value) <= 0.0001))
const allRemaining = computed(() => !readOnly.value && !maxWeightText.value.trim() && head.value.剩余应投合计 > 0)
function focusWeight() {
  weightInput.value?.focus()
  weightInput.value?.$el?.scrollIntoView({ block: 'center' })
}
function rangeText(row) {
  return fmtWeight(row.允许下限, row.单位) + '–' + fmtWeight(row.允许上限, row.单位) + ' ' + weightUnit(row.单位)
}
/** 输入防抖:改完 400ms 再按新重量重拉一次明细(本锅重量/本批应投跟着变),不发写请求 */
let weightTimer = null
/** 本锅提交结果(提交后停在页面上,"继续下一锅 / 去称重"由现场点) */
const lastBatch = ref(null)
/** 只读单:这一工单行还剩多少(决定要不要给「继续下一锅」) */
const remainInfo = ref(null)

const errText = ref('')
const okText = ref('')

/** 抬头(未完成 / 只读两种来源统一成这一份键) */
const head = ref({})
const rows = ref([])
/** 当前实际扫码的物料，以及尚需选择配方行的扫码。 */
const cur = ref(null)
const pending = ref(null)

/**
 * 工艺参数(2026-12-06 图1「配料记录格式要求」;2026-12-11 物料水分搬走)。
 *
 * <p>「开始时间 / 结束时间 / 转速 = 手动输入」⇒ 提交前在这一页填;
 * 默认值只做**省事**用(开始时间 = 本单第一笔扫料时间,结束时间 = 现在),三个格子都能改。
 * 提交时随 `/px/mix/save` 一起写库,纸面直接印这些值。
 * **物料水分不在这里了**(用户口径「混完料才能填」⇒ 挪到称重提交,必填,见 business/mixScan.js 的 MIX_MOISTURE)。
 */
const params = ref({ 开始时间: '', 结束时间: '', 转速: '' })
const timeDraft = mixTimeDraft()
const timeKey = computed(() => mixTimeKey(user.userInfo?.factory || user.factory?.code, user.account, head.value))
function syncTimes() {
  Object.assign(params.value, timeDraft.load(timeKey.value, head.value.开始时间))
}
function editTime(name, value) {
  timeDraft.edit(name, value)
  syncTimes()
  if (errText.value === tt('结束时间不能早于开始时间')) errText.value = ''
}
/** 转速候选(服务端按历史已用值给,`/px/mix/task` 的 `转速选项`;空则退化成纯输入) */
const speedOptions = ref([])
/**
 * 转速下拉的候选过滤(el-autocomplete 的 fetch-suggestions)。
 *
 * <p>候选 = 历史已用过的转速(同一车间就那几个数);输入框本身**既是选择也是录入** ——
 * 现场临时换个转速,直接打字提交即可,不会因为"不是候选"而丢掉(见模板里那段注释)。
 */
function querySpeeds(query, cb) {
  const q = String(query || '').trim()
  const list = speedOptions.value
    .filter((v) => !q || v.includes(q))
    .map((v) => ({ value: v }))
  cb(list)
}
/** 只读模式:库里到底有没有工艺参数(全空就不摆这张卡,别让人以为没填成功) */
const hasParams = computed(() => ['开始时间', '结束时间', '转速', '物料水分'].some((k) => String(head.value[k] || '').trim()))

/** 电子秤实时读数 */
const { scaleVal, scaleOk, scaleHint, sample, markUsed, consumed } = useMixScale(computed(() => !readOnly.value))
const progress = computed(() => mixProgress(rows.value, readOnly.value))
const weighed = progress
const scaleText = computed(() => (scaleVal.value > 0 ? `${fmtQty(scaleVal.value)} kg` : '—'))
// 实投按物料原单位发给后端。kg 显示只在模板中换算。
const liveQty = computed(() => (cur.value && scaleOk.value && scaleVal.value > 0 ? scaleQty(scaleVal.value, cur.value.单位) : 0))
const canConfirm = computed(() => !!cur.value && liveQty.value > 0 && scaleOk.value && !saving.value && !submitting.value && !loading.value)
/** 确认按钮旁边的一句话:为什么点不了 / 点了会发生什么 */
const qtyTip = computed(() => {
  if (consumed.value) return tt('本秤已记入')
  if (scaleOk.value) return tt('核对净重后记入本秤。')
  if (scaleVal.value <= 0) return tt('取不到秤读数:请把料放上台车电子秤(或检查秤与网关是否在线)')
  return tt('读数还在跳动,稳定后才可确认')
})


function clearMsg() { errText.value = ''; okText.value = '' }
function errMsgOf(e) { return weighError(substitutionError(errMsg(e), tt), tt) }

function goBack() { router.push('/panelx/list/MOBILE_MIX_SCAN') }

onMounted(() => {
  load()
  nextTick(() => matInput.value?.focus?.())
})

/**
 * keep-alive 下从列表页回来时实例是旧的(与生产领料同一个坑):
 * 首次挂载已加载过,这里跳过;之后再激活都重拉一遍(别人可能已提交/打印)。
 */
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load()
})

onBeforeUnmount(() => {
  if (weightTimer) { clearTimeout(weightTimer); weightTimer = null }
})

/** 切单 / 切模式时彻底重拉(并把扫码区的临时状态清干净) */
watch([woNo, lineNo, docNo], () => {
  head.value = {}
  rows.value = []
  softReset()
  load()
  nextTick(() => matInput.value?.focus?.())
})

/** 清掉扫码区与解锁态的临时状态 */
function softReset() {
  matText.value = ''
  pending.value = null
  cur.value = null
  lastBatch.value = null
  remainInfo.value = null
  // 换单/换模式时工艺参数跟着重来(下一张单的默认值由 load() 重新给)
  params.value = { 开始时间: '', 结束时间: '', 转速: '' }
  // 换单时仅凭新单的工单行和锅次尝试恢复。
  maxWeightText.value = ''
  if (weightTimer) { clearTimeout(weightTimer); weightTimer = null }
  clearMsg()
}

async function refreshDoc() {
  await load()
  if (!errText.value) {
    okText.value = tt('已刷新')
    setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
  }
}
function cacheLimit(order, lines, change) {
  const factory = user.userInfo?.factory || user.factory?.code
  try { return draftLimit(sessionStorage, mixDraftKey(factory, order), lines, change) }
  catch { return '' }
}

// 切单、刷新和分锅重算都让上一单的候选及扫码结果失效。
let version = 0
async function load(restore = !head.value.工单号) {
  loading.value = true
  const current = ++version
  pending.value = null
  cur.value = null
  clearMsg()
  try {
    if (readOnly.value) {
      const res = await request.get('/px/mix/doc', { params: { docNo: docNo.value } })
      if (current !== version) return
      const d = unwrapStrict(res)
      head.value = {
        单号: String(d.单据编号 || docNo.value),
        工单号: String(d.工单号 || ''),
        工单行号: Number(d.工单行号) || 0,
        产品名称: String(d.产品名称 || ''),
        产品编码: String(d.产品编号 || ''),
        生产线: String(d.车间 || ''),
        排产数量: 0,
        // 2026-12-06:纸面抬头里的这几格(图1 要求的施工艺参数与签字人)在只读页也要看得到
        配方版本号: String(d.配方版本号 || ''),
        开始时间: String(d.开始时间 || ''),
        结束时间: String(d.结束时间 || ''),
        转速: String(d.转速 || ''),
        物料水分: String(d.物料水分 || ''),
        配料人: String(d.配料人 || ''),
        确认人: String(d.确认人 || ''),
        // 2026-12-09:这一锅的身份(配料批次号/混料重量/第几锅)
        配料批次号: String(d.配料批次号 || ''),
        混料重量: Number(d.混料重量) || 0,
        混料批次: Number(d.混料批次) || 0,
      }
      rows.value = toSavedRows(d.明细)
      // 规格型号 / 计量单位:纸面没有这两列,从明细第一行取(与生产领料单抬头同口径,缺就显示 —)
      head.value.规格型号 = rows.value[0]?.规格 || ''
      head.value.计量单位 = rows.value[0]?.单位 || ''
      // 这一工单行还剩多少(有剩余才给「继续下一锅」;取不到就不给,别把按钮当摆设)
      loadRemain(head.value.工单号, head.value.工单行号)
      return
    }
    if (!woNo.value) { errText.value = tt('没有指定单据:请从「扫码混料」列表点进来'); return }
    if (invalidLimit.value) { rows.value = []; errText.value = tt('请输入有效锅重，最多四位小数'); return }
    const task = () => request.get('/px/mix/task', {
      params: { orderNo: woNo.value, lineNo: lineNo.value, maxWeight: Number(maxWeightText.value) || 0 },
    })
    let d = unwrapStrict(await task())
    if (current !== version) return
    if (restore && !maxWeightText.value) {
      const limit = cacheLimit(d, d.明细)
      if (limit) {
        maxWeightText.value = limit
        const reloaded = unwrapStrict(await task())
        if (current !== version) return
        if (d.已混批次 !== reloaded.已混批次 || !reloaded.明细.some(r => r.实投 > 0)) {
          maxWeightText.value = ''
          return load(false)
        }
        d = reloaded
      }
    }
    head.value = {
      混料主单号: String(d.混料主单号 || ''),
      单号: String(d.上次单号 || ''),
      工单号: String(d.工单号 || woNo.value),
      工单行号: Number(d.工单行号) || lineNo.value,
      产品名称: String(d.产品名称 || ''),
      产品编码: String(d.产品编码 || ''),
      规格型号: String(d.规格型号 || ''),
      计量单位: String(d.计量单位 || ''),
      生产线: String(d.生产线 || ''),
      排产数量: Number(d.排产数量) || 0,
      工单行id: Number(d.工单行id) || 0,
      // 配方版本号:扫码生产单后由服务端按《混料物料清单》带出(图1「配方版本号」那一格)
      配方版本号: String(d.配方版本号 || ''),
      开始时间: String(d.开始时间 || ''),
      // 2026-12-09 分锅混料:整单/已混/剩余/本锅重量/第几锅(服务端按页面带上去的最大重量现算)
      整单应投合计: Number(d.整单应投合计) || 0,
      已投合计: Number(d.已投合计) || 0,
      剩余应投合计: Number(d.剩余应投合计) || 0,
      本批混料重量: Number(d.本批混料重量) || 0,
      已混批次: Number(d.已混批次) || 0,
      // 上一锅的配料批次号(2026-12-09 口径:物料批次一样就沿用它,只换混料记录序号)
      上次配料批次号: String(d.上次配料批次号 || ''),
    }
    // 自动值跟随首笔投料和本次刷新，手动选择只在同一锅复用。
    syncTimes()
    // 转速候选:历史已用值(服务端给),页面做成「可选可输」
    speedOptions.value = Array.isArray(d.转速选项) ? d.转速选项.map((v) => String(v || '').trim()).filter(Boolean) : []
    rows.value = toMixRows(d.明细)
    cacheLimit(d, rows.value, maxWeightText.value)
    return d
  } catch (e) {
    if (current === version) {
      rows.value = []
      errText.value = errMsgOf(e) || tt('加载单据失败')
    }
  } finally {
    if (current === version) loading.value = false
  }
}

// 多个目标时先选原料，再把实物、原料和批号一起交给后端核实。
async function scanMaterial(rawArg, selected) {
  if (loading.value || !rows.value.length || saving.value || matLoading.value || submitting.value) return
  const current = version
  const raw = typeof rawArg === 'string' ? rawArg : String(matText.value || '').trim()
  clearMsg()
  pending.value = null
  cur.value = null
  if (!raw) { errText.value = tt('请先扫描或输入物料编码'); return }
  if (readOnly.value) return
  const p = parseBarcode(raw)
  if (!p.ok) { errText.value = tt('这个码里没有物料编码'); return }
  const match = substitutionScan(rows.value, p.code, raw, selected)
  if (match.pending) { pending.value = match.pending; return }
  matLoading.value = true
  try {
    const res = await request.post('/px/mix/scanMaterial', {
      工单号: woNo.value,
      工单行号: lineNo.value,
      物料编号: p.code,
      原物料编号: match.original,
      物料批次: p.batch || '',
      // 页面内缓存的最大混料重量:服务端据此现算这一锅该投多少(不落库)
      最大混料重量: Number(maxWeightText.value) || 0,
    })
    if (current !== version) return
    const d = unwrapStrict(res)
    cur.value = {
      ...mixLimits(d),
      编码: String(d.物料编号 || p.code),
      原物料编号: d.原物料编号 || match.original || p.code,
      原物料名称: d.原物料名称,
      名称: String(d.物料名称 || ''),
      规格: String(d.规格型号 || ''),
      单位: String(d.单位 || ''),
      应投: Number(d.应投) || 0,
      // 2026-12-09:这一锅该投多少(分锅混料;后端按最大混料重量折算)
      本批应投: Number(d.本批应投) || 0,
      实投: Number(d.实投) || 0,
      待投: Number(d.待投) || 0,
      批号: String(p.batch || d.物料批次 || ''),
      请求号: finishRequestId(),
    }
    // 服务端已校验本锅实物、批次。数量只取实时秤值。
    if (scaleOk.value && scaleVal.value > 0) {
      okText.value = `${tt('电子秤当前读数')}: ${fmtQty(scaleVal.value)} kg`
    }
  } catch (e) {
    if (current === version) errText.value = errMsgOf(e) || tt('查询物料失败')
  } finally {
    matLoading.value = false
    focusScanNow(() => matInput.value, { delay: 120 })
  }
}

/** 相机扫到码:先落进输入框,再走同一条解锁路径(码里的批号由 parseBarcode 拆出来) */
function applyScan(code) {
  matText.value = String(code || '').trim()
  scanMaterial()
}

/** 调起原生相机(没有壳/没有 YjNative.scan 时这颗按钮根本不显示) */
async function scanInto() {
  const r = await scanOnce({ formats: ['CODE_128', 'CODE_39', 'EAN_13', 'QR_CODE'] })
  if (!r.ok) {
    if (r.reason !== 'cancelled') errText.value = tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进输入框')
    return
  }
  applyScan(r.text)
}

/** 使用当前稳定秤值，同批续称追加一笔，切单后不回填旧单数据。 */
async function saveQty() {
  const snapshot = sample()
  if (!snapshot) return
  if (!canConfirm.value) return
  const current = version
  const qty = liveQty.value
  saving.value = true
  clearMsg()
  try {
    const body = buildScanPayload({
      order: head.value,
      line: cur.value,
      qty,
      batch: cur.value.批号,
      requestId: cur.value.请求号,
      maxWeight: Number(maxWeightText.value) || 0,
    })
    const res = await request.post('/px/mix/scan', body)
    if (current !== version || !cur.value) return
    const total = unwrapStrict(res).实际用量
    markUsed(snapshot)
    const line = cur.value
    applyConfirm(rows.value, { code: line.编码, qty, batch: line.批号, total,
      original: line.原物料编号, name: line.名称 })
    cacheLimit(head.value, rows.value, maxWeightText.value)
    const pot = head.value.已混批次
    matText.value = ''
    const d = await load()
    if (!d || pot !== head.value.已混批次) return
    const row = rows.value.find(r => r.编码 === line.原物料编号)
    if (!row || row.实投物料编号 !== line.编码 || row.批号 !== line.批号 || row.单位 !== line.单位) return
    const unit = weightUnit(row.单位)
    okText.value = [row.实投物料编号, tt('累计实投'), fmtWeight(row.实投, row.单位), unit].join(' ')
    if (row.已确认) {
      okText.value += ' · ' + (progress.value.ok ? tt('全部物料已确认,可以提交') : tt('投料合格'))
    } else if (row.待投 > 0) {
      // 沿用同锅同料同批的扫码授权，每秤单独生成防重请求号。换料扫码、刷新或主动结束会清掉解锁态。
      cur.value = { ...line, ...mixLimits(row), 工艺比例: row.工艺比例, 本批应投: row.本批应投, 实投: row.实投, 待投: row.待投, 请求号: finishRequestId() }
      okText.value += ' · ' + [tt('待投'), fmtWeight(row.待投, row.单位), unit].join(' ')
    } else if (row.待投 < 0) {
      okText.value += ' · ' + [tt('超出应投'), fmtWeight(-row.待投, row.单位), unit].join(' ')
    }
  } catch (e) {
    if (current === version) errText.value = errMsgOf(e) || tt('确认失败')
  } finally {
    saving.value = false
    if (!cur.value) focusScanNow(() => matInput.value, { delay: 180 })
  }
}

/** 取消本次解锁并**重新锁定**回到扫码状态(与生产领料同一个动作) */
function cancelLock() {
  if (saving.value) return
  pending.value = null
  matText.value = ''
  cur.value = null
  clearMsg()
  nextTick(() => matInput.value?.focus?.())
}

async function undoLast(r) {
  if (readOnly.value || loading.value || matLoading.value || submitting.value || saving.value) return
  const current = version
  const last = r.称量明细.at(-1)
  const qty = last?.称量重量 ?? r.实投
  try {
    await ElMessageBox.confirm([r.实投物料编号 || r.编码, r.实投物料名称 || r.名称, r.批号, fmtWeight(qty, r.单位), weightUnit(r.单位)].join(' '), tt('撤回上一秤'), {
      confirmButtonText: tt('确定'), cancelButtonText: tt('取消'), type: 'warning',
    })
  } catch { return }
  if (current !== version || saving.value || submitting.value) return
  saving.value = true
  cur.value = null
  clearMsg()
  try {
    const res = await request.post('/px/mix/undo', { 行id: r.行id, 称量id: last?.称量id || 0 })
    if (current !== version) return
    const result = unwrapStrict(res)
    if (await load() && !result?.删除行数) errText.value = tt('只能撤回本人在本锅该物料的最后一秤，请核对记录。')
  } catch (e) { if (current === version) errText.value = errMsgOf(e) || tt('撤回失败') }
  finally { saving.value = false }
}

/** 点明细行:只高亮提示"请扫该物料的码",**不解锁**(与生产领料同一条口径) */
function pickRow(r) {
  if (readOnly.value || !(r.本批应投 > 0)) return
  okText.value = `${tt('请扫物料码')} ${r.实投物料编号 || r.编码} · ${r.实投物料名称 || r.名称}`
}

/**
 * 提交**本锅**(2026-12-09 起):在混料主单下保存一锅记录,然后**停在本页**。
 *
 * <p>2026-12-06 口径是「提交后直接进半成品称重打标」;2026-12-09 用户口径改成
 * 「一个工单行可以多次混料,混料记录没混一批就一个记录」⇒ 提交后给结果卡:
 * 「去称重 / 打半成品标」(这一锅的半成品要先称重打标)与「继续下一锅」(还有剩余时)。
 * 不强制跳走,否则现场每混一锅都要回列表重新扫工单码。
 */
async function submit() {
  if (readOnly.value || !weighed.value.ok || pending.value || matLoading.value || cur.value || saving.value || submitting.value || loading.value) return
  // 剩 0 就别让他再"提交一批空锅"(服务端也会挡,这里先说清楚)
  if (Number(head.value.剩余应投合计) <= 0) {
    errText.value = tt('本工单行已经混完了(剩余应投为 0)')
    return
  }
  // 工艺参数先过闸(2026-12-06 图1:开始/结束时间手动输入;缺格不许提交,纸上那一格不能是空的)
  const chk = checkMixParams(params.value)
  if (!chk.ok) {
    errText.value = chk.reason === 'end-before-start'
      ? tt('结束时间不能早于开始时间')
      : `${tt('请先填写')}${chk.missing.map((k) => tt(k)).join(' / ')}`
    return
  }
  const current = version
  try {
    await ElMessageBox.confirm(
      h('div', [
        h('div', [tt('本锅计划重量'), fmtQty(head.value.本批混料重量), 'kg'].join(' ')),
        h('div', tt('保存本锅记录，提交后不能修改。')),
      ]),
      tt('提交确认'), { confirmButtonText: tt('确定提交'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  if (current !== version || saving.value || submitting.value || loading.value || cur.value) return
  submitting.value = true
  clearMsg()
  try {
    const res = await request.post('/px/mix/save', buildSaveDocPayload({
      order: head.value, params: params.value, maxWeight: Number(maxWeightText.value) || 0,
    }))
    if (current !== version) return
    const saved = unwrapStrict(res)
    const no = String(saved['单据编号'] || '').trim()
    if (!no) throw new Error(tt('保存后没有拿到混料记录号'))
    cacheLimit(head.value, rows.value, '')
    // 2026-12-09:提交后**停在本页**(一个工单行要混很多锅)——
    // 结果卡上给「去称重 / 打半成品标」与「继续下一锅」,不再强制跳走。
    lastBatch.value = {
      单据编号: no,
      配料批次号: String(saved['配料批次号'] || ''),
      混料重量: Number(saved['混料重量']) || 0,
      实际用量合计: saved.实际用量合计,
      混料批次: Number(saved['混料批次']) || 0,
      剩余应投合计: Number(saved['剩余应投合计']) || 0,
      是否混完: saved['是否混完'] === true,
    }
    matText.value = ''
    cur.value = null
    // 工艺参数换到下一锅:开始/结束时间重新默认(开始取新一批的首笔扫码时间、结束=现在);
    // **转速沿用上一锅**(用户口径 2026-12-09:填过一次接着下一锅不用再填;
    // 只在本次页面内缓存,换单据/退出页面就没了,不落库)。
    // 物料水分不在这里(2026-12-11 起每个锅在称重提交时各自填)。
    timeDraft.complete()
    params.value = { 开始时间: '', 结束时间: '', 转速: params.value.转速 }
    // 服务端为准:重拉(剩余/本批应投/已混锅数全跟着库走;最大混料重量仍在页面里,一并带上去)
    await load()
    ElMessage.success(`${tt('本锅已提交')}:${no}`)
    okText.value = `${tt('本锅已提交')}: ${no}`
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (e) {
    errText.value = errMsgOf(e) || tt('提交失败')
  } finally {
    submitting.value = false
  }
}

/**
 * 最大混料重量:**只在页面内缓存**(2026-12-09 口径,不写库、不点保存)。
 *
 * <p>改完防抖 400ms 重拉一次明细 —— 只是让「本锅混料重量 / 本批应投」按新值重新折算,
 * **不发任何写请求**，清空即取消上限。已记秤的本锅只在本标签页缓存。
 */
function onWeightInput() {
  version++
  loading.value = true
  pending.value = null
  cur.value = null
  if (weightTimer) clearTimeout(weightTimer)
  weightTimer = setTimeout(() => { weightTimer = null; if (!readOnly.value) load() }, 400)
}

/** 继续下一锅:关掉结果卡,页面已按新的剩余量重新算好本批应投 */
function continueNext() {
  lastBatch.value = null
  clearMsg()
  nextTick(() => matInput.value?.focus?.())
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/** 结果卡上的「去称重 / 打半成品标」:按这一锅的单号跳称重页 */
function goSemiPrintBy(no) {
  const doc = String(no || '').trim()
  if (!doc) return
  router.push({ path: '/panelx/list/MOBILE_SEMI_PRINT/doc', query: { docNo: doc, from: 'mix' } })
}

/** 只读单:查这一工单行还剩多少(有剩余才给「继续下一锅」) */
async function loadRemain(wo, line) {
  if (!wo) return
  try {
    const res = await request.get('/px/mix/task', { params: { orderNo: wo, lineNo: Number(line) || 0 } })
    remainInfo.value = res.data?.data || res.data || null
  } catch {
    remainInfo.value = null
  }
}

/** 只读单底栏「继续下一锅」:回未完成模式,接着称这一工单行的下一锅 */
function continueNextFromDoc() {
  const wo = String(head.value.工单号 || '').trim()
  if (!wo) return
  router.push({
    path: '/panelx/list/MOBILE_MIX_SCAN/doc',
    query: { wo, line: String(Number(head.value.工单行号) || 0) },
  })
}

/** 已保存的混料单:不再打混料报表,而是去「半成品称重 / 打标」那一页(与合并后的菜单口径一致) */
function goSemiPrint() {
  const no = String(docNo.value || head.value.单号 || '').trim()
  if (!no) return
  router.push({ path: '/panelx/list/MOBILE_SEMI_PRINT/doc', query: { docNo: no, from: 'mix' } })
}

</script>

<style scoped>
/* 版面与「生产领料单」(MobilePickDoc.vue)**逐条对齐**:同一组卡片、同一套行高与命中区。
   改这里时请顺手看一眼那一页,两个手机作业页不该越长越不像。 */
.mp {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 0 16px;
  background: var(--el-bg-color-page);
  min-height: calc(100vh - 130px);
}
.mp * { box-sizing: border-box; }

.mp-top {
  position: sticky; top: 0; z-index: 10;
  display: flex; align-items: center; gap: 8px;
  height: 48px; padding: 0 12px;
  background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
.mp-back {
  flex: none; width: 28px; font-size: 24px; line-height: 1;
  color: var(--el-text-color-regular); cursor: pointer; user-select: none;
}
.mp-head { display: flex; flex-direction: column; min-width: 0; }
.mp-title { font-size: 16px; font-weight: 600; }
.mp-sub2 { font-size: 11px; color: var(--el-text-color-secondary); }
.mp-sub2 i { font-style: normal; color: var(--el-text-color-placeholder); }
.mp-state {
  margin-left: auto; padding: 0 8px; border-radius: 4px; font-size: 12px;
  background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2);
}
.mp-state.done { background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.mp-refresh { flex: none; margin-left: 6px; }

.mp-card {
  margin: 10px 12px 0; padding: 12px;
  background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter);
}
.mp-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; flex-wrap: wrap; }
.mp-sec-ok { font-size: 11px; font-weight: 400; color: var(--el-color-success); }
.mp-sec-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 400;
}

.mp-row { display: flex; align-items: center; gap: 8px; }
.mp-row :deep(.el-input), .mp-row :deep(.el-input-number) { flex: 1; min-width: 0; }
.mp-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.mp-row :deep(.el-input__wrapper) { min-height: 44px; }
.mp-row :deep(.el-input__inner) { font-size: 16px; }   /* 16px 以下 iOS 会自动放大 */

.mp-qty { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.mp-qty-label { flex: none; font-size: 13px; color: var(--el-text-color-regular); }
/*
 * 「实投重量」= 电子秤实时读数,视觉上做成"仪表盘"而不是输入框:
 * 没有边框可点、没有光标,让人一眼看出这里改不了,只能核对后按确认。
 */
.mp-live {
  flex: 1 1 150px; min-width: 132px; box-sizing: border-box;
  display: flex; align-items: baseline; gap: 6px; min-height: 44px; padding: 6px 10px;
  border-radius: 6px; background: var(--el-fill-color-lighter);
  border: 1px dashed var(--el-border-color); font-variant-numeric: tabular-nums;
}
.mp-live.ok { border-style: solid; border-color: var(--el-color-success); background: var(--el-color-success-light-9); }
.mp-live.zero { border-color: var(--el-color-warning); background: var(--el-color-warning-light-9); }
.mp-live .num { font-size: 22px; font-weight: 700; line-height: 1.1; }
.mp-live-unit { flex: none; font-size: 13px; font-style: normal; color: var(--el-text-color-secondary); }
.mp-live-badge {
  margin-left: auto; flex: none; font-size: 11px; font-style: normal; line-height: 16px;
  padding: 0 6px; border-radius: 8px; color: var(--el-color-info); background: var(--el-fill-color);
}
.mp-live.ok .mp-live-badge { color: #fff; background: var(--el-color-success); }
.mp-qty-tip { flex: 1 1 100%; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-qty-tip.warn { color: var(--el-color-warning); }
.mp-qty :deep(.el-button) { flex: 1 1 88px; }

.mp-kv { display: flex; align-items: baseline; gap: 8px; padding: 2px 0; font-size: 13px; }
.mp-kv > span { width: 86px; flex: none; color: var(--el-text-color-secondary); }
.mp-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.mp-kv > b.ok { color: var(--el-color-success); }
.mp-kv > b i { font-style: normal; color: var(--el-text-color-secondary); }

/* 工艺参数：起止时间与转速。 */
.mp-param { display: flex; flex-direction: column; gap: 8px; }
.mp-param-row { display: flex; align-items: center; gap: 8px; }
.mp-param-lab { width: 76px; flex: none; font-size: 13px; color: var(--el-text-color-secondary); }
.mp-param-row :deep(.el-input) { flex: 1; min-width: 0; }
.mp-param-row :deep(.el-input__wrapper) { min-height: 44px; }
.mp-param-row :deep(.el-input__inner) { font-size: 16px; }   /* 16px 以下 iOS 会自动放大 */

/* 电子秤卡(只读读数:读数由后台每秒刷新,页面不给任何取值/输入按钮) */
.mp-scale {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  margin-bottom: 10px; padding: 8px 10px; border-radius: 6px;
  background: var(--el-fill-color-lighter); border-left: 3px solid var(--el-color-warning);
}
.mp-scale.live { border-left-color: var(--el-color-success); }
.mp-scale-main { display: flex; align-items: baseline; gap: 8px; flex: 1; min-width: 0; flex-wrap: wrap; }
.mp-scale-label { font-size: 12px; color: var(--el-text-color-secondary); white-space: nowrap; }
.mp-scale-num { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.mp-scale-hint { font-size: 11px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }

.mp-mat {
  display: flex; align-items: center; gap: 10px;
  margin-top: 10px; padding: 10px; border-radius: 6px; background: var(--el-fill-color-lighter);
}
.mp-mat-main { flex: 1; min-width: 0; }
.mp-mat-name { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.mp-mat-meta { margin-top: 2px; font-size: 12px; color: var(--el-text-color-secondary); word-break: break-all; }
.mp-mat-stock { flex: none; text-align: right; }
.mp-mat-stock b { display: block; font-size: 20px; color: var(--el-color-primary); }
.mp-mat-stock span { font-size: 11px; color: var(--el-text-color-secondary); }

.mp-line {
  position: relative;
  display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 0;
  border-bottom: 1px dashed var(--el-border-color-lighter); cursor: pointer;
}
.mp-line:last-child { border-bottom: 0; }
.mp-line.is-cur { background: var(--el-color-primary-light-9); border-radius: 6px; }
.mp-line.is-ro { cursor: default; }
.mp-line-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--el-border-color); }
.mp-line-dot.on { background: var(--el-color-success); }
.mp-line-dot.partial { background: var(--el-color-warning); }
.mp-q-row.partial > b { color: var(--el-color-warning-dark-2); }
.mp-range { font-size: 11px; font-weight: 400; text-align: right; color: var(--el-text-color-regular); }
.mp-range.ok { color: var(--el-color-success-dark-2); }
.mp-reminder {
  margin: 6px 0; min-height: 44px; border: 0; border-radius: 6px; padding: 6px 10px;
  color: var(--el-color-warning-dark-2); background: var(--el-color-warning-light-9); text-align: left;
}
.mp-line-main { flex: 1; min-width: 0; }
.mp-line-name { font-size: 14px; overflow-wrap: anywhere; }
/* 明细行的字段对:编码/规格型号/单位各占一行,标签灰、值黑(与生产领料单同一套) */
.mp-line-fields { margin: 4px 0 0; padding: 0; }
.mp-line-fields > div { display: grid; grid-template-columns: 68px 1fr; gap: 6px; line-height: 1.5; }
.mp-line-fields dt { margin: 0; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-line-fields dd { margin: 0; font-size: 12px; color: var(--el-text-color-regular); word-break: break-all; }
.mp-line-qty { flex: 0 1 auto; max-width: 58%; overflow-wrap: anywhere; min-width: 104px; display: grid; gap: 1px; font-size: 14px; font-weight: 600; }
.mp-q-row { display: flex; align-items: baseline; justify-content: flex-end; gap: 4px; line-height: 1.35; }
.mp-q-row > b { font-weight: 600; font-variant-numeric: tabular-nums; }
.mp-q-row.ok > b { color: var(--el-color-success); }
.mp-q-row.zero > b { color: var(--el-text-color-placeholder); }
.mp-q-lab { font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
.mp-line-qty i { font-style: normal; font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
/* 整单 / 剩余 只作参照,不和「本批应投 / 实投」抢视线(2026-12-09 分锅混料) */
.mp-q-scale { margin-top: 2px; font-size: 10px; font-weight: 400; color: var(--el-text-color-placeholder); text-align: right; }

/* ── 分锅混料(2026-12-09)────────────────────────────────────────────────── */
/* 最大混料重量:整行输入框(现场戴手套点,别做小;输入即记住,没有保存按钮) */
.mp-weight { margin-top: 10px; }
.mp-weight :deep(.el-input) { flex: 1; min-width: 0; }
.mp-weight :deep(.el-input__wrapper) { min-height: 44px; }
.mp-weight :deep(.el-input__inner) { font-size: 16px; }
.mp-batch-info {
  display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 8px;
  font-size: 12px; color: var(--el-text-color-secondary);
}
.mp-batch-info b { font-weight: 600; color: var(--el-text-color-regular); font-variant-numeric: tabular-nums; }
/* 本锅提交结果卡:绿边强调「这一锅已经落库」 */
.mp-batch-done { border-color: var(--el-color-success-light-5); background: var(--el-color-success-light-9); }
.mp-done-actions { margin-top: 10px; }
.mp-done-actions :deep(.el-button) { flex: 1 1 140px; height: 46px; margin: 0; }
.mp-foot-btn-second { margin-top: 0; }

.mp-empty { padding: 18px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; }
.mp-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }
.num { font-variant-numeric: tabular-nums; }

/* 只读提示条(与生产领料单同一写法) */
.mp-ro {
  margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5;
  background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2);
}

.mp-err, .mp-ok {
  margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5;
}
.mp-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.mp-err-top.mp-err { position: sticky; top: 48px; z-index: 9; overflow-wrap: anywhere }
.mp-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }

.mp-foot {
  display: flex; flex-direction: column; gap: 8px;
  margin: 12px 12px 0; padding: 10px 12px;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px;
}
.mp-foot-note { font-size: 12px; color: var(--el-color-warning-dark-2); line-height: 1.5; }
.mp-foot :deep(.el-button) { height: 46px; margin: 0; }
.mp-foot-btn { width: 100%; }

@media (max-width: 480px) {
  .mp { padding: 0 0 22px; }
  .mp-qty :deep(.el-input-number) { width: 118px; }
  .mp-row :deep(.el-button) { min-width: 56px; padding: 8px 10px; }
}
</style>
