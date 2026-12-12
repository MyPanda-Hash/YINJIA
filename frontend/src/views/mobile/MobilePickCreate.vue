<!--
  MobilePickCreate.vue — 手机扫码 · 生成工单领料/退料单(开单工作台,2026-10-30)

  【为什么是独立一页】(用户 2026-10-30 第二轮口径)
  「还有少了一个『生成工单领料/退料单』这个面版,这个面版的功能和生成领料是有区别的(不是一个面版),
    重新分析需求」+ 三问确认:
    ① 定位 = **电脑上的开单工作台**(可扫多张工单**批量生成**、列表看已生成的单);
    ② 职责 = **只管生单**,生完引导到「生产领料」去领;
    ③ 菜单顺序 = 本页排在「生产领料」**之前**。

  ⇒ 本页不做领料:只做「扫工单 → 生成领料单(可勾选自动打印整张领料单)」,
    领料核销与提交都在 /panelx/list/MOBILE_PICK。

  【打印口径】(2026-12-11 用户口径)
  「修改为默认不勾选,同时修改这个文案内容,这个打印的不是工单二维码」——
  默认**不**自动打印;勾了打的是**整张生产领料单**(纸面左上角带二维码 + 物料明细),
  不是一张工单二维码标签。文案里不再写「工单二维码」。

  【批量口径】(为什么不是"整批成功或整批失败")
  现场是一沓工单码挨个扫。中间难免有一张 BOM 没维护、或行号对不上 ——
  整批事务回滚会把前面已经开好的单一起撤掉,现场只会说"扫了半天全没了"。
  ⇒ 逐张独立生成、失败的**点名列出原因**,成功的照常出现在结果里(后端 create/batch 同口径)。

  【规范】与 MobilePickList.vue 同一套视觉语言:44px 命中区、无装饰动画、文案走 tt()。
-->
<template>
  <div class="mp">
    <div class="mp-top">
      <div class="mp-head">
        <span class="mp-title">{{ tt('生成工单领料/退料单') }}</span>
        <span v-if="baseUrl" class="mp-base" :title="baseUrl">{{ baseUrl }}</span>
      </div>
      <span class="mp-sub">{{ tt('扫工单生单 → 可自动打印领料单') }}</span>
      <!-- 刷新(2026-11-01):keep-alive 下"已开单/未开单"不会自己更新,靠它拉最新 -->
      <el-button class="mp-refresh" size="small" :loading="listLoading" @click="refreshAll">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <!-- ① 扫工单(连续扫:扫一张进队列,点「生成」批量建) -->
    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('扫工单') }}</span>
        <span v-if="queue.length" class="mp-sec-num">{{ queue.length }}</span>
      </div>
      <div class="mp-row">
        <el-input
          ref="woInput"
          v-model="woText"
          :placeholder="tt('扫工单码或输入工单号')"
          size="large"
          clearable
          @keyup.enter="addQueue"
        />
        <el-button size="large" @click="addQueue">{{ tt('添加') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="mp-hint">
        {{ tt('按工单行的产品取《组装物料清单》,生成一张领料单(组装 / 混料由扫码后选定)') }}
      </div>
      <!-- 2026-11-05 用户口径:「只要扫码一个按钮,然后扫码界面变成勾选确认就可以了,因为生成保持批量生成」。
           ⇒ 不再单独放「扫多张」:扫码按钮直接进**多选确认**界面(勾选 → 确定 → 一起进待生成队列)。 -->
      <div v-if="nativeMultiScan" class="mp-hint">
        {{ tt('「扫码」可一次扫多个工单码:按纸面顺序列出、勾选后确定,它们会一起进下面的待生成队列,再点「批量生成」逐张建单') }}
      </div>

      <!-- 待生成队列 -->
      <div v-if="queue.length" class="mp-queue">
        <div class="mp-queue-head">
          <span>{{ tt('待生成') }} {{ queue.length }}</span>
          <span class="mp-queue-clear" @click="queue = []">{{ tt('清空') }}</span>
        </div>
        <div v-for="(q, i) in queue" :key="i" class="mp-queue-row">
          <span class="mp-queue-no mono">{{ q.woNo }}</span>
          <span class="mp-queue-line">{{ q.line > 0 ? '#' + q.line : tt('全部行') }}</span>
          <span class="mp-queue-kind" :class="q.kind === '混料' ? 'is-mix' : 'is-asm'">{{ tt(q.kind || '组装') }}</span>
          <span class="mp-queue-del" @click="queue.splice(i, 1)">{{ tt('删除') }}</span>
        </div>
      </div>

      <div class="mp-row mp-gen">
        <el-checkbox v-model="autoPrint" size="large">{{ tt('生成后自动打印领料单（含二维码）') }}</el-checkbox>
        <el-button
          type="primary"
          size="large"
          :loading="genLoading"
          :disabled="!canGenerate"
          @click="generateBatch"
        >
          {{ queue.length > 1 ? tt('批量生成') + ' (' + queue.length + ')' : tt('生成') }}
        </el-button>
      </div>
    </section>

    <!-- ①-B 用料表(2026-12-11,方案 §2 / §3 / §5)
         用户口径②「生成领料单的时候能够看到这个,然后可以修改当前本批次的内容」
            ⑤「分批……相当于增加了一个领料台账」
         ⇒ 扫工单码选「组装领料」后**就地出这张表**:勾选行 / 改本批请领数量 / 清零(本批不发)
           → 「生成本批领料单」(第 1/2/3 张)。落点就在本页(方案 §5),生产领料页不重复放生成入口。 -->
    <section v-if="sheet || sheetLoading" class="mp-card mp-sheet-card">
      <div class="mp-sec">
        <span>{{ tt('用料表') }}</span>
        <span v-if="sheetLoading" class="mp-sec-note">{{ tt('加载中') }}</span>
        <span v-else class="mp-sec-note">{{ sheetWo.woNo }}<template v-if="sheetWo.line"> #{{ sheetWo.line }}</template></span>
        <span class="mp-sec-close" @click="closeSheet">{{ tt('收起') }}</span>
      </div>

      <template v-if="!sheetLoading && sheet">
        <!-- 工单卡:产品 / 排产 / BOM 来源 / 本批计划数量(方案 §5 线框顶部) -->
        <div class="mp-sh-head">
          <div class="mp-sh-p">{{ wo.产品名称 || wo.物料编码 || '—' }}</div>
          <div class="mp-sh-meta">
            <span><i>{{ tt('物料编码') }}</i>{{ wo.物料编码 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ wo.规格型号 || '—' }}</span>
            <span><i>{{ tt('计量单位') }}</i>{{ wo.计量单位 || '—' }}</span>
          </div>
          <div class="mp-sh-meta">
            <span><i>{{ tt('排产数量') }}</i>{{ fmtQty(sheet.总计划生产数量) }}</span>
            <span><i>{{ tt('已排定') }}</i>{{ fmtQty(sheet.已排定生产数量) }}</span>
            <span><i>BOM</i>{{ bomLabel }}</span>
            <span><i>{{ tt('第{n}批').replace('{n}', String(sheet.下一批次号 || 1)) }}</i></span>
          </div>
          <!-- 总需求 / 已请领 / 剩余:2026-12-11 三期(用户口径「扣减当前原先的总需求数量;
               没达到总需求数量就要能一直扣减」)⇒ 顶部先给三行总账,行上再给每项的剩余。 -->
          <div class="mp-sh-meta mp-sh-sum">
            <span><i>{{ tt('总需求') }}</i>{{ fmtQty(sheet.总需求合计) }}</span>
            <span><i>{{ tt('已请领') }}</i>{{ fmtQty(sheet.已请领合计) }}</span>
            <span><i>{{ tt('剩余') }}</i>{{ fmtQty(sheet.剩余总需求) }}</span>
          </div>
        </div>

        <div class="mp-sh-prodqty">
          <span class="mp-sh-lab">{{ tt('本批计划数量') }}</span>
          <el-input-number
            v-model="prodQty"
            :min="0"
            :step="1"
            size="large"
            controls-position="right"
            @change="onProdQtyChange"
          />
          <span class="mp-sh-unit">{{ wo.计量单位 || '' }}</span>
          <el-button text size="small" @click="resetProdQty">{{ tt('用默认') }}</el-button>
        </div>
        <div v-if="overPlan" class="mp-warn">
          {{ tt('已超总计划') }} {{ fmtQty(sheet.总计划生产数量) }}
          · {{ tt('超产只提示,不拦') }}
        </div>
        <div v-if="sheet.生产数量 === 0" class="mp-warn">
          {{ tt('计划已排满，仍可按剩余物料需求开单') }}
        </div>

        <!-- BOM 中途变更(方案 §3.5):要现场确认,不静默沿用旧快照、也不静默换料 -->
        <div v-if="bomChanged" class="mp-warn mp-warn-bom">{{ bomChanged }}</div>

        <!-- 已生成的批次(方案 §4.1:同类型一行变多行必须标「第 N 批」) -->
        <div v-if="batches.length" class="mp-sh-batches">
          <span v-for="b in batches" :key="b.id" class="mp-sh-batch" :class="{ done: b.状态 === '已完成' }">
            {{ tt('第{n}批').replace('{n}', String(b.批次号 || 1)) }}
            <em>{{ tt(b.状态 === '已完成' ? '已完成' : '未完成') }}</em>
            <template v-if="b.历史批次"><em class="is-hist">{{ tt('历史批次') }}</em></template>
          </span>
        </div>

        <!-- 用料表:勾选 / 改数量 / 清零(本批不发) -->
        <div class="mp-sh-head-row">
          <span class="mp-sh-c">
            <el-checkbox :model-value="allChecked" :indeterminate="someChecked" @change="onCheckAll" />
          </span>
          <span class="mp-sh-name">{{ tt('物料') }}</span>
          <!-- 2026-12-11 三期:列改为「剩余 / 需求数量」——
               「剩余」= 总需求 − 已领 − 未完成批次待领(这一项还能请领多少);
               行内小字给出 总需求 / 已请领 / 已领,避免再挤两列(手机 375 宽放不下 5 个数字列)。 -->
          <span class="mp-sh-need">{{ tt('剩余') }}</span>
          <span class="mp-sh-qty">{{ tt('需求数量') }}</span>
        </div>
        <div
          v-for="(r, i) in rows"
          :key="r.编码 + '-' + i"
          class="mp-sh-row"
          :class="{ 'is-semi': r.半成品, 'is-off': !r.勾 && !r.半成品, 'is-over': overRows.includes(r.编码) }"
        >
          <span class="mp-sh-c">
            <el-checkbox v-if="!r.半成品" :model-value="r.勾" @change="(v) => onRowCheck(i, v)" />
            <span v-else class="mp-sh-dash">—</span>
          </span>
          <span class="mp-sh-name">
            <b>{{ r.名称 || r.编码 }}</b>
            <i class="mono">{{ r.编码 }}</i>
            <i v-if="r.规格">{{ r.规格 }}</i>
            <!-- 每项的总账(三期):总需求 / 已请领 / 已领 —— 小字一行,数字宽屏也不挤 -->
            <i v-if="!r.半成品" class="mp-sh-line">
              {{ tt('总需求') }} {{ fmtQty(r.总需求) }} · {{ tt('已请领') }} {{ fmtQty(r.已请领) }}
              · {{ tt('已领') }} {{ fmtQty(r.已领) }}
            </i>
            <i v-if="r.半成品" class="mp-sh-semi">{{ tt('半成品·不领料') }}</i>
          </span>
          <span class="mp-sh-need num" :class="{ 'is-over': r.剩余 < 0 }">{{ r.半成品 ? '—' : fmtQty(r.剩余) }}</span>
          <span class="mp-sh-qty">
            <el-input-number
              v-if="!r.半成品"
              :model-value="r.请领"
              :min="0"
              :step="1"
              size="small"
              controls-position="right"
              @update:model-value="(v) => onRowQty(i, v)"
            />
            <span v-else class="mp-sh-dash">—</span>
          </span>
        </div>

        <div class="mp-sh-total">
          <span>{{ tt('需求合计') }} <b class="num">{{ fmtQty(totals.qtySum) }}</b> · {{ totals.chosen }} {{ tt('项') }}</span>
          <span v-if="overRows.length" class="is-over">{{ tt('超总需求') }}:{{ overRows.join('、') }}</span>
        </div>
        <div class="mp-hint">{{ tt('填的是本批「需求数量」（= 领料单上的请领数量）；实发要等单据页扫物料码、勾批次后再填') }}</div>
        <div class="mp-hint">{{ tt('每开一批就扣减总需求：剩余没到 0 就能一直开下一批；超过剩余只提示，不拦') }}</div>

        <div class="mp-row mp-gen">
          <el-checkbox v-model="autoPrint" size="large">{{ tt('生成后自动打印领料单（含二维码）') }}</el-checkbox>
          <el-button
            type="primary"
            size="large"
            :loading="sheetGenLoading"
            :disabled="!sheetCanGenerate"
            @click="generateFromSheet"
          >
            {{ tt('生成本批领料单') }}
          </el-button>
        </div>
      </template>
    </section>

    <!-- ② 本次生成结果 -->
    <section v-if="results.length || failures.length" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('生成结果') }}</span>
        <span class="mp-sec-ok" v-if="results.length">{{ tt('成功') }} {{ results.length }}</span>
        <span class="mp-sec-warn" v-if="failures.length">{{ tt('失败') }} {{ failures.length }}</span>
      </div>

      <div v-for="r in results" :key="'ok' + r.工单号 + r.工单行号" class="mp-res is-ok">
        <div class="mp-res-l1">
          <span class="mp-res-wo">{{ r.工单号 }}<i v-if="r.工单行号"> #{{ r.工单行号 }}</i></span>
          <!-- 2026-12-11 分批:同一工单行会有第 1/2/3 批,生成结果里必须标出是第几批 -->
          <span v-if="r.批次号" class="mp-res-batch">{{ tt('第{n}批').replace('{n}', String(r.批次号 || 1)) }}</span>
          <!-- 2026-11-06:已存在的单不再"跳过不打印",而是**按原单重打一次** -->
          <span class="mp-res-tag">{{ r.重复 ? tt('已存在·已打印') : tt('已生成') }}</span>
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

    <!-- ③ 工单开单状态(2026-10-30 第三轮:本面板**只看工单**,不看单据)
         用户口径:「生成工单领料/退料单和生产领料功能都重叠了,给我区分开来」+
         确认「彻底切干净:生单只看工单、领料只看单据」。
         ⇒ 这里列的是**工单**(按工单号/产品查),每行显示"这张工单开了没有",
           而不是领料单列表 —— 单据列表在「生产领料」面板里,本页不重复。 -->
    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('工单开单状态') }}</span>
        <span class="mp-sec-note">{{ tt('只显示工单,单据请到「生产领料」查') }}</span>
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
            <span class="mp-wo-prog">{{ tt('已领') }} {{ w.已领项数 || 0 }}/{{ w.物料项数 || 0 }}</span>
            <span class="mp-wo-more">{{ tt('看明细') }} ›</span>
          </div>
        </div>
      </template>
    </section>

    <!-- 底栏:本面板的终点就是"生单完成";去领料是另一个面板的事 -->
    <div class="mp-foot">
      <el-button size="large" :disabled="!results.length && !failures.length" @click="clearAll">
        {{ tt('清空结果') }}
      </el-button>
      <el-button size="large" @click="loadWoStatus">{{ tt('刷新开单状态') }}</el-button>
    </div>

    <!-- 看明细抽屉(2026-10-30 用户口径:「点击生成的明细就直接到生产领料那边去了,想回来查看非常不方便」)
         ⇒ 不再跳转到「生产领料」的单据页,改为**就地弹抽屉**:看完关掉,还停在开单工作台原位,
           不必再点菜单回来。抽屉里只读(与详情页 readOnly 同一口径:不让在这一页领料/退料)。 -->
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
          <div class="mp-kv"><span>{{ tt('状态') }}</span><b :class="{ ok: String(detail.状态) === '已完成' }">{{ detail.状态 }}</b></div>
          <div class="mp-kv"><span>{{ tt('领料进度') }}</span><b>{{ detail.已领项数 || 0 }} / {{ detail.物料项数 || 0 }}</b></div>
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
          </div>
          <div class="mp-dv-qty">
            <!-- 🔴 2026-11-04 用户口径:「需求数量在明细里面没有写清楚,在外面就有」。
                 原来这里是 "0/100 支"(裸数字 + 斜杠),抽屉里又没有"已领/需求"列头 ⇒ 两个数字
                 谁是谁全靠猜。改成两行各带标签:需求 x 支 / 已领 y 支。 -->
            <div class="mp-q-row">
              <span class="mp-q-lab">{{ tt('需求') }}</span>
              <b class="num">{{ r.BOM用量 > 0 ? fmtQty(r.BOM用量) : '—' }}</b>
              <i>{{ r.单位 }}</i>
            </div>
            <div class="mp-q-row" :class="{ ok: r.BOM用量 > 0 && Number(r.已提交数量) >= Number(r.BOM用量) }">
              <span class="mp-q-lab">{{ tt('已领') }}</span>
              <b class="num">{{ fmtQty(r.已提交数量) }}</b>
              <i>{{ r.单位 }}</i>
            </div>
          </div>
        </div>
        <div class="mp-dv-note">{{ tt('只读查看:领料与退料请到「生产领料」里操作') }}</div>
      </template>
    </el-drawer>

    <!-- 扫完工单码先选**生成哪一种**(2026-12-02 用户口径
         「不要同时生成,现在需要和生产领料扫工单码一样做选择」) -->
    <PickCreateKindDialog v-model="kindVisible" :targets="kindTargets" @pick="onKindPicked" />
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@core/request'
import { tt } from '@/i18n'
import { parseWorkOrderCode } from '@/business/scanCode'
import { focusScanNow } from '@/business/scanFocus'
import { printWoQr } from '@/business/print-formats'
import { queueToPrintStation, PRINT_TYPE_PICK_SLIP } from '@/business/printStation'
import { printJobsOf } from '@/business/mobilePick'
import {
  toSheetRows, recalcNeed, sheetTotals, canGenerate as canGenSheet,
  buildGeneratePayload, checkAllRows, bomChangedText,
} from '@/business/pickSheet'
import PickCreateKindDialog from './PickCreateKindDialog.vue'

const router = useRouter()

const woInput = ref(null)
const woText = ref('')
/**
 * 待生成队列(2026-12-02 起每行带 `kind` = 现场选定的领料类型)。
 *
 * 用户口径:「扫码生成生产领料单(组装和混料),不要同时生成,现在需要和生产领料扫工单码一样做选择。」
 * ⇒ 扫完先弹 {@link PickCreateKindDialog} 让人选「组装领料 / 混料领料」,
 *   队列里记下选择,「批量生成」按行把 kind 一起发给后端(后端只建那一种)。
 */
const queue = ref([])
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

/**
 * 工单开单状态列表(2026-10-30 第三轮:本面板**只看工单**)。
 * 每行 = 一条工单行 + 它开了没有;不列领料单,单据在「生产领料」面板看。
 */
const woList = ref([])

/** 明细抽屉(就地查看,不跳页 —— 见 openDoc 注释) */
const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref({})

/* ── 用料表(2026-12-11,方案 §2/§3/§5)───────────────────────────────────────
   扫工单码选「组装领料」→ 请求只读 `/pickSheet`(**不建单、不占号**)→ 出这张表;
   现场勾选/改数量/清零 → `/generateBatch` 建**这一批**的台账。
   纯逻辑全在 business/pickSheet.js(可 node --test),这里只管交互与请求。 */
const sheet = ref(null)          // 后端原始返回
const sheetRows = ref([])        // 页面行模型(含勾/请领)
const sheetWo = ref({ woNo: '', line: 0 })
const sheetLoading = ref(false)
const sheetGenLoading = ref(false)
const prodQty = ref(0)

/** 抽屉抬头用的工单行信息(2026-11-04)。
 *
 * <p>`/px/mobilePick/doc` 除了台账字段,还下发一个 `工单` 子对象(plang 那一行的
 * 产品名称 / 规格型号 / 计量单位 / 生产线 / 排产数量)。主物料的规格型号与计量单位
 * 就在这个子对象里 —— 抬头要显示它们,数据源不能换成明细行(明细是子件)。
 */
const detailWo = computed(() => detail.value.工单 || {})

/** 用料表的工单行(后端 `/pickSheet` 的 `工单`) */
const wo = computed(() => sheet.value?.工单 || {})
const bomLabel = computed(() => {
  const b = sheet.value?.BOM || {}
  const no = String(b.单据编号 || '')
  if (!no) return b.来源 || '—'
  return no + (b.版本号 ? ' v' + b.版本号 : '')
})
const batches = computed(() => (Array.isArray(sheet.value?.批次) ? sheet.value.批次 : []))
const rows = computed(() => sheetRows.value)
const totals = computed(() => sheetTotals(sheetRows.value))
const overRows = computed(() => totals.value.overRows)
const allChecked = computed(() => {
  const list = sheetRows.value.filter((r) => !r.半成品)
  return list.length > 0 && list.every((r) => r.勾)
})
const someChecked = computed(() => {
  const list = sheetRows.value.filter((r) => !r.半成品)
  return !allChecked.value && list.some((r) => r.勾)
})
/** 超总计划:Σ Qb > pl_sl 只提示不拦(方案 §3.5「超产允许」) */
const overPlan = computed(() => {
  const s = sheet.value
  if (!s) return false
  return Number(s.已排定生产数量 || 0) + Number(prodQty.value || 0) > Number(s.总计划生产数量 || 0) + 0.0001
})
const bomChanged = computed(() => bomChangedText(sheet.value))
const sheetCanGenerate = computed(() => canGenSheet(sheetRows.value, prodQty.value, sheet.value?.默认生产数量 === 0).ok)

/**
 * 打开用料表(只读端点)。
 *
 * <p>⚠ 为什么不再用 `/generate` 来看用料:那个端点会**顺手建台账、占 LL 单号** ——
 * 现场"只想看看这张工单要用什么料"就会凭空多出一张空单,还得手工作废(方案 §2.1)。
 */
async function loadSheet(target) {
  if (!target || !target.woNo) return
  sheetLoading.value = true
  sheet.value = null
  sheetRows.value = []
  clearMsg()
  try {
    const res = await request.get('/px/mobilePick/pickSheet', {
      params: { woNo: target.woNo, line: Number(target.line) || 0 },
    })
    const d = res.data?.data || res.data || {}
    sheet.value = d
    sheetWo.value = { woNo: String(d.工单?.工单号 || target.woNo), line: Number(d.工单?.工单行号) || 0 }
    prodQty.value = Number(d.生产数量) || 0
    sheetRows.value = toSheetRows(d)
    if (!sheetRows.value.length) errText.value = tt('这个产品在组装物料清单里没有可用明细')
  } catch (e) {
    errText.value = errMsgOf(e) || tt('加载用料表失败')
    sheet.value = null
  } finally {
    sheetLoading.value = false
  }
}

function closeSheet() {
  sheet.value = null
  sheetRows.value = []
  prodQty.value = 0
}

/** 改本批生产数量 → **本地**按 单件用量 × Qb 重算需求(方案 §2.1:不重复请求) */
function onProdQtyChange(v) {
  prodQty.value = Number(v) || 0
  sheetRows.value = recalcNeed(sheetRows.value, prodQty.value)
}

function resetProdQty() {
  prodQty.value = Number(sheet.value?.默认生产数量) || 0
  sheetRows.value = recalcNeed(sheetRows.value, prodQty.value)
}

function onRowCheck(i, on) {
  const next = sheetRows.value.slice()
  if (!next[i]) return
  next[i] = { ...next[i], 勾: !!on, 请领: !!on ? (next[i].可领 > 0 ? next[i].可领 : 0) : 0 }
  sheetRows.value = next
}

function onRowQty(i, v) {
  const next = sheetRows.value.slice()
  if (!next[i]) return
  const q = Math.max(0, Number(v) || 0)
  next[i] = { ...next[i], 请领: q, 勾: q > 0 ? true : next[i].勾 }
  sheetRows.value = next
}

function onCheckAll(on) {
  sheetRows.value = checkAllRows(sheetRows.value, !!on)
}

/**
 * 生成本批领料单(`/generateBatch`,方案 §3.2)。
 *
 * <p>只带勾了且数量 > 0 的行 —— 服务端「没传的行不写」= 本批不发(不是删需求)。
 * 生成成功后回到「去扫批次 / 打开单据」的既有动线(生单 → 确认仓库/批次 → 提交两段不省)。
 */
async function generateFromSheet() {
  if (!sheetCanGenerate.value || sheetGenLoading.value) return
  const check = canGenSheet(sheetRows.value, prodQty.value, sheet.value?.默认生产数量 === 0)
  if (!check.ok) {
    errText.value = check.reason === 'no-prod'
      ? tt('本批生产数量必须大于 0')
      : tt('请至少勾选一行物料并填写本批请领数量')
    return
  }
  const payload = buildGeneratePayload(sheetRows.value, {
    woNo: sheetWo.value.woNo, line: sheetWo.value.line, prodQty: prodQty.value,
  })
  sheetGenLoading.value = true
  clearMsg()
  results.value = []
  failures.value = []
  try {
    const res = await request.post('/px/mobilePick/generateBatch', {
      ...payload,
      打印: autoPrint.value,
    })
    const d = res.data?.data || res.data || {}
    results.value = [{
      工单号: payload.woNo,
      工单行号: payload.line,
      领料单号: d.领料单号,
      领料类型: '组装',
      批次号: d.批次号,
      重复: !!d.重复,
      打印: d.打印,
    }]
    okText.value = `${tt('已生成')} ${d.领料单号 || ''} · ${tt('第{n}批').replace('{n}', String(d.批次号 || 1))}`
    if (autoPrint.value) await autoPrintAll()
    closeSheet()
    await loadWoStatus()
  } catch (e) {
    errText.value = errMsgOf(e) || tt('生成失败')
  } finally {
    sheetGenLoading.value = false
    focusScanNow(() => woInput.value, { delay: 200 })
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

const canGenerate = computed(() => queue.value.length > 0 && !genLoading.value)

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

/**
 * 点开工单行 → **就地弹抽屉看明细**(2026-10-30 第二轮修正)。
 *
 * <p>用户报障:「点击生成的明细就直接到生产领料那边去了,想回来查看非常不方便」——
 * 原来这里是 `router.push('/panelx/list/MOBILE_PICK/doc?...')`,一跳走就离开了开单工作台,
 * 看完还得重新点菜单回来、重新查一次。
 *
 * <p>⇒ 改成抽屉:关掉即回到原位,列表状态与滚动位置都不丢。
 * 抽屉里**只读**(不提供扫码/数量/提交/退料):这一页的职责到"生单"为止,
 * 领料与退料去「生产领料」—— 与 readOnly 详情页同一口径。
 */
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
function fmtQty(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '0'
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10000) / 10000)
}

/** 工单行的开单标签 */
function tagText(w) {
  if (w.异常) return w.异常
  if (!w.已开单) return tt('未开单')
  return String(w.状态 || '') === '已完成' ? tt('已完成') : tt('已开单')
}
function tagClass(w) {
  if (w.异常) return 'is-bad'
  if (!w.已开单) return 'is-todo'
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

/**
 * 多选扫码回调(2026-11-05):原生一次带回多个码 → 逐个解析成「工单号 + 行号」进待生成队列。
 *
 * <p>用户口径:「生成工单领料和退料单这个界面的扫码能不能支持多选,可以多个订单
 * 生成一对一的领料单」—— 这里只负责**排队**;真正建单仍是后面的「批量生成」
 * (后端 `/create/batch` 逐张独立生成,失败的点名,不会整批回滚)。
 *
 * <p>重复的(同工单号+行号已在队列里)静默跳过,并报一声"跳过了几张"。
 */
function onScanMultiResult(codes) {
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
    // 同一工单行+同类型已在队列里就跳过(重复扫不该开两次;服务端唯一约束也兜底)
    const dup = queue.value.some((q) => q.woNo === p.wo && q.line === line)
    if (dup) { skipped++; continue }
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
  nextTick(() => woInput.value?.focus?.())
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
  await loadWoStatus()
  okText.value = tt('已刷新')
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

/** 扫到的工单码 → 解析工单号 + 行号 → 问类型 → 进队列 */
function applyScan(code) {
  const p = parseWorkOrderCode(String(code || '').trim())
  if (!p.ok) { errText.value = tt('这个码里没有工单号'); return }
  woText.value = p.wo
  askKind([{ woNo: p.wo, line: Number(p.line) || 0 }])
  woText.value = ''
}

/**
 * 加入待生成队列(2026-12-02:先问「组装领料 / 混料领料」)。
 *
 * 同一工单行**同一种**重复扫只留一条(现场扫重了不该开两次);
 * 真要两张都建,扫两次、分别选组装和混料即可 —— 那才是"现场明说要两张"。
 * 真正的防重复还有服务端唯一约束兜底(台账 UX_wo_pick_doc_wo + 领料类型)。
 */
function addQueue(line) {
  const woNo = String(woText.value || '').trim()
  clearMsg()
  if (!woNo) { errText.value = tt('请先扫描或输入工单号'); return }
  askKind([{ woNo, line: Number(line) || 0 }])
  woText.value = ''
  nextTick(() => woInput.value?.focus?.())
}

/** 弹「生成哪种领料单」:targets = 这次要建的工单行 */
function askKind(targets) {
  const list = (Array.isArray(targets) ? targets : []).filter((t) => t && t.woNo)
  if (!list.length) return
  kindTargets.value = list
  kindVisible.value = true
}

/**
 * 选定类型 → 按这个类型进队列(队列行上带 kind,生成时一起发)。
 *
 * <p>2026-12-11(方案 §5「落点:开单工作台承载这张用料表」):**扫到 1 张工单 + 选「组装领料」**
 * 直接出**用料表**(可勾选/改本批数量/分批生成),不再先入队 —— 用户口径②要的就是
 * 「生成领料单的时候能够看到这个,然后可以修改当前本批次的内容」。
 * <ul>
 *   <li>选了「混料」⇒ 仍走老路:入队 → `/create/batch` 生成那张**完整**混料单
 *       (混料是一张单多轮领,不分批,方案 §3.3);</li>
 *   <li>多张工单一起扫(批量开单)⇒ 仍走队列:逐张按**默认本批生产数量**建第 N 批,
 *       批号与需求由服务端按同一算式定,和用料表生单口径一致。</li>
 * </ul>
 */
function onKindPicked(kind) {
  const k = kind === '混料' ? '混料' : '组装'
  const targets = (kindTargets.value || []).filter((t) => t && t.woNo)
  kindTargets.value = []
  // 单张 + 组装 ⇒ 用料表(可编辑本批内容)
  if (k === '组装' && targets.length === 1) {
    loadSheet(targets[0])
    nextTick(() => woInput.value?.focus?.())
    return
  }
  let added = 0
  let dup = 0
  for (const t of targets) {
    const hit = queue.value.some((q) => q.woNo === t.woNo && q.line === t.line && (q.kind || '组装') === k)
    if (hit) { dup++; continue }
    queue.value.push({ woNo: t.woNo, line: t.line, kind: k })
    added++
  }
  if (added) {
    okText.value = `${tt('已加入')} ${added} ${tt('张工单')} · ${tt(k)}`
  } else if (dup) {
    okText.value = tt('这张工单已在待生成列表里')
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
      // 2026-12-02:kind = 现场选定的领料类型(组装/混料)—— 后端只建这一种,不再一次两张
      items: queue.value.map((q) => ({ woNo: q.woNo, line: q.line, kind: q.kind || '组装' })),
      // 打印载荷由后端给;这里传**当前勾选值**(2026-12-11 起默认不勾 = 不打印)
      打印: autoPrint.value,
    })
    const d = res.data?.data || res.data || {}
    results.value = Array.isArray(d.成功) ? d.成功 : []
    failures.value = Array.isArray(d.失败) ? d.失败 : []
    queue.value = []

    if (results.value.length) {
      // 已开过单的那几张:不生单、但按原单重打(2026-11-06 用户口径)
      const dupN = results.value.filter((r) => r.重复).length
      okText.value = `${tt('成功')} ${d.成功数 || results.value.length}`
        + (dupN > 0 ? ' · ' + tt('已开过单的按原单重打') + ' ' + dupN : '')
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
async function autoPrintAll() {
  for (const r of results.value) {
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

/**
 * 工单开单状态(本面板唯一的列表)。
 *
 * 与「生产领料」的区别:**这里一行是工单**,回答"这张工单开了没有";
 * 那边一行是**单据**,回答"这张单领到哪了"。两个面板各看各的,不重复。
 */
async function loadWoStatus() {
  listLoading.value = true
  try {
    const res = await request.get('/px/mobilePick/create/woStatus', {
      params: { keyword: String(keyword.value || '').trim() || undefined },
    })
    const d = res.data?.data || res.data || {}
    woList.value = Array.isArray(d.list) ? d.list : []
  } catch (e) {
    errText.value = errMsgOf(e) || tt('查询失败')
  } finally {
    listLoading.value = false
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
  height: 48px; padding: 0 12px;
  background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
/* 刷新按钮:右上角固定 */
.mp-refresh { flex: none; }
.mp-title { font-size: 16px; font-weight: 600; }
.mp-head { display: flex; flex-direction: column; min-width: 0; }
.mp-base {
  max-width: 42vw; font-size: 11px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mp-sub { flex: 1; min-width: 0; margin-left: 4px; font-size: 12px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.mp-card {
  margin: 10px 12px 0; padding: 12px;
  background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter);
}
.mp-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.mp-sec-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 400;
}
.mp-sec-ok { font-size: 11px; font-weight: 400; color: var(--el-color-success); }
.mp-sec-warn { font-size: 11px; font-weight: 400; color: var(--el-color-danger); }

.mp-row { display: flex; align-items: center; gap: 8px; }
.mp-row :deep(.el-input) { flex: 1; min-width: 0; }
.mp-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.mp-row :deep(.el-input__wrapper) { min-height: 44px; }
.mp-row :deep(.el-input__inner) { font-size: 16px; }

.mp-gen { margin-top: 10px; flex-wrap: wrap; }
.mp-gen :deep(.el-button) { flex: 0 0 auto; min-width: 120px; }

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
/* 领料类型标签(2026-12-02):队列里一眼看出这张工单要建组装还是混料 */
.mp-queue-kind {
  flex: none; padding: 0 6px; border-radius: 4px; font-size: 11px; white-space: nowrap;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
.mp-queue-kind.is-mix { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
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

.mp-doc { padding: 8px 0; border-top: 1px solid var(--el-border-color-lighter); cursor: pointer; }
.mp-doc:active { background: var(--el-fill-color-lighter); }
.mp-doc.is-done { opacity: .82; }
.mp-doc-l1 { display: flex; align-items: baseline; gap: 8px; }
.mp-doc-no { font-size: 14px; font-weight: 600; }
.mp-doc-prog { margin-left: auto; font-size: 12px; color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
.mp-doc-l2 { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; font-size: 12px; }
.mp-doc-l2 i { font-style: normal; color: var(--el-text-color-secondary); }
.mp-doc-p { flex: 1; min-width: 0; color: var(--el-text-color-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 工单开单状态行(2026-10-30 第三轮:本面板只看工单) */
.mp-wo-row { padding: 8px 0; border-top: 1px solid var(--el-border-color-lighter); }
.mp-wo-row:first-of-type { border-top: 0; }
.mp-wo-row.is-done { opacity: .86; }
.mp-wo-row.is-click { cursor: pointer; }
.mp-wo-row.is-click:active { background: var(--el-fill-color-lighter); border-radius: 6px; }
.mp-wo-l1 { display: flex; align-items: center; gap: 8px; }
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

/* ── 用料表(2026-12-11,方案 §5 线框)─────────────────────────────────────
   手机 375 宽为基准:不横向滚动 —— 一行用 grid:「勾选框 24 + 物料 1fr + 三个数字列」,
   物料列内部再纵向排 名称/编码/规格(与「生产领料」明细同一写法),数字列右对齐等宽。 */
.mp-sheet-card { border-color: var(--el-color-primary-light-5); }
.mp-sec-close { margin-left: auto; font-size: 12px; font-weight: 400; color: var(--el-color-primary); cursor: pointer; }
.mp-sh-head { padding: 2px 0 8px; border-bottom: 1px dashed var(--el-border-color-lighter); }
.mp-sh-p { font-size: 15px; font-weight: 600; }
.mp-sh-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 3px; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-sh-meta > span { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; max-width: 100%; }
.mp-sh-meta i { font-style: normal; flex: none; color: var(--el-text-color-placeholder); }
.mp-sh-prodqty { display: flex; align-items: center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.mp-sh-lab { flex: none; font-size: 13px; }
.mp-sh-prodqty :deep(.el-input-number) { flex: none; width: 132px; }
.mp-sh-unit { flex: none; font-size: 12px; color: var(--el-text-color-secondary); }
.mp-sh-batches { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.mp-sh-batch {
  display: inline-flex; align-items: baseline; gap: 4px; padding: 1px 8px; border-radius: 10px;
  font-size: 11px; background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2);
}
.mp-sh-batch.done { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mp-sh-batch em { font-style: normal; color: var(--el-text-color-secondary); }
.mp-sh-batch em.is-hist { color: var(--el-color-info-dark-2); }
.mp-sh-head-row, .mp-sh-row {
  /* 2026-12-11 三期:列改成「勾选 + 物料 + 剩余 + 需求数量」(已领/已请领/总需求收进行内小字) */
  display: grid; grid-template-columns: 26px minmax(0, 1fr) 66px 82px;
  align-items: center; gap: 4px; padding: 6px 0;
}
.mp-sh-head-row {
  margin-top: 8px; border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 11px; color: var(--el-text-color-secondary);
}
.mp-sh-row { border-bottom: 1px dashed var(--el-border-color-lighter); min-height: 44px; }
.mp-sh-row:last-of-type { border-bottom: 0; }
.mp-sh-row.is-semi { opacity: .6; }
.mp-sh-row.is-off .mp-sh-name { color: var(--el-text-color-secondary); }
.mp-sh-row.is-over { background: var(--el-color-warning-light-9); border-radius: 6px; }
.mp-sh-c { display: flex; align-items: center; justify-content: center; }
.mp-sh-c :deep(.el-checkbox) { height: auto; margin-right: 0; }
.mp-sh-name { display: flex; flex-direction: column; min-width: 0; font-size: 13px; line-height: 1.35; }
.mp-sh-name b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.mp-sh-name i { font-style: normal; font-size: 11px; color: var(--el-text-color-secondary); word-break: break-all; }
/* 每项总账那一行(总需求 / 已请领 / 已领):比普通 i 再淡一点,不抢主信息的注意力 */
.mp-sh-line { color: var(--el-text-color-placeholder) !important; }
.mp-sh-semi { color: var(--el-color-warning) !important; }
.mp-sh-need { text-align: right; font-size: 12px; color: var(--el-text-color-regular); }
.mp-sh-need.is-over { color: var(--el-color-warning-dark-2); font-weight: 600; }
.mp-sh-qty { display: flex; justify-content: flex-end; }
.mp-sh-qty :deep(.el-input-number) { width: 82px; }
.mp-sh-qty :deep(.el-input__inner) { text-align: right; }
.mp-sh-dash { font-size: 12px; color: var(--el-text-color-placeholder); }
.mp-sh-total {
  display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter); font-size: 13px;
}
.mp-sh-total b { font-variant-numeric: tabular-nums; }
.mp-sh-total .is-over { color: var(--el-color-warning-dark-2); }
.mp-warn { margin-top: 8px; padding: 6px 8px; border-radius: 4px; font-size: 12px;
  color: var(--el-color-warning-dark-2); background: var(--el-color-warning-light-9); }
.mp-warn-bom { border-left: 3px solid var(--el-color-warning); }

.mp-err, .mp-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.mp-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.mp-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }

.mp-foot {
  display: flex; gap: 10px; margin: 12px 12px 0; padding: 10px 12px;
  margin-top: auto;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px;
}
.mp-foot :deep(.el-button) { flex: 1; height: 46px; margin: 0; }

/* 电脑端:左边开单、右边已生成的单(开单工作台主要在电脑上用) */
@media (min-width: 900px) {
  .mp { display: grid; grid-template-columns: minmax(0, 480px) minmax(0, 1fr); gap: 12px; align-items: start; }
  .mp-top, .mp-err, .mp-ok, .mp-foot { grid-column: 1 / -1; }
  .mp-card { margin: 0 0 12px; }
}
</style>
