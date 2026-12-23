<!-- 生产领料申请。组装按物料逐项请领，混料保留批量生成，历史单据仅供查看。 -->
<template>
  <div class="mp">
    <div class="mp-top">
      <div class="mp-head">
        <span class="mp-title">{{ tt('生产领料申请') }}</span>
        <span v-if="baseUrl" class="mp-base" :title="baseUrl">{{ baseUrl }}</span>
      </div>
      <!-- 刷新(2026-11-01):keep-alive 下"已开单/未开单"不会自己更新,靠它拉最新 -->
      <el-button class="mp-refresh" size="small" :loading="listLoading" :disabled="busy" @click="refreshAll">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('扫工单') }}</span>
      </div>
      <div class="mp-row">
        <el-input
          ref="woInput"
          v-model="woText"
          :disabled="busy"
          :placeholder="tt('扫工单码或输入工单号')"
          size="large"
          clearable
          @keyup.enter="applyScan(woText)"
        />
        <el-button size="large" :disabled="busy" @click="applyScan(woText)">{{ tt('添加') }}</el-button>
        <el-button v-if="nativeScan" size="large" :disabled="busy" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="mp-hint">{{ tt('提交后由仓库按申请分次发料，审核后计入净已领。') }}</div>
      <div v-if="nativeMultiScan" class="mp-hint">{{ tt('组装工单请逐张填写，混料可批量生成。') }}</div>
      <div v-if="mixQueue.length" class="mp-queue">
        <div class="mp-queue-head">
          <span>{{ tt('混料领料') }} · {{ tt('待生成') }} {{ mixQueue.length }}</span>
          <span v-if="!busy" class="mp-queue-clear" @click="mixQueue = []">{{ tt('清空') }}</span>
        </div>
        <div v-for="(q, i) in mixQueue" :key="i" class="mp-queue-row">
          <span class="mp-queue-no mono">{{ q.woNo }}</span>
          <span class="mp-queue-line">{{ q.line > 0 ? '#' + q.line : '' }}</span>
          <span v-if="!busy" class="mp-queue-del" @click="mixQueue.splice(i, 1)">{{ tt('删除') }}</span>
        </div>
      </div>

      <div v-if="mixQueue.length && !assemblyQueue.length" class="mp-row mp-gen">
        <el-checkbox v-model="autoPrint" :disabled="busy" size="large">{{ tt('生成后自动打印领料单（含二维码）') }}</el-checkbox>
        <el-button
          type="primary"
          size="large"
          :loading="genLoading"
          :disabled="!canGenerate"
          @click="generateBatch"
        >
          {{ mixQueue.length > 1 ? tt('批量生成') + ' (' + mixQueue.length + ')' : tt('生成') }}
        </el-button>
      </div>
    </section>

    <!-- 组装只展示当前一张工单行。多选扫码的其余工单逐张确认，不能从批量生成入口绕过。 -->
    <section v-if="assemblyQueue.length" ref="sheetCard" class="mp-card mp-sheet-card">
      <div class="mp-sec">
        <div>
          {{ tt('组装领料') }}
          <div class="mp-sh-current mono">
            {{ assemblyQueue[0].woNo }}<template v-if="assemblyQueue[0].line"> #{{ assemblyQueue[0].line }}</template>
          </div>
        </div>
        <el-button class="mp-sec-close" text :disabled="busy" @click="nextSheet">
          {{ assemblyQueue.length > 1 ? tt('跳过') : tt('收起') }}
        </el-button>
      </div>
      <div v-if="assemblyQueue.length > 1" class="mp-sh-switch">
        <span>{{ tt('切换工单') }}</span>
        <div class="mp-sh-pending">
          <button v-for="q in assemblyQueue.slice(1)" :key="q.woNo + '#' + q.line" type="button"
                  class="mp-sh-queued mono" :disabled="busy" @click="openAssembly([q])">
            {{ q.woNo }}<template v-if="q.line"> #{{ q.line }}</template>
          </button>
        </div>
      </div>
      <div v-if="sheetLoading" class="mp-empty">{{ tt('加载中') }}</div>
      <template v-else-if="sheet">
        <div v-if="draftExpired" class="mp-warn" role="alert">{{ tt('用料表已变化，请重新填写请领数量。') }}</div>
        <div class="mp-sh-head">
          <div class="mp-sh-p">{{ wo.产品名称 || wo.物料编码 || '—' }}</div>
          <div class="mp-sh-meta">
            <span><i>{{ tt('物料编码') }}</i>{{ wo.物料编码 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ wo.规格型号 || '—' }}</span>
            <span><i>{{ tt('排产数量') }}</i><b>{{ fmtQty(wo.排产数量) }} {{ wo.计量单位 }}</b></span>
            <span><i>BOM</i>{{ bomLabel }}</span>
          </div>
        </div>
        <PickRequestStatus :row="sheetStatus" v-bind="requestControls" @change="selectRequest" />
        <div v-if="sheet.BOM已变更" class="mp-warn">
          {{ tt('BOM 已变更，请核对新清单。') }}
          {{ sheet.BOM已变更.首批单据编号 }}
          <template v-if="sheet.BOM已变更.首批版本号">v{{ sheet.BOM已变更.首批版本号 }}</template>
          → {{ bomLabel }}
        </div>
        <div v-if="sheet.批次?.length" class="mp-sh-batches">
          <button
            v-for="b in sheet.批次" :key="b.id" type="button" class="mp-sh-batch"
            :class="{ done: b.状态 === '已完成' }" @click="openDoc({ 台账id: b.id })"
          >
            {{ tt('第{n}批').replace('{n}', String(b.批次号 || 1)) }} {{ b.领料单号 }}
            <em>{{ tt(b.状态 === '已完成' ? '已完成' : '未完成') }}</em>
          </button>
        </div>
        <div v-if="sheetEditable" class="mp-hint">{{ tt('按工单和 BOM 计算总需求，逐项填写本次请领数量。') }}</div>

        <div
          v-for="r in rows" :key="r.行序" class="mp-sh-row"
          :class="{ 'is-semi': r.半成品, 'is-over': totals.overRows.includes(r.行序) || totals.invalidRows.includes(r.行序) }"
        >
          <div class="mp-sh-name">
            <b>{{ r.名称 || r.编码 }}</b>
            <span class="mono">{{ r.编码 }}</span>
            <span v-if="r.规格">{{ r.规格 }}</span>
            <span v-if="r.半成品">{{ tt('半成品·不领料') }}</span>
            <span v-else>{{ tt('单件用量') }} {{ r.单件用量 }} {{ r.单位 }}</span>
          </div>
          <template v-if="!r.半成品">
            <dl class="mp-sh-counts">
              <div><dt>{{ tt('总需求') }}</dt><dd>{{ fmtQty(r.总需求) }}</dd></div>
              <div class="mp-sh-left"><dt>{{ tt('计划内剩余') }}</dt><dd>{{ fmtQty(sheetEditable ? planRemaining(r) : 0) }}</dd></div>
              <div><dt>{{ tt('待发') }}</dt><dd>{{ fmtQty(r.待发) }}</dd></div>
              <div><dt>{{ tt('待审核') }}</dt><dd>{{ fmtQty(r.待审核) }}</dd></div>
              <div><dt>{{ tt('净已领') }}</dt><dd>{{ fmtQty(r.净已领) }}</dd></div>
            </dl>
            <label v-if="sheetEditable" class="mp-sh-qty">
              <span>{{ tt('本次请领') }}<template v-if="r.单位"> ({{ r.单位 }})</template></span>
              <el-input-number
                v-model="r.请领" :controls="false" size="large" inputmode="decimal"
                :aria-label="r.编码 + ' ' + tt('本次请领')"
                :disabled="busy || !sheet.申请版本"
                @focus="$event.target.select()"
              />
            </label>
            <div v-if="sheetEditable && r.请领 > planRemaining(r)" class="mp-sh-limit"
                 :class="{ 'is-blocked': r.请领 > r.剩余 }" :role="r.请领 > r.剩余 ? 'alert' : 'status'">
              <b>{{ r.请领 > r.剩余 ? tt('超出可请领数量') : tt('超计划请领') }}</b>
              <span>{{ tt('本次最多可领') }} <b>{{ fmtQty(r.剩余) }} {{ r.单位 }}</b></span>
              <span>{{ tt('累计请领上限') }} {{ fmtQty(r.请领上限) }} {{ r.单位 }}</span>
              <span v-if="sheet.请领依据?.上道工序">
                {{ tt('上道已报工') }} · {{ tt(sheet.请领依据.上道工序) }} {{ fmtQty(sheet.请领依据.上道已报工) }}
                <template v-if="sheet.请领依据.上道已报工 !== sheet.请领依据.上道折成品">
                  · {{ tt('折合成品') }} {{ fmtQty(sheet.请领依据.上道折成品) }} {{ wo.计量单位 }}
                </template>
              </span>
            </div>
          </template>
        </div>
        <div v-if="totals.invalidRows.length" class="mp-warn">{{ tt('请填写非负数量，最多保留四位小数。') }}</div>
        <div v-if="sheetEditable" class="mp-row mp-gen">
          <span class="mp-sh-count">{{ tt('本次请领') }} <b>{{ totals.chosen }}</b> {{ tt('项') }}</span>
          <el-button text :disabled="busy" @click="rows = toSheetRows(sheet)">{{ tt('清空数量') }}</el-button>
          <el-checkbox v-model="autoPrint" :disabled="busy" size="large">{{ tt('生成后自动打印领料单（含二维码）') }}</el-checkbox>
          <el-button type="primary" size="large" :loading="sheetGenLoading" :disabled="busy || !sheetCanGenerate" @click="generateFromSheet">
            {{ tt('提交请领') }}
          </el-button>
        </div>
      </template>
      <div v-if="sheetError" class="mp-warn" role="alert">
        {{ sheetError }}
        <el-button text :disabled="busy" @click="loadSheet">{{ tt('刷新') }}</el-button>
      </div>
    </section>

    <!-- ② 本次生成结果 -->
    <section v-if="results.length || failures.length" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('生成结果') }}</span>
        <span class="mp-sec-ok" v-if="results.length">{{ tt('成功') }} {{ results.length }}</span>
        <span class="mp-sec-warn" v-if="failures.length">{{ tt('失败') }} {{ failures.length }}</span>
      </div>

      <div v-for="r in results" :key="'ok' + r.领料单号" class="mp-res is-ok">
        <div class="mp-res-l1">
          <span class="mp-res-wo">{{ r.工单号 }}<i v-if="r.工单行号"> #{{ r.工单行号 }}</i></span>
          <!-- 2026-12-11 分批:同一工单行会有第 1/2/3 批,生成结果里必须标出是第几批 -->
          <span v-if="r.批次号" class="mp-res-batch">{{ tt('第{n}批').replace('{n}', String(r.批次号 || 1)) }}</span>
          <span class="mp-res-tag">{{ r.重复 ? tt('已存在') : tt('已生成') }}</span>
        </div>
        <div class="mp-res-l2 mono">{{ r.领料单号 || '—' }}</div>
      </div>

      <div v-for="(f, i) in failures" :key="'bad' + i" class="mp-res is-bad">
        <div class="mp-res-l1">
          <span class="mp-res-wo">{{ f.工单号 }}<i v-if="f.工单行号"> #{{ f.工单行号 }}</i></span>
          <span class="mp-res-tag is-bad">{{ tt('失败') }}</span>
        </div>
        <div class="mp-res-l2">{{ f.原因 }}</div>
      </div>
    </section>

    <section ref="statusCard" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('工单请领状态') }}</span>
      </div>
      <div class="mp-row">
        <el-input
          v-model="keyword"
          :placeholder="tt('工单号 / 产品名称')"
          size="large"
          clearable
          @keyup.enter="loadWoStatus"
        />
        <el-button size="large" :loading="listLoading" @click="loadWoStatus">{{ tt('查询') }}</el-button>
      </div>

      <div v-if="!woList.length" class="mp-empty">{{ tt('没有查到工单') }}</div>

      <!-- 未开单(2026-10-30:与「生产领料」的未完成/已完成同款分组,各自可展开收起) -->
      <div class="mp-grp-head" @click="openTodo = !openTodo">
        <span class="mp-grp-title">{{ tt('未开单') }}</span>
        <span class="mp-grp-num">{{ woTodo.length }}</span>
        <span class="mp-grp-arrow" :class="{ open: openTodo }">›</span>
      </div>
      <template v-if="openTodo">
        <div v-if="!woTodo.length" class="mp-empty">{{ tt('没有未开单的工单') }}</div>
        <div
          v-for="w in woTodo"
          :key="'t' + w.工单号 + '#' + w.工单行号"
          class="mp-wo-row"
        >
          <div class="mp-wo-l1">
            <span class="mp-wo-no">{{ w.工单号 }}<i> #{{ w.工单行号 }}</i></span>
            <span class="mp-wo-tag" :class="tagClass(w)">{{ tagText(w) }}</span>
            <el-button
              v-if="canRequest(w)" type="primary" plain :disabled="busy"
              @click.stop="askKind([{ woNo: w.工单号, line: Number(w.工单行号) }])"
            >{{ tt('请领') }}</el-button>
          </div>
          <div class="mp-wo-l2">
            <span class="mp-wo-p">{{ w.产品名称 || w.产品编号 || '—' }}</span>
            <span class="mp-wo-qty">{{ tt('排产') }} {{ fmtQty(w.排产数量) }}</span>
          </div>
          <!-- 未开单同样列出 物料编码/规格型号/计量单位(与已开单一致,2026-11-04) -->
          <div class="mp-wo-l2b">
            <span><i>{{ tt('物料编码') }}</i>{{ w.产品编号 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ w.产品规格 || '—' }}</span>
            <span><i>{{ tt('计量单位') }}</i>{{ w.产品单位 || '—' }}</span>
          </div>
          <PickRequestStatus :row="w" v-bind="requestControls" @change="selectRequest" />
        </div>
      </template>

      <!-- 已开单:可点开看明细(只读) -->
      <div class="mp-grp-head" @click="openCreated = !openCreated">
        <span class="mp-grp-title">{{ tt('已开单') }}</span>
        <span class="mp-grp-num">{{ woCreated.length }}</span>
        <span class="mp-grp-arrow" :class="{ open: openCreated }">›</span>
      </div>
      <template v-if="openCreated">
        <div v-if="!woCreated.length" class="mp-empty">{{ tt('还没有已开单的工单') }}</div>
        <div
          v-for="w in woCreated"
          :key="'c' + w.工单号 + '#' + w.工单行号"
          class="mp-wo-row is-done is-click"
          @click="openDoc(w)"
        >
          <div class="mp-wo-l1">
            <span class="mp-wo-no">{{ w.工单号 }}<i> #{{ w.工单行号 }}</i></span>
            <span class="mp-wo-tag" :class="tagClass(w)">{{ tagText(w) }}</span>
            <el-button
              v-if="canRequest(w)" type="primary" plain :disabled="busy"
              @click.stop="askKind([{ woNo: w.工单号, line: Number(w.工单行号) }])"
            >{{ tt('请领') }}</el-button>
          </div>
          <div class="mp-wo-l2">
            <span class="mp-wo-p">{{ w.产品名称 || w.产品编号 || '—' }}</span>
            <span class="mp-wo-qty">{{ tt('排产') }} {{ fmtQty(w.排产数量) }}</span>
          </div>
          <!-- 🔴 2026-11-04 用户口径:「外面的信息不够,没有物料编码单位名称规格型号,但是明细是有的」。
               列表原来只显示产品名称 + 排产数量,编码/规格/单位要等点开明细才看得到;
               这里补一行:产品编号 · 规格型号 · 计量单位(缺值显示 —,不留空)。 -->
          <div class="mp-wo-l2b">
            <span><i>{{ tt('物料编码') }}</i>{{ w.产品编号 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ w.产品规格 || '—' }}</span>
            <span><i>{{ tt('计量单位') }}</i>{{ w.产品单位 || '—' }}</span>
          </div>
          <!-- 2026-12-11(方案 §4.2,用户报障「两张单没法被同时查看到,只能显示第一次生成的
               领料单种类」):工单视角**平铺列出全部单**(组装各批 + 混料),点哪张开哪张;
               老前端/老后端没有 `单据` 数组时退回单行显示不变。 -->
          <div v-if="(w.单据 || []).length" class="mp-wo-docs">
            <span
              v-for="doc in w.单据"
              :key="doc.id"
              class="mp-wo-doc"
              :class="String(doc.领料类型) === '混料' ? 'is-mix' : 'is-asm'"
              @click.stop="openDoc({ 台账id: doc.id })"
            >
              {{ tt(doc.领料类型 || '组装') }}
              <em v-if="Number(doc.批次号) > 1">{{ tt('第{n}批').replace('{n}', String(doc.批次号)) }}</em>
              <b class="mono">{{ doc.领料单号 }}</b>
              <i>{{ tt(doc.状态 === '已完成' ? '已完成' : '未完成') }}</i>
              <i v-if="Number(doc.已提交次数) > 1">· {{ tt('已提交{n}次').replace('{n}', String(doc.已提交次数)) }}</i>
            </span>
          </div>
          <div v-else class="mp-wo-l3">
            <span class="mp-wo-kind" :class="String(w.领料类型) === '混料' ? 'is-mix' : 'is-asm'">
              {{ tt(w.领料类型 || '组装') }}<template v-if="Number(w.已开单数) > 1"> +{{ Number(w.已开单数) - 1 }}</template>
            </span>
            <span class="mono">{{ w.领料单号 }}</span>
            <span class="mp-wo-prog">{{ tt('已提交发料') }} {{ w.已领项数 || 0 }}/{{ w.物料项数 || 0 }}</span>
            <span class="mp-wo-more">{{ tt('看明细') }} ›</span>
          </div>
          <PickRequestStatus :row="w" v-bind="requestControls" @change="selectRequest" />
        </div>
      </template>
    </section>

    <!-- 底栏:本面板的终点就是"生单完成";去领料是另一个面板的事 -->
    <div class="mp-foot">
      <el-button size="large" :disabled="busy || (!results.length && !failures.length)" @click="clearAll">
        {{ tt('清空结果') }}
      </el-button>
      <el-button size="large" @click="loadWoStatus">{{ tt('刷新开单状态') }}</el-button>
    </div>

    <!-- 只读查看本次申请的发料进度，留在申请工作台。 -->
    <el-drawer
      v-model="detailOpen"
      :title="detail.领料单号 || tt('领料明细')"
      direction="rtl"
      :size="drawerSize"
      class="mp-dv-drawer"
      :destroy-on-close="true"
    >
      <div v-if="detailLoading" class="mp-empty">{{ tt('加载中') }}</div>
      <template v-else>
        <!-- 🔴 2026-11-04 用户口径:「生产领料和生成生产领料这两个面板的**主物料**都没有标明
             物料编码和规格型号和计量单位,信息不完全」。
             ⇒ 抬头补上主物料(工单行产品)的编码 / 规格型号 / 计量单位,与明细行同一口径:
               物料编码取台账快照(生单那一刻的产品编号),规格型号与单位取工单行(plang.gg/jldw)。
               缺值一律显示 —,不省略整行(否则看着像"没这个信息")。 -->
        <div class="mp-dv-head">
          <div class="mp-kv"><span>{{ tt('工单号') }}</span><b>{{ detail.工单号 }}<i v-if="detail.工单行号"> #{{ detail.工单行号 }}</i></b></div>
          <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ detail.产品名称 || '—' }}</b></div>
          <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ detail.产品编号 || '—' }}</b></div>
          <div class="mp-kv"><span>{{ tt('规格型号') }}</span><b>{{ detailWo.规格型号 || '—' }}</b></div>
          <div class="mp-kv"><span>{{ tt('计量单位') }}</span><b>{{ detailWo.计量单位 || '—' }}</b></div>
          <div class="mp-kv"><span>{{ tt('状态') }}</span><b :class="{ ok: String(detail.状态) === '已完成' }">{{ tt(detail.状态 || '') }}</b></div>
          <div class="mp-kv"><span>{{ tt('发齐项数') }}</span><b>{{ detail.领满项数 ?? detail.已领项数 ?? 0 }} / {{ detail.需求项数 ?? detail.物料项数 ?? 0 }}</b></div>
          <div v-if="detail.退料单号" class="mp-kv"><span>{{ tt('退料单号') }}</span><b>{{ detail.退料单号 }}</b></div>
        </div>
        <div class="mp-dv-title">{{ tt('领料明细') }}</div>
        <div v-if="!(detail.领料明细 || []).length" class="mp-empty">{{ tt('没有明细') }}</div>
        <!-- 🔴 2026-11-04 用户口径:「表头是要带物料编码和规格型号和计量单位的,信息不完全」。
             原来是「名称 + 编码·规格·仓库 一行小字 + 右侧 已领/需求」,手机上看不清编码与规格;
             改成:名称/数量一行,下面三行标签对(物料编码 / 规格型号 / 计量单位),再加仓库。 -->
        <div v-for="r in (detail.领料明细 || [])" :key="r.行号" class="mp-dv-line">
          <div class="mp-dv-main">
            <div class="mp-dv-name">{{ r.名称 || r.编码 }}</div>
            <dl class="mp-dv-fields">
              <div><dt>{{ tt('物料编码') }}</dt><dd>{{ r.编码 || '—' }}</dd></div>
              <div><dt>{{ tt('规格型号') }}</dt><dd>{{ r.规格 || '—' }}</dd></div>
              <div><dt>{{ tt('计量单位') }}</dt><dd>{{ r.单位 || '—' }}</dd></div>
              <div v-if="r.仓库"><dt>{{ tt('仓库') }}</dt><dd>{{ r.仓库 }}</dd></div>
            </dl>
            <SubstitutionInfo :row="r" pick :closed="detail.状态 === '已完成'" />
          </div>
          <div class="mp-dv-qty">
            <div class="mp-q-row">
              <span class="mp-q-lab">{{ tt('请领数量') }}</span>
              <b class="num">{{ r.BOM用量 > 0 ? fmtQty(r.BOM用量) : '—' }}</b>
              <i>{{ r.单位 }}</i>
            </div>
            <div class="mp-q-row" :class="{ ok: r.BOM用量 > 0 && Number(r.已审核发料数量) >= Number(r.BOM用量) }">
              <span class="mp-q-lab">{{ tt(r.已审核发料数量 == null ? '已提交发料' : '已审核发料') }}</span>
              <b class="num">{{ fmtQty(r.已审核发料数量 ?? r.已提交数量) }}</b>
              <i>{{ r.单位 }}</i>
            </div>
            <div v-if="r.待审核数量 > 0" class="mp-q-row">
              <span class="mp-q-lab">{{ tt('待审核') }}</span>
              <b class="num">{{ fmtQty(r.待审核数量) }}</b>
              <i>{{ r.单位 }}</i>
            </div>
          </div>
        </div>
        <div class="mp-dv-note">{{ tt('只读查看发料进度') }}</div>
      </template>
    </el-drawer>

    <!-- 扫完工单码先选**生成哪一种**(2026-12-02 用户口径
         「不要同时生成,现在需要和生产领料扫工单码一样做选择」) -->
    <PickCreateKindDialog v-model="kindVisible" :targets="kindTargets" @pick="onKindPicked" />
    <PickRequestDialog v-if="requestTarget" :row="requestTarget" :queued="queuedRequests"
      @saved="requestSaved" @cancel="requestTarget = null" />
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, nextTick, ref } from 'vue'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { canDo } from '@core/auth/panelAccess'
import { useUserStore } from '@/stores/user'
import { tt } from '@/i18n'
import { parseWorkOrderCode } from '@/business/scanCode'
import { focusScanNow } from '@/business/scanFocus'
import { printWoQr } from '@/business/print-formats'
import { queueToPrintStation, PRINT_TYPE_PICK_SLIP } from '@/business/printStation'
import { fmtQty, printJobsOf } from '@/business/mobilePick'
import {
  toSheetRows, planRemaining, sheetTotals, buildGeneratePayload, appendWorkOrders,
  prioritizeWorkOrders, saveSheetDraft, resolveAssemblySheet,
} from '@/business/pickSheet'
import PickCreateKindDialog from './PickCreateKindDialog.vue'
import PickRequestStatus from './PickRequestStatus.vue'
import PickRequestDialog from './PickRequestDialog.vue'
import { canRequest, inRequestScope } from './pickRequestState'
import SubstitutionInfo from './SubstitutionInfo.vue'

const woInput = ref(null)
const woText = ref('')
// 仅存放混料工单，组装另走逐张填单。
const mixQueue = ref([])
const kindVisible = ref(false)
const kindTargets = ref([])
// 2026-12-11 用户口径「修改为默认不勾选」:默认**不**自动出纸(要纸时现场自己勾,或在单据页补打)
const autoPrint = ref(false)
const genLoading = ref(false)
const results = ref([])
const failures = ref([])
const keyword = ref('')
const listLoading = ref(false)
const errText = ref('')
const okText = ref('')

const woList = ref([])
const statusCard = ref(null)
const requestTarget = ref(null)
const requestRefreshing = ref(false)
const userStore = useUserStore()

/** 明细抽屉(就地查看,不跳页 —— 见 openDoc 注释) */
const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref({})

// 新扫的组装工单优先展示，其他工单可点单号切回。加载用料表本身不占用需求。
const assemblyQueue = ref([])
const draftExpired = ref(false)
const sheetCard = ref(null)
const sheet = ref(null)
const rows = ref([])
const sheetLoading = ref(false)
const sheetGenLoading = ref(false)
const sheetError = ref('')
const busy = computed(() => genLoading.value || sheetLoading.value || sheetGenLoading.value
  || !!requestTarget.value || requestRefreshing.value)
const requestControls = computed(() => ({
  editable: canDo(userStore, 'MOBILE_PICK_CREATE', 'create'),
  disabled: busy.value || listLoading.value || kindVisible.value,
}))
const detailWo = computed(() => detail.value.工单 || {})
const wo = computed(() => sheet.value?.工单 || {})
const sheetStatus = ref({})
const sheetEditable = computed(() => canRequest(sheetStatus.value))
const bomLabel = computed(() => {
  const b = sheet.value?.BOM || {}
  if (!b.单据编号) return b.来源 ? tt(b.来源) : '—'
  return b.单据编号 + (b.版本号 ? ' v' + b.版本号 : '')
})
const totals = computed(() => sheetTotals(rows.value))
const sheetCanGenerate = computed(() => sheetEditable.value && !!sheet.value?.申请版本 && totals.value.chosen > 0
  && !totals.value.overRows.length && !totals.value.invalidRows.length)

// 只扫工单号时队列行号为 0，用料表返回后按已解析的真实行号处理。
const currentSheet = computed(() => wo.value.工单号
  ? { woNo: wo.value.工单号, line: wo.value.工单行号 } : assemblyQueue.value[0])
const queuedRequests = computed(() => [currentSheet.value, ...assemblyQueue.value.slice(1), ...mixQueue.value])

function selectRequest(row) {
  if (!requestControls.value.disabled && requestControls.value.editable) requestTarget.value = { ...row }
}

async function requestSaved(change) {
  const row = requestTarget.value
  const inScope = q => inRequestScope(row, q, change.整单)
  requestRefreshing.value = true
  requestTarget.value = null
  clearMsg()
  try {
    const current = currentSheet.value
    const selected = inScope(current)
    if (change.停止) {
      mixQueue.value = mixQueue.value.filter(q => !inScope(q))
      assemblyQueue.value = assemblyQueue.value.filter((q, i) => !inScope(i === 0 ? current : q))
      if (selected) {
        sheet.value = null
        rows.value = []
        sheetError.value = ''
        if (!assemblyQueue.value.length) {
          keyword.value = change.woNo
          openTodo.value = openCreated.value = true
        }
      }
    }
    const source = change.woNo + (change.整单 ? '' : ' #' + change.line)
    okText.value = source + ' · ' + (change.停止 ? tt('请领已结束') : tt('请领已恢复'))
    await Promise.all([loadWoStatus(), selected && loadSheet()])
    await nextTick()
    if (selected && !assemblyQueue.value.length) statusCard.value?.scrollIntoView?.({ block: 'start' })
  } finally {
    requestRefreshing.value = false
  }
}

function openAssembly(targets) {
  if (busy.value) return
  if (!assemblyQueue.value.length) clearAll()
  else clearMsg()
  assemblyQueue.value = prioritizeWorkOrders(assemblyQueue.value, targets)
  loadSheet()
}

async function loadSheet() {
  const target = assemblyQueue.value[0]
  if (!target || sheetLoading.value) return
  saveSheetDraft(assemblyQueue.value, sheet.value, rows.value)
  sheetLoading.value = true
  sheetError.value = ''
  sheet.value = null
  rows.value = []
  await nextTick()
  sheetCard.value?.scrollIntoView?.({ block: 'start' })
  try {
    const res = await request.get('/px/mobilePick/pickSheet', {
      params: { woNo: target.woNo, line: target.line },
    })
    const data = unwrapStrict(res) || {}
    if (!data.申请版本 || !data.工单?.工单号 || data.工单.工单行号 == null) {
      sheetError.value = tt('用料表缺少申请版本或工单行，请刷新后重试。')
      return
    }
    const resolved = resolveAssemblySheet(assemblyQueue.value, data)
    assemblyQueue.value = resolved.queue
    draftExpired.value = resolved.stale
    sheet.value = data
    sheetStatus.value = data.工单
    rows.value = resolved.rows
    if (!rows.value.length) sheetError.value = tt('这个产品在组装物料清单里没有可用明细')
  } catch (e) {
    sheetError.value = errMsgOf(e) || tt('加载用料表失败')
  } finally {
    sheetLoading.value = false
  }
}

async function nextSheet() {
  assemblyQueue.value.shift()
  sheet.value = null
  rows.value = []
  sheetError.value = ''
  if (assemblyQueue.value.length) await loadSheet()
  else focusScanNow(() => woInput.value, { delay: 200 })
}

async function generateFromSheet() {
  if (busy.value || !sheetCanGenerate.value) return
  const payload = buildGeneratePayload(rows.value, sheet.value)
  if (!payload) return
  sheetGenLoading.value = true
  sheetError.value = ''
  clearMsg()
  try {
    const res = await request.post('/px/mobilePick/generateBatch', {
      ...payload,
      打印: autoPrint.value,
    })
    const d = unwrapStrict(res) || {}
    const result = {
      工单号: payload.woNo,
      工单行号: payload.line,
      领料单号: d.领料单号,
      领料类型: '组装',
      批次号: d.批次号,
      重复: !!d.重复,
      打印: d.打印,
    }
    results.value.unshift(result)
    okText.value = `${tt('已生成')} ${d.领料单号 || ''} · ${tt('第{n}批').replace('{n}', String(d.批次号 || 1))}`
    if (autoPrint.value) await autoPrintAll([result])
    openCreated.value = true
    await Promise.all([nextSheet(), loadWoStatus()])
  } catch (e) {
    // 失败后保留手填数量；旧申请版本由服务端拒绝，用户可主动刷新重填。
    sheetError.value = errMsgOf(e) || tt('生成失败')
  } finally {
    sheetGenLoading.value = false
  }
}

/**
 * 看明细抽屉的宽度(2026-11-04)。
 *
 * <p>🔴 原来写死 `size="620px"` —— 手机屏宽才 375~430px,抽屉比屏幕还宽,
 * 内容被挤到屏外、右侧数量看不全,就是用户报的「电脑端正常但手机端显示异常」。
 * 改成:手机(≤640px)占满屏宽,桌面仍 620px;监听 resize 以免旋转/切窗口后不更新。
 */
const winW = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
const drawerSize = computed(() => (winW.value <= 640 ? '100%' : '620px'))
function onWinResize() { winW.value = window.innerWidth }

const nativeScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scan)
/** 多选扫码(2026-11-05):只有新版 APK 才有 scanMulti;旧 APK / 浏览器里不显示这个按钮 */
const nativeMultiScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scanMulti)
const baseUrl = (() => {
  try { return (window.YjNative && window.YjNative.getBaseUrl && window.YjNative.getBaseUrl()) || '' } catch { return '' }
})()

const canGenerate = computed(() => mixQueue.value.length > 0 && !busy.value && !assemblyQueue.value.length)

/** 分组展开状态(与「生产领料」的未完成/已完成同款:默认展开未开单、收起已开单) */
const openTodo = ref(true)
const openCreated = ref(false)

/**
 * 拆成两组(2026-10-30 用户口径:「把开单和未开单分成两个状态,和生产领料的已完成和未完成一样」)。
 *
 * <p>判据 = 有没有台账行(已开单)。开不了单的(未排产/已结案)仍留在"未开单"组里,
 * 靠行上的红标签说明原因 —— 不单独塞第三组,否则分组会随业务原因越裂越多。
 */
const woTodo = computed(() => (woList.value || []).filter((w) => !w.已开单))
const woCreated = computed(() => (woList.value || []).filter((w) => w.已开单))

function clearMsg() { errText.value = ''; okText.value = '' }
function errMsgOf(e) { return e?.response?.data?.message || e?.message || '' }

/** 在本页抽屉内查看已申请单据，不进入仓库操作。 */
async function openDoc(w) {
  const id = w && w.台账id
  if (!id) return
  detail.value = { 工单号: w.工单号, 工单行号: w.工单行号, 领料明细: [] }
  detailOpen.value = true
  detailLoading.value = true
  clearMsg()
  try {
    const res = await request.get('/px/mobilePick/doc', { params: { id } })
    detail.value = res.data?.data || res.data || {}
  } catch (e) {
    errText.value = errMsgOf(e) || tt('加载单据失败')
    detailOpen.value = false
  } finally {
    detailLoading.value = false
  }
}

/** 工单行的开单标签 */
function tagText(w) {
  if (w.异常) return tt(w.异常)
  if (!w.已开单) return tt('未开单')
  // 第一张申请已完成不代表整行领料完成，各批次状态在单据上显示。
  if (w.请领状态) return tt('已开单')
  return String(w.状态 || '') === '已完成' ? tt('已完成') : tt('已开单')
}
function tagClass(w) {
  if (w.异常) return 'is-bad'
  if (!w.已开单) return 'is-todo'
  if (w.请领状态) return w.请领状态 === '领料完成' ? 'is-done' : 'is-open'
  return String(w.状态 || '') === '已完成' ? 'is-done' : 'is-open'
}

function clearAll() {
  results.value = []
  failures.value = []
  clearMsg()
}

onMounted(() => {
  nextTick(() => woInput.value?.focus?.())
  bindScan()
  loadWoStatus()
  window.addEventListener('resize', onWinResize)
})

/** 本页的扫码回调(具名,便于按引用撤销别人的绑定) */
function onScanResult(code, ok) { if (ok && code) applyScan(code) }

function onScanMultiResult(codes) {
  if (busy.value || kindVisible.value) return
  const list = Array.isArray(codes) ? codes : []
  clearMsg()
  if (!list.length) return
  woText.value = ''
  const targets = []
  let skipped = 0
  for (const raw of list) {
    const p = parseWorkOrderCode(String(raw || '').trim())
    if (!p.ok) { skipped++; continue }
    const line = Number(p.line) || 0
    targets.push({ woNo: p.wo, line })
  }
  if (!targets.length) {
    errText.value = tt('没有可加入的工单码')
    nextTick(() => woInput.value?.focus?.())
    return
  }
  if (skipped) okText.value = `${tt('跳过')} ${skipped}`
  // 2026-12-02:这批工单统一选一次类型(多选扫码不该逐张问)
  askKind(targets)
}

function bindScan() {
  if (typeof window !== 'undefined') {
    window.__yjScanResult = onScanResult
    window.__yjScanResultMulti = onScanMultiResult
  }
}

/**
 * 回到本页时自动重拉(2026-11-01)。
 *
 * <p>keep-alive 会保留实例:从生产领料页返回时「已开单/未开单」还是旧的分组,
 * 刚生成过单据的工单仍显示在"未开单"里。首次挂载已由 mounted 加载,这里跳过。
 *
 * <p>🔴 2026-11-02:激活时必须重新绑定本页回调 —— 三个手机页共用一个
 * `window.__yjScanResult` 槽,旧页面的回调留着会让本页扫码走错解析逻辑。
 */
let activatedOnce = false
onActivated(() => {
  bindScan()
  if (!activatedOnce) { activatedOnce = true; return }
  if (!assemblyQueue.value.length && !detailOpen.value) focusScanNow(() => woInput.value)
  loadWoStatus()
})

onDeactivated(() => {
  try {
    if (window.__yjScanResult === onScanResult) delete window.__yjScanResult
    if (window.__yjScanResultMulti === onScanMultiResult) delete window.__yjScanResultMulti
  } catch { /* ignore */ }
})

onBeforeUnmount(() => {
  try {
    if (window.__yjScanResult === onScanResult) delete window.__yjScanResult
    if (window.__yjScanResultMulti === onScanMultiResult) delete window.__yjScanResultMulti
  } catch { /* ignore */ }
  window.removeEventListener('resize', onWinResize)
})

/** 刷新按钮:重拉工单列表并清提示 */
async function refreshAll() {
  errText.value = ''
  okText.value = ''
  await Promise.all([loadWoStatus(), loadSheet()])
  if (!errText.value && !sheetError.value) okText.value = tt('已刷新')
}

/**
 * 扫码(2026-11-05 用户口径:「只要扫码一个按钮,然后扫码界面变成勾选确认就可以了,
 * 因为生成保持批量生成」)。
 *
 * <p>⇒ 这一个按钮统一走**多选确认**:新版 APK 调 `scanMulti()`(扫码页里勾选 → 确定,
 * 可一次带回多个工单码);老 APK 没有这个能力就退回单码 `scan()`,行为与以前一致。
 */
function scanInto() {
  const yj = (typeof window !== 'undefined') ? window.YjNative : null
  if (!yj || (typeof yj.scanMulti !== 'function' && typeof yj.scan !== 'function')) {
    errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入')
    return
  }
  try {
    if (typeof yj.scanMulti === 'function') yj.scanMulti()
    else yj.scan()
  } catch { errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入') }
}

function applyScan(code) {
  if (busy.value || kindVisible.value) return
  clearMsg()
  const p = parseWorkOrderCode(code)
  if (!p.ok) { errText.value = tt('请先扫描或输入工单号'); return }
  askKind([{ woNo: p.wo, line: p.line }])
  woText.value = ''
}

function askKind(targets) {
  if (busy.value || kindVisible.value || !targets.length) return
  if (targets.length === 1) {
    const target = targets[0]
    const row = woList.value.find(w => inRequestScope(w, target))
    if (row && !canRequest(row)) {
      keyword.value = row.工单号
      openTodo.value = openCreated.value = true
      loadWoStatus()
      statusCard.value?.scrollIntoView?.({ block: 'start' })
      return
    }
  }
  kindTargets.value = targets
  kindVisible.value = true
}

function onKindPicked(kind) {
  const targets = kindTargets.value
  kindTargets.value = []
  if (busy.value || !targets.length) return
  if (kind === '组装') return openAssembly(targets)
  if (kind !== '混料') return
  const before = mixQueue.value.length
  mixQueue.value = appendWorkOrders(mixQueue.value, targets)
  const added = mixQueue.value.length - before
  if (!added) {
    okText.value = tt('这张工单已在待生成列表里')
  } else {
    okText.value = `${tt('已加入')} ${added} ${tt('张工单')} · ${tt(kind)}`
  }
  nextTick(() => woInput.value?.focus?.())
}

/** 批量生成:逐张提交,成功的进结果列表,失败的带原因留在失败列表 */
async function generateBatch() {
  if (!canGenerate.value) return
  genLoading.value = true
  clearMsg()
  results.value = []
  failures.value = []
  try {
    const res = await request.post('/px/mobilePick/create/batch', {
      items: mixQueue.value.map((q) => ({ woNo: q.woNo, line: q.line, kind: '混料' })),
      // 打印载荷由后端给;这里传**当前勾选值**(2026-12-11 起默认不勾 = 不打印)
      打印: autoPrint.value,
    })
    const d = unwrapStrict(res) || {}
    results.value = Array.isArray(d.成功) ? d.成功 : []
    failures.value = Array.isArray(d.失败) ? d.失败 : []
    mixQueue.value = []

    if (results.value.length) {
      openCreated.value = true
      // 已开过单的那几张:不生单、但按原单重打(2026-11-06 用户口径)
      const dupN = results.value.filter((r) => r.重复).length
      okText.value = `${tt('成功')} ${d.成功数 || results.value.length}`
        + (dupN > 0 ? ' · ' + tt(autoPrint.value ? '已开过单的按原单重打' : '已存在') + ' ' + dupN : '')
        + ((d.失败数 || 0) > 0 ? ' · ' + tt('失败') + ' ' + d.失败数 : '')
      if (autoPrint.value) await autoPrintAll()
    } else if (failures.value.length) {
      errText.value = `${tt('全部失败')}:${failures.value[0].原因 || ''}`
    }
    await loadWoStatus()
  } catch (e) {
    errText.value = errMsgOf(e) || tt('生成失败')
  } finally {
    genLoading.value = false
    // PDA 连扫(2026-11-16):生单完把光标放回工单扫码框
    focusScanNow(() => woInput.value, { delay: 200 })
  }
}

/**
 * 生单后自动打印**整张生产领料单**(纸面左上角带二维码 + 物料明细;2026-12-11 用户口径
 * 「这个打印的不是工单二维码」,故不再称"工单二维码")。
 *
 * 2026-12-11:默认**不勾选** —— 只有现场主动勾上才会走这里。
 *
 * 优先发给「自动打印」站点电脑;没有在线站点就退回本机打印层。
 * **逐张打印、失败不阻断** —— 单已经建好了,现场可以在单据里重打。
 *
 * <p>🔴 2026-11-06 用户口径:「现在扫码后已存在的领料单,是不在打印的。但是现在是需要给他打印,
 * 只是不生成领料单」⇒ **已存在的单也打**(后端会把那张已存在单据的打印载荷一起回给你),
 * 跳过条件只剩"没有打印载荷"(例如关掉了自动打印)。
 */
async function autoPrintAll(batch = results.value) {
  for (const r of batch) {
    // 🔴 2026-11-18 用户报障「只打印组装领料,混料领料没打印」:
    //   一个工单行会出**两张**单(组装 + 混料),纸面载荷在 单据[i].打印 里;
    //   这里以前只读顶层 r.打印(= 组装那张),混料那张永远打不出来。
    //   printJobsOf 逐张取 + 按领料单号去重(重复扫码会把同一张单再列一遍)。
    for (const payload of printJobsOf(r)) {
      try {
        const queued = await queueToPrintStation({ ...payload, 类型: PRINT_TYPE_PICK_SLIP, 来源: 'mobilePick.create' })
        // 2026-11-16 打印缓存:服务端收了就算成功(代理掉线 ⇒ 进缓存、回来补打),
        //   不能再按 online 判 —— 否则掉线时手机又打一遍,同一张单出两张纸。
        if (!(queued && queued.queued)) await printWoQr(payload)
      } catch {
        // 打印失败只在控制台账:生单本身已成功
        console.warn('领料单自动打印失败(单据已生成,可在单据里重打)')
      }
    }
  }
}

let statusQuery = 0
async function loadWoStatus() {
  const id = ++statusQuery
  const activeSheet = sheet.value
  const search = String(keyword.value || '').trim()
  listLoading.value = true
  try {
    const res = await request.get('/px/mobilePick/create/woStatus', {
      params: { keyword: search || undefined },
    })
    if (id !== statusQuery) return
    const d = unwrapStrict(res) || {}
    woList.value = Array.isArray(d.list) ? d.list : []
    if (search && woList.value.some(w => w.已开单)) openCreated.value = true
    // 同一工单其他行变更时也会更新整单版本。只替换状态，不清空本行手填数量。
    if (activeSheet && activeSheet === sheet.value) {
      const latest = woList.value.find(w => inRequestScope(w, currentSheet.value))
      if (latest?.请领状态) sheetStatus.value = latest
    }
  } catch (e) {
    if (id !== statusQuery) return
    woList.value = []
    errText.value = errMsgOf(e) || tt('查询失败')
  } finally {
    if (id === statusQuery) listLoading.value = false
  }
}
</script>

<style scoped>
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
  min-height: 48px; padding: 0 12px;
  background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
/* 刷新按钮:右上角固定 */
.mp-refresh { flex: none; margin-left: auto; }
.mp-title { font-size: 16px; font-weight: 600; }
.mp-head { display: flex; flex-direction: column; min-width: 0; }
.mp-base {
  max-width: 42vw; font-size: 11px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.mp-card {
  margin: 10px 12px 0; padding: 12px;
  background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter);
}
.mp-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.mp-sec-ok { font-size: 11px; font-weight: 400; color: var(--el-color-success); }
.mp-sec-warn { font-size: 11px; font-weight: 400; color: var(--el-color-danger); }

.mp-row { display: flex; align-items: center; gap: 8px; }
.mp-row :deep(.el-input) { flex: 1; min-width: 0; }
.mp-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.mp-row :deep(.el-input__wrapper) { min-height: 44px; }
.mp-row :deep(.el-input__inner) { font-size: 16px; }

.mp-gen { margin-top: 10px; flex-wrap: wrap; }
.mp-gen :deep(.el-button) { flex: 0 0 auto; }
.mp-gen :deep(.el-checkbox) { min-height: 40px; height: auto; white-space: normal; }

.mp-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

/* 待生成队列 */
.mp-queue { margin-top: 10px; border-top: 1px dashed var(--el-border-color-lighter); }
.mp-queue-head {
  display: flex; align-items: center; gap: 8px; padding: 8px 0 4px;
  font-size: 12px; color: var(--el-text-color-secondary);
}
.mp-queue-clear { margin-left: auto; color: var(--el-color-danger); cursor: pointer; }
.mp-queue-row { display: flex; align-items: center; gap: 8px; min-height: 40px; border-bottom: 1px dashed var(--el-border-color-lighter); }
.mp-queue-row:last-child { border-bottom: 0; }
.mp-queue-no { flex: 1; min-width: 0; font-size: 13px; }
.mp-queue-line { flex: none; font-size: 12px; color: var(--el-text-color-secondary); }
.mp-queue-del { flex: none; padding: 0 4px; font-size: 13px; color: var(--el-color-danger); cursor: pointer; }

/* 生成结果 */
.mp-res {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px;
  padding: 8px 0; border-top: 1px solid var(--el-border-color-lighter);
}
.mp-res:first-of-type { border-top: 0; }
.mp-res-l1 { display: flex; align-items: center; gap: 8px; min-width: 0; }
.mp-res-wo { font-size: 14px; font-weight: 600; }
.mp-res-wo i { font-style: normal; color: var(--el-text-color-secondary); font-weight: 400; }
.mp-res-tag { padding: 0 6px; border-radius: 4px; font-size: 11px; background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.mp-res-batch { padding: 0 6px; border-radius: 4px; font-size: 11px; background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.mp-res-tag.is-bad { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
.mp-res-l2 { font-size: 12px; color: var(--el-text-color-secondary); word-break: break-all; grid-column: 1; }
.mp-res.is-bad .mp-res-l2 { color: var(--el-color-danger); }
.mp-res :deep(.el-button) { grid-column: 2; grid-row: 1 / span 2; align-self: center; }

/* 分组 + 单据行 */
.mp-grp-head { display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; user-select: none; border-top: 1px dashed var(--el-border-color-lighter); }
.mp-grp-title { font-size: 14px; font-weight: 600; }
.mp-grp-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px;
}
.mp-grp-arrow {
  margin-left: auto; font-size: 18px; line-height: 1; color: var(--el-text-color-secondary);
  transform: rotate(90deg); transition: transform .15s ease;
}
.mp-grp-arrow.open { transform: rotate(-90deg); }

/* 工单开单状态行(2026-10-30 第三轮:本面板只看工单) */
.mp-wo-row { padding: 8px 0; border-top: 1px solid var(--el-border-color-lighter); }
.mp-wo-row:first-of-type { border-top: 0; }
.mp-wo-row.is-done { opacity: .86; }
.mp-wo-row.is-click { cursor: pointer; }
.mp-wo-row.is-click:active { background: var(--el-fill-color-lighter); border-radius: 6px; }
.mp-wo-l1 { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; overflow-wrap: anywhere; }
.mp-wo-no { font-size: 14px; font-weight: 600; }
.mp-wo-no i { font-style: normal; font-weight: 400; color: var(--el-text-color-secondary); }
.mp-wo-tag { margin-left: auto; padding: 0 6px; border-radius: 4px; font-size: 11px; white-space: nowrap; }
.mp-wo-tag.is-todo { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.mp-wo-tag.is-open { background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2); }
.mp-wo-tag.is-done { background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.mp-wo-tag.is-bad  { background: var(--el-color-danger-light-9);  color: var(--el-color-danger); }
.mp-wo-l2 { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; font-size: 12px; }
.mp-wo-p { flex: 1; min-width: 0; color: var(--el-text-color-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mp-wo-qty { flex: none; color: var(--el-text-color-placeholder); font-variant-numeric: tabular-nums; }
/* 产品编码/规格型号/单位那一行(2026-11-04):手机窄屏用 flex-wrap 自动换行,不挤成横向滚动 */
.mp-wo-l2b { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 2px; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-wo-l2b > span { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; max-width: 100%; }
.mp-wo-l2b > span > i { font-style: normal; flex: none; color: var(--el-text-color-placeholder); }
.mp-wo-l3 { display: flex; align-items: baseline; gap: 8px; margin-top: 3px; font-size: 12px; }
/* 领料类型标签(2026-12-02):现场能只建混料 ⇒ 列表要显示这张是哪种,+N 表示还开了另外几张 */
.mp-wo-kind {
  flex: none; padding: 0 5px; border-radius: 4px; font-size: 11px; white-space: nowrap;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
.mp-wo-kind.is-mix { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
.mp-wo-l3 .mono { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mp-wo-prog { flex: none; color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
.mp-wo-more { flex: none; margin-left: auto; color: var(--el-color-primary); font-size: 12px; }
/* 工单视角平铺全部单(2026-12-11 方案 §4.2):一张单一个小片,点哪张开哪张 */
.mp-wo-docs { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 4px; }
.mp-wo-doc {
  display: inline-flex; align-items: baseline; gap: 3px; padding: 1px 6px; border-radius: 10px;
  font-size: 11px; background: var(--el-color-primary-light-9); color: var(--el-color-primary);
  cursor: pointer; max-width: 100%;
}
.mp-wo-doc.is-mix { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.mp-wo-doc em { font-style: normal; color: var(--el-text-color-secondary); }
.mp-wo-doc b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.mp-wo-doc i { font-style: normal; color: var(--el-text-color-placeholder); }

/* 明细抽屉(就地查看,不跳页) */
.mp-dv-head { margin-bottom: 12px; }
/* 抬头字段对(2026-11-04):原来 .mp-kv 没有布局样式,一排 `<div><span>标签</span><b>值</b></div>`
   在块级里首尾相连,读出「工单号GD-2026-10-0241 #4」这种标签黏着值的句子。
   改成两列网格:标签 76px 灰、值自适应换行 —— 与「生产领料」详情页同一口径。 */
.mp-kv { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 2px 0; font-size: 13px; }
.mp-kv > span { color: var(--el-text-color-secondary); }
.mp-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.mp-kv > b.ok { color: var(--el-color-success); }
.mp-kv > b i { font-style: normal; font-weight: 400; color: var(--el-text-color-secondary); }
.mp-dv-title { margin: 10px 0 6px; font-size: 13px; font-weight: 600; }
.mp-dv-line {
  display: flex; align-items: center; gap: 10px; padding: 8px 0;
  border-top: 1px dashed var(--el-border-color-lighter);
}
.mp-dv-main { flex: 1; min-width: 0; }
.mp-dv-name { font-size: 14px; }
/* 明细字段对(2026-11-04):物料编码 / 规格型号 / 计量单位 各占一行,不再挤成一行小字 */
.mp-dv-fields { margin: 4px 0 0; padding: 0; }
.mp-dv-fields > div { display: grid; grid-template-columns: 68px 1fr; gap: 6px; line-height: 1.5; }
.mp-dv-fields dt { margin: 0; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-dv-fields dd { margin: 0; font-size: 12px; color: var(--el-text-color-regular); word-break: break-all; }
/* 手机:抽屉占满屏宽(原 620px 在 375px 屏上必然溢出,这就是"手机端显示异常") */
@media (max-width: 640px) {
  :deep(.mp-dv-drawer) { width: 100% !important; max-width: 100% !important; }
  .mp-dv-line { align-items: flex-start; }
  .mp-dv-qty { font-size: 13px; }
}
/* 需求 / 已领 两行(2026-11-04):标签 + 右对齐等宽数字 + 小字单位,两行纵向对齐 */
.mp-dv-qty { flex: none; display: grid; gap: 1px; min-width: 104px; font-size: 14px; }
.mp-q-row { display: flex; align-items: baseline; justify-content: flex-end; gap: 4px; line-height: 1.35; }
.mp-q-row > b { font-weight: 600; font-variant-numeric: tabular-nums; }
.mp-q-row.ok > b { color: var(--el-color-success); }
.mp-q-lab { font-size: 11px; color: var(--el-text-color-secondary); }
.mp-dv-qty i { font-style: normal; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-dv-note { margin-top: 16px; font-size: 12px; color: var(--el-text-color-secondary); }

.mp-empty { padding: 18px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }

.mp-sheet-card { border-color: var(--el-color-primary-light-5); scroll-margin-top: 56px; overflow-wrap: anywhere; }
.mp-sec-close { margin-left: auto; }
.mp-sh-current { margin-top: 4px; font-size: 16px; color: var(--el-color-primary); }
.mp-sh-switch { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; color: var(--el-text-color-regular); font-size: 12px; }
.mp-sh-switch > span { flex: none; max-width: 33%; }
.mp-sh-pending { display: flex; gap: 6px; overflow-x: auto; }
.mp-sh-queued {
  flex: none; padding: 8px; min-height: 36px; background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7); border-radius: 6px;
  color: var(--el-color-primary); font-size: 13px; cursor: pointer;
}
.mp-sh-head { padding: 10px 12px; border-radius: 6px; background: var(--el-fill-color-light); }
.mp-sh-p { font-size: 15px; font-weight: 600; }
.mp-sh-limit {
  grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 9px 12px;
  border-radius: 6px; line-height: 1.5; background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
.mp-sh-limit.is-blocked { background: var(--el-color-danger-light-9); color: var(--el-color-danger-dark-2); }
.mp-sh-meta { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 6px; font-size: 13px; }
.mp-sh-meta i { font-style: normal; color: var(--el-text-color-secondary); margin-right: 6px; }
.mp-sh-batches { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.mp-sh-batch {
  display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 4px; padding: 6px 8px;
  border: none; border-radius: 4px; cursor: pointer; font-size: 12px;
  background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2);
}
.mp-sh-batch.done { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mp-sh-batch em { font-style: normal; color: var(--el-text-color-regular); }
.mp-sh-row {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr) minmax(120px, 1fr);
  align-items: center; gap: 14px; padding: 14px 0; border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px; font-variant-numeric: tabular-nums;
}
.mp-sh-row.is-over { background: var(--el-color-danger-light-9); }
.mp-sh-row.is-semi { grid-template-columns: 1fr; }
.mp-sh-name { display: flex; flex-direction: column; gap: 2px; color: var(--el-text-color-secondary); }
.mp-sh-name b { font-size: 15px; color: var(--el-text-color-primary); }
.mp-sh-counts { margin: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.mp-sh-counts dt { color: var(--el-text-color-secondary); }
.mp-sh-counts dd { margin: 4px 0 0; font-size: 16px; font-weight: 600; }
.mp-sh-counts .mp-sh-left, .mp-sh-counts .mp-sh-left dt { color: var(--el-color-primary); }
.mp-sh-qty { display: grid; gap: 5px; }
.mp-sh-qty :deep(.el-input-number) { width: 100%; }
.mp-sh-qty :deep(.el-input__inner) { text-align: left; font-size: 16px; }
.mp-sh-count { font-size: 14px; }
.mp-sh-count b { color: var(--el-color-primary); }
.mp-sheet-card .mp-gen :deep(.el-button--primary) { margin-left: auto; }
.mp-warn { margin-top: 8px; padding: 6px 8px; border-radius: 4px; font-size: 13px;
  color: var(--el-color-warning-dark-2); background: var(--el-color-warning-light-9); }
@media (max-width: 860px) {
  .mp-sh-row { grid-template-columns: 1fr; gap: 10px; }
  .mp-sh-name { flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
  .mp-sh-qty { grid-template-columns: minmax(0, 1fr) minmax(100px, 40%); align-items: center; }
}
@media (max-width: 520px) {
  .mp-sh-counts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .mp-top { justify-content: space-between; }
  .mp-sheet-card .mp-gen :deep(.el-button--primary) { width: 100%; }
}

.mp-err, .mp-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.mp-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.mp-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }

.mp-foot {
  display: flex; gap: 10px; margin: 12px 12px 0; padding: 10px 12px;
  margin-top: auto;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px;
}
.mp-foot :deep(.el-button) { flex: 1; height: 46px; margin: 0; }

</style>
