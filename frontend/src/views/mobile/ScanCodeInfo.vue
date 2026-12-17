<!--
  ScanCodeInfo.vue — 手机扫码「物料码里带的批次号 / 数量 / 连带的仓库」信息条(2026-12-02)

  【用户口径】「手机扫码的物料码会带（现在二维码）批次号和数量,要显示他们的信息,
    最好可以连带出仓库信息。但是不影响实际逻辑。可以不领这项批次号的料,但是标黄。」

  ⇒ 物料标识卡的二维码现在是 `公司代码@物料编码[@批号[@每箱数量]]`(见 core/panel/companyCode.js、
    business/print-formats.js),以前手机端只拆出「物料编码」,批次号和数量白扫了。
    这一条把码里的信息**照实摆出来**,并连带出「这一批在哪个仓库、可用多少」——
    全部是**只读展示**:领多少、扣哪几批仍由勾选 + 本次数量决定(2026-11-28 口径)。

  「扫到的这一批这次不领」的黄色提示不在这里判,由业务层
  `business/batchAlloc.skippedScanned()` 算好后在批次表上标黄;本组件只在
  「码里的批次在库存里查不到」时给一行提示(同样**不拦**继续领料)。

  显示口径:整数不带小数点、有小数才显示(与手机端其它数量一致)。
-->
<template>
  <div class="sci" :class="{ 'is-warn': notFound }">
    <div class="sci-top">
      <span class="sci-badge">{{ tt('二维码') }}</span>
      <span class="sci-code mono">{{ code || '—' }}</span>
    </div>
    <div class="sci-kvs">
      <span class="sci-kv">
        <i>{{ tt('批号') }}</i>
        <b class="mono">{{ batch || '—' }}</b>
      </span>
      <span v-if="hasQty" class="sci-kv">
        <i>{{ tt('数量') }}</i>
        <b class="num">{{ qtyText }}</b>
        <em v-if="unit">{{ kilograms ? weightUnit(unit) : unit }}</em>
      </span>
      <span class="sci-kv">
        <i>{{ tt('仓库') }}</i>
        <b>{{ warehouse || '—' }}</b>
      </span>
      <span v-if="hasAvail" class="sci-kv">
        <i>{{ tt('该批可用') }}</i>
        <b class="num">{{ availText }}</b>
      </span>
    </div>
    <div v-if="notFound" class="sci-warn">
      {{ tt('码里这一批在库存里没有找到:不影响继续,仓库/数量以金蝶库存为准') }}
    </div>
    <div v-else class="sci-note">{{ tt('二维码里的批次号与数量只作参考,不参与领料判定') }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { fmtWeight, weightUnit } from '@/business/mobileWeight'
import { fmtQty } from '@/business/mobilePick'

const props = defineProps({
  kilograms: Boolean,
  /** 码里的物料编码 */
  code: { type: String, default: '' },
  /** 码里的批次号(老码可能没有) */
  batch: { type: String, default: '' },
  /** 码里的数量(每箱数量;老码没有 ⇒ null/undefined,不显示这一格) */
  qty: { type: [Number, String], default: null },
  /** 连带出来的仓库(按「物料+批号」在库存里找到的那一行) */
  warehouse: { type: String, default: '' },
  /** 该批可用量(库存/可退),没有就不显示 */
  avail: { type: [Number, String], default: null },
  /** 计量单位(跟在数量后面) */
  unit: { type: String, default: '' },
  /** 码里的批次在库存/本单里没找到(给一行提示,不拦) */
  notFound: { type: Boolean, default: false },
})

const hasQty = computed(() => props.qty !== null && props.qty !== undefined && props.qty !== '' && Number(props.qty) > 0)
const qtyText = computed(() => props.kilograms ? fmtWeight(props.qty, props.unit) : fmtQty(props.qty))
const hasAvail = computed(() => props.avail !== null && props.avail !== undefined && props.avail !== '')
const availText = computed(() => props.kilograms ? fmtWeight(props.avail, props.unit) : fmtQty(props.avail))
</script>

<style scoped>
.sci {
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-left: 3px solid var(--el-color-primary-light-3);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}
.sci.is-warn {
  border-left-color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}
.sci-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.sci-badge {
  flex: none; padding: 0 6px; border-radius: 4px; font-size: 11px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
.sci.is-warn .sci-badge { background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2); }
.sci-code { font-size: 13px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sci-kvs { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 4px; font-size: 12px; }
.sci-kv { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; max-width: 100%; }
.sci-kv > i { font-style: normal; color: var(--el-text-color-placeholder); flex: none; }
.sci-kv > b { font-weight: 600; color: var(--el-text-color-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sci-kv > em { font-style: normal; color: var(--el-text-color-secondary); }
.sci-warn { margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--el-color-warning-dark-2); }
.sci-note { margin-top: 4px; font-size: 11px; color: var(--el-text-color-placeholder); }
</style>
