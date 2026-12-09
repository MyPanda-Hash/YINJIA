<!--
  MobileMixDoc.vue — 手机扫码 · **混料单明细**(2026-11-18 第四轮新增)

  【用户口径(原话)】
  「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,解锁对应的物料码,
   然后根据连接电子秤的取数,点击确认。再扫其他的物料解锁,根据电子秤再确认。
   全部物料确认完毕后,才可以提交。设计要和生产领料一致。不要独立的去设计。
   前端和功能与生产领料只有一点小区别。」

  ⇒ 本页 = 「生产领料单」{@code MobilePickDoc.vue} 的**同一套版面与交互**:
    · 顶部:‹ 返回 + 单据标识 + 状态 + 刷新;
    · 抬头卡:工单号/产品/物料编码/规格型号/计量单位/生产线/单号/进度;
    · 扫码卡:扫物料码 → **解锁**该项(只有扫到本单清单里的料才放数量框)→
      「确认」写入 → 重新锁回扫码状态 → 再扫下一个;
    · 明细卡:每行 应投 / 实投(带标签、各占一行);
    · 底栏:全部确认完毕才点得亮「提交」。

  【2026-12-06 改口径:手机端不打混料报表,提交后直接进半成品称重】
  「现在手机端不用打印报表了,并且把扫码混料和半成品打印合并成扫码混料就行。就是扫工单码,
    然后扫对应物料码,秤重量。填四个时间,转速的选项。然后点击提交,混料记录那边就要有记录,
    然后就跳转等待重新成品秤重,打印半成品的标识卡。」
  ⇒ ① 提交不再调混料单打印(纸面仍可在**电脑端**「混料记录」里看/导出);
     ② 提交成功即 `router.replace` 到**半成品称重/打标**页(单据身份 = 混料单号);
     ③ 「转速」从纯输入改成**可选可输**(候选取历史已用值,`/px/mix/task` 的 `转速选项`);
     ④ 已保存单据的底栏由「补打印」改成「去称重 / 打半成品标」。

  【2026-11-19 改口径:数量只认电子秤,不许手输】
  「手机扫码混料,扫物料码解锁后,不能手动填写数据,应该实时抓取电子秤的数据。
    等他们确认数量无误后再点击确认就可以。」
  ⇒ 解锁后数量框换成**电子秤实时读数**(1 秒一抓,只读),没有输入控件可改;
    读数稳定(连续两次一致 / 数采报 normal)才点得亮「确认」,点下去就是"以这一秤为准"。

  【2026-12-09 分锅混料 + 配料批次号】(用户口径原话)
  「修改当前的配料记录的配料批次号为年月日期+编号…物料批次不同就增加对应的尾数编号,
    物料批次相同就不再增加这个配料批次号」
  「手机扫码混料需要能够将当前的料多次混料,需要填写最大混料重量,然后根据这个混料重量
    计算这一次混料需要的物料重量。填写的最大重量需要在当前的这次工单混料能固定下来,
    保持不会被关闭后台清零。」
  ⇒ ① 页面顶部加「分锅混料」卡:**最大混料重量输入即落库**(plang.混料最大重量,重进不丢;
       2026-12-09 口径修正:不再点「保存」,输入自动记住),
       显示 整单应投 / 已投 / 剩余 / 本锅混料重量 / 上一锅配料批次号;
     ② 明细行主口径从「应投」改成 **本批应投**(= 剩余应投 × 本锅重量 ÷ 剩余合计);
     ③ 提交按钮改「提交本锅」:落一张混料单(**配料批次号按物料批次组合取号** ——
        与上一锅完全一样就沿用同一个号、只换混料记录序号/第几锅;批次一变才 +1),
        **停在本页**给结果卡 —— 「去称重 / 打半成品标」与「继续下一锅」由现场点;
     ④ 已提交的单(只读)底栏也给「继续下一锅」(还有剩余时),不用重新扫工单码;
     ⑤ 转速/物料水分**填一次接着下一锅沿用**(只在页面内缓存;换单据/退出页面不保留、不落库)。

  【与生产领料的三点小区别(其余一模一样)】
  ① **数量来自电子秤实时读数(只读)**:扫物料解锁 → 数字自己跳 → 核对无误点「确认」;
  ② 明细右侧是 **应投 / 实投**(领料是 需求 / 已领),因为混料是"该投多少 vs 秤上实际多少";
  ③ 底栏「提交」后进半成品称重打标(领料是「提交转生产领料单」)。

  【两种入口,同页两种模式】
  · 未完成(`?wo=工单号&line=行号`):取 `/px/mix/task` → 可扫料/确认/撤回/提交;
  · 已完成(`?docNo=PL…`):取 `/px/mix/doc` → **只读**,底栏给「去称重 / 打半成品标」,
    不给任何扫码与提交控件。
-->
<template>
  <div class="mp">
    <div class="mp-top">
      <span class="mp-back" @click="goBack">‹</span>
      <div class="mp-head">
        <!-- 标题:已保存的单就是那张混料单号;未完成时还没有单号(提交才生成)⇒ 标题只写「混料单」,
             把工单号 + 行号放副标题,与生产领料单的抬头层级一致 -->
        <span class="mp-title">{{ readOnly ? (head.单号 || tt('混料单')) : tt('混料单') }}</span>
        <span class="mp-sub2">{{ head.工单号 }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></span>
      </div>
      <span class="mp-state" :class="{ done: readOnly }">{{ readOnly ? tt('已完成') : tt('未完成') }}</span>
      <!-- 刷新:秤/别人改的状态/打印次数都靠它拉最新(与生产领料单同一个理由) -->
      <el-button class="mp-refresh" size="small" :loading="loading" @click="refreshDoc">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <!-- 只读提示:已保存的混料单只做核对;这一工单行还有料没混完,底栏可直接「继续下一锅」 -->
    <div v-if="readOnly" class="mp-ro">
      {{ tt('已提交的混料单只能查看;这一工单行还有剩余时,底栏「继续下一锅」接着配下一锅;「去称重 / 打半成品标」接着做半成品') }}
    </div>

    <!-- 抬头 -->
    <section class="mp-card">
      <div class="mp-kv"><span>{{ tt('工单号') }}</span><b>{{ head.工单号 || '—' }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></b></div>
      <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ head.产品名称 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ head.产品编码 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('规格型号') }}</span><b>{{ head.规格型号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('计量单位') }}</span><b>{{ head.计量单位 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('生产线') }}</span><b>{{ head.生产线 || '—' }}</b></div>
      <!-- 配方版本号:2026-12-06「扫码生产单后填充配方信息」—— 版本号随配方(混料物料清单)一起带出 -->
      <div class="mp-kv"><span>{{ tt('配方版本号') }}</span><b class="mono">{{ head.配方版本号 || '—' }}</b></div>
      <div v-if="!readOnly" class="mp-kv"><span>{{ tt('排产数量') }}</span><b class="num">{{ fmtQty(head.排产数量) }}</b></div>
      <!-- 未完成时还没有本锅单号(提交才生成),这里显示的是**这张工单行上一锅**已保存的号 -->
      <div class="mp-kv">
        <span>{{ readOnly ? tt('混料单号') : tt('上次混料单') }}</span>
        <b class="mono">{{ head.单号 || (readOnly ? '—' : tt('未生成')) }}</b>
      </div>
      <div class="mp-kv">
        <span>{{ tt('混料进度') }}</span>
        <b class="num" :class="{ ok: progress.ok }">{{ progress.done }} / {{ progress.total }}</b>
      </div>
      <!-- 这一锅的身份(2026-12-09):配料批次号 / 本锅投了多少 / 第几锅 —— 已提交的单核对纸面用 -->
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

    <!-- 本锅提交结果(2026-12-09):提交一批就停在这里,不强制跳走 ——
         「去称重 / 打半成品标」与「继续下一锅」都由现场点(一个工单行可以混很多锅) -->
    <section v-if="lastBatch" class="mp-card mp-batch-done">
      <div class="mp-sec">
        <span>{{ tt('本锅已提交') }}</span>
        <span class="mp-sec-num">{{ tt('第') }} {{ lastBatch.混料批次 }} {{ tt('锅') }}</span>
      </div>
      <div class="mp-kv"><span>{{ tt('配料批次号') }}</span><b class="mono">{{ lastBatch.配料批次号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('混料单号') }}</span><b class="mono">{{ lastBatch.单据编号 || '—' }}</b></div>
      <div class="mp-kv">
        <span>{{ tt('本锅混料重量') }}</span>
        <b class="num">{{ fmtQty(lastBatch.混料重量) }} kg</b>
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
          : tt('本工单行还没混完：点「继续下一锅」接着扫料(物料批次和上一锅一样就沿用同一个配料批次号,只换混料记录序号)；本锅的半成品可以先称重打标') }}
      </div>
    </section>

    <!-- 分锅混料(2026-12-09):最大混料重量**落库**在工单行上,关掉页面再进来还在;
         每锅按「剩余应投 × 本锅重量 ÷ 剩余合计」折算本批应投 -->
    <section v-if="!readOnly" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('分锅混料') }}</span>
        <span class="mp-sec-num">{{ tt('第') }} {{ (head.已混批次 || 0) + 1 }} {{ tt('锅') }}</span>
      </div>
      <div class="mp-kv"><span>{{ tt('整单应投合计') }}</span><b class="num">{{ fmtQty(head.整单应投合计) }} kg</b></div>
      <div class="mp-kv"><span>{{ tt('已投合计') }}</span><b class="num">{{ fmtQty(head.已投合计) }} kg</b></div>
      <div class="mp-kv"><span>{{ tt('剩余应投合计') }}</span><b class="num">{{ fmtQty(head.剩余应投合计) }} kg</b></div>
      <div class="mp-row mp-weight">
        <span class="mp-qty-label">{{ tt('最大混料重量') }}</span>
        <el-input
          v-model="maxWeightText"
          size="large"
          clearable
          inputmode="decimal"
          :placeholder="tt('如 50（kg）')"
          @input="onWeightInput"
        />
        <!-- 2026-12-09 口径:不再点「保存」—— 输入即自动记住(落库在工单行,关掉页面再进来还在) -->
        <span class="mp-weight-state" :class="{ busy: savingWeight }">
          {{ savingWeight ? tt('记住中…') : weightSaved ? tt('已记住') : '' }}
        </span>
      </div>
      <div class="mp-batch-info">
        <span>{{ tt('本锅混料重量') }} <b>{{ fmtQty(head.本批混料重量) }} kg</b></span>
        <span>
          {{ tt('上一锅配料批次号') }} <b class="mono">{{ head.上次配料批次号 || '—' }}</b>
        </span>
      </div>
      <div class="mp-hint">
        {{ tt('最大混料重量输入即记住(不用点保存)：每锅按它折算各种料应投；不填 = 一锅把剩余全部混完。物料批次和上一锅完全一样时沿用同一个配料批次号,只换混料记录序号') }}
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
          :placeholder="tt('扫物料码或输入物料编码')"
          size="large"
          clearable
          @keyup.enter="scanMaterial"
        />
        <el-button size="large" :loading="matLoading" @click="scanMaterial">{{ tt('查询') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>

      <!-- 解锁区:扫到本单清单里的料才出现;「确认」写入或「取消」之后重新锁定 -->
      <template v-if="cur">
        <div class="mp-mat">
          <div class="mp-mat-main">
            <div class="mp-mat-name">{{ cur.名称 || cur.编码 }}</div>
            <div class="mp-mat-meta">
              {{ cur.编码 }} · {{ cur.规格 || '—' }} · {{ cur.单位 || '—' }}
              · {{ tt('本批应投') }} {{ fmtQty(cur.本批应投) }} · {{ tt('实投') }} {{ fmtQty(cur.实投) }}
            </div>
          </div>
          <div class="mp-mat-stock">
            <b class="num">{{ fmtQty(cur.待投) }}</b>
            <span>{{ tt('待投') }}</span>
          </div>
        </div>
        <div class="mp-row mp-qty">
          <span class="mp-qty-label">{{ tt('实投重量') }}</span>
          <!-- 只能看不能改:数字直接跟着电子秤跳,避免手抄/手改把实际用量写歪 -->
          <div
            class="mp-live"
            :class="{ ok: scaleOk, zero: !(liveQty > 0) }"
            data-test="mix-live-qty"
          >
            <b class="num">{{ liveQty > 0 ? fmtQty(liveQty) : '—' }}</b>
            <i class="mp-live-unit">{{ cur.单位 || '' }}</i>
            <em class="mp-live-badge">{{ scaleOk ? tt('实时') : tt('未稳定') }}</em>
          </div>
          <el-button type="primary" size="large" :loading="saving" :disabled="!canConfirm" @click="saveQty">
            {{ tt('确认') }}
          </el-button>
          <el-button size="large" @click="cancelLock">{{ tt('取消') }}</el-button>
        </div>
        <div class="mp-qty-tip" :class="{ warn: !scaleOk }">{{ qtyTip }}</div>
        <!-- 同一物料换了物料批次:允许继续确认(会新增一行、本批应投按实投分摊),
             但现场多半应该先提交这一锅再开下一锅(配料批次号 +1) -->
        <div v-if="batchWarn" class="mp-qty-tip warn">{{ batchWarn }}</div>
      </template>

      <div v-if="!cur" class="mp-hint">
        {{ tt('扫物料码解锁:只有本单混料物料清单里的料才能确认;数量只取电子秤实时读数,不能手输') }}
      </div>
      <div v-else class="mp-hint">
        {{ tt('核对电子秤读数无误后点「确认」;确认后重新锁回扫码状态,再扫下一个物料') }}
      </div>
    </section>

    <!-- 明细 -->
    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('混料明细') }}</span>
        <span class="mp-sec-num">{{ rows.length }}</span>
      </div>
      <div v-if="!rows.length" class="mp-empty">
        {{ readOnly
          ? tt('没有明细')
          : tt('该产品在「混料物料清单」里还没有维护用料,请先在 数据建模 → 物料及价格 → 混料物料清单 维护,或归档烧结工艺清单/X烧结工艺清单') }}
      </div>
      <div
        v-for="r in rows"
        :key="r.行号 + r.编码"
        class="mp-line"
        :class="{ 'is-cur': cur && cur.编码 === r.编码, 'is-ro': readOnly }"
        @click="!readOnly && pickRow(r)"
      >
        <span class="mp-line-dot" :class="{ on: r.实投 > 0 }"></span>
        <div class="mp-line-main">
          <div class="mp-line-name">{{ r.名称 || r.编码 }}</div>
          <dl class="mp-line-fields">
            <div><dt>{{ tt('物料编码') }}</dt><dd>{{ r.编码 || '—' }}</dd></div>
            <div><dt>{{ tt('规格型号') }}</dt><dd>{{ r.规格 || '—' }}</dd></div>
            <div><dt>{{ tt('计量单位') }}</dt><dd>{{ r.单位 || '—' }}</dd></div>
            <template v-if="r.批号"><div><dt>{{ tt('批号') }}</dt><dd>{{ r.批号 }}</dd></div></template>
            <template v-if="readOnly && r.比例"><div><dt>{{ tt('添加比例') }}</dt><dd>{{ r.比例 }}</dd></div></template>
          </dl>
        </div>
        <!-- 本批应投 / 实投 各带标签、各占一行(与生产领料单的 需求 / 已领 同一写法);
             2026-12-09 起主口径是**本批应投**(分锅混料),整单/剩余只在下面小字里作参照 -->
        <div class="mp-line-qty">
          <div class="mp-q-row">
            <span class="mp-q-lab">{{ tt('本批应投') }}</span>
            <b class="num">{{ r.本批应投 > 0 ? fmtQty(r.本批应投) : '—' }}</b>
            <i>{{ r.单位 }}</i>
          </div>
          <div class="mp-q-row" :class="{ ok: r.实投 > 0, zero: !(r.实投 > 0) }">
            <span class="mp-q-lab">{{ tt('实投') }}</span>
            <b class="num">{{ fmtQty(r.实投) }}</b>
            <i>{{ r.单位 }}</i>
          </div>
          <div v-if="!readOnly" class="mp-q-scale">
            {{ tt('整单') }} {{ fmtQty(r.应投) }} · {{ tt('剩余') }} {{ fmtQty(r.剩余应投) }}
          </div>
        </div>
      </div>
    </section>

    <!-- 工艺参数(2026-12-06 图1「配料记录格式要求」:开始/结束时间、转速、物料水分 = 手动输入)
         提交前填;提交时随单据一起落库,纸面《成型配料记录》右七列直接印这四个值。 -->
    <section v-if="!readOnly" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('工艺参数') }}</span>
        <span class="mp-sec-num">{{ tt('提交前填写') }}</span>
      </div>
      <div class="mp-param">
        <label class="mp-param-row">
          <span class="mp-param-lab"><i>*</i>{{ tt('开始时间') }}</span>
          <el-date-picker
            v-model="params.开始时间"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm"
            format="YYYY-MM-DD HH:mm"
            size="large"
            :placeholder="tt('配料开始时间')"
          />
        </label>
        <label class="mp-param-row">
          <span class="mp-param-lab"><i>*</i>{{ tt('结束时间') }}</span>
          <el-date-picker
            v-model="params.结束时间"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm"
            format="YYYY-MM-DD HH:mm"
            size="large"
            :placeholder="tt('配料结束时间')"
          />
        </label>
        <label class="mp-param-row">
          <span class="mp-param-lab">{{ tt('转速') }}</span>
          <!-- 2026-12-06 用户口径「填四个:时间、转速…」⇒ 转速做成**选项**:候选取历史用过的值,
               同时允许直接输入新的。用 el-autocomplete 而不是 el-select + allow-create:
               实测 select 的 allow-create 在手机上"输入后直接点提交"会把输入吞掉
               (界面显示 1500、v-model 仍是空、库里存空);autocomplete 的 v-model 就是输入框本身,
               选了候选或自己打字都不会丢。 -->
          <el-autocomplete
            v-model="params.转速"
            size="large"
            clearable
            :fetch-suggestions="querySpeeds"
            :placeholder="tt('选择或输入转速')"
            value-key="value"
          />
        </label>
        <label class="mp-param-row">
          <span class="mp-param-lab">{{ tt('物料水分') }}</span>
          <el-input v-model="params.物料水分" size="large" clearable :placeholder="tt('如 8.5%（选填）')" />
        </label>
      </div>
      <div class="mp-hint">
        {{ tt('开始/结束时间必填（已按扫码时间预填，可改）；转速与物料水分选填，填了就会印到纸面上') }}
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
        <!-- 2026-12-09:一个工单行可以混很多锅 —— 这一锅做完、料还没混完时,直接从这张单接着开下一锅 -->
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
        <div v-if="!progress.ok" class="mp-foot-note">
          {{ tt('还有') }} {{ progress.missing.length }} {{ tt('项物料没有确认,确认完才能提交') }}
        </div>
        <el-button
          type="primary"
          size="large"
          class="mp-foot-btn"
          :loading="submitting"
          :disabled="!progress.ok"
          @click="submit"
        >
          {{ tt('提交本锅') }}
        </el-button>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * 混料单明细页(2026-11-18 第四轮)。
 *
 * 版面、类名、交互刻意与 {@code MobilePickDoc.vue} **逐段对齐**(用户口径「设计要和生产领料一致,
 * 不要独立的去设计」)——改这一页的样式/排版时,请顺手对齐那一页,别让两个手机作业页越长越不像。
 *
 * 纯逻辑(行模型/进度判据/确认覆盖/秤值校验/纸面载荷)全在 {@code business/mixScan.js}。
 */
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { parseBarcode } from '@/business/scanPick'
import {
  toMixRows,
  toSavedRows,
  mixProgress,
  applyConfirm,
  buildScanPayload,
  buildSaveDocPayload,
  checkMixParams,
  normDateTime,
  scaleReadingOf,
  checkScaleReading,
  scaleDeviceIdOf,
} from '@/business/mixScan'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'

const route = useRoute()
const router = useRouter()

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

/** 2026-12-09 分锅混料:最大混料重量(落库在工单行;**输入即记住**,不需要点保存) */
const maxWeightText = ref('')
const savingWeight = ref(false)
/** 自动记住成功后短暂显示「已记住」 */
const weightSaved = ref(false)
let weightSavedTimer = null
let weightSaveTimer = null
/** 用户正在改重量输入框时,load() 不要用库里的值覆盖他(否则打字打到一半被回填) */
const weightEditing = ref(false)
/** 本锅提交结果(提交后停在页面上,"继续下一锅 / 去称重"由现场点) */
const lastBatch = ref(null)
/** 只读单:这一工单行还剩多少(决定要不要给「继续下一锅」) */
const remainInfo = ref(null)
/** 同一物料换了物料批次的提示(允许继续,但提醒会新增一行) */
const batchWarn = ref('')

const errText = ref('')
const okText = ref('')

/** 抬头(未完成 / 只读两种来源统一成这一份键) */
const head = ref({})
const rows = ref([])
/** 解锁中的物料(扫到本单清单里的料才非空) */
const cur = ref(null)

/**
 * 工艺参数(2026-12-06 图1「配料记录格式要求」)。
 *
 * <p>「开始时间 / 结束时间 / 转速 / 物料水分 = 手动输入」⇒ 提交前在这一页填;
 * 默认值只做**省事**用(开始时间 = 本单第一笔扫料时间,结束时间 = 现在),四个格子都能改。
 * 提交时随 `/px/mix/save` 一起写库,纸面右七列直接印这四个值。
 */
const params = ref({ 开始时间: '', 结束时间: '', 转速: '', 物料水分: '' })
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

/** 当前时间文案(与 value-format 一致:yyyy-MM-dd HH:mm) */
function nowText() {
  const d = new Date()
  const p2 = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/** 电子秤实时读数 */
const scaleVal = ref(0)
const scaleOk = ref(false)
const prevScale = ref(null)
let scaleTimer = null

const progress = computed(() => mixProgress(rows.value))
const scaleText = computed(() => (scaleVal.value > 0 ? `${fmtQty(scaleVal.value)} kg` : '—'))
const scaleHint = computed(() => {
  if (scaleOk.value) return tt('读数稳定，可取值')
  if (scaleVal.value <= 0) return tt('等待称重')
  return tt('读数跳动中')
})
/**
 * 本次「实投重量」= 电子秤实时读数,**没有第二种来源**。
 *
 * <p>用户口径(2026-11-19):「扫物料码解锁后,不能手动填写数据,应该实时抓取电子秤的数据。
 * 等他们确认数量无误后再点击确认就可以。」⇒ 页面上不再有任何可改数字的输入控件;
 * 读数不稳定(< 0.001 的两次一致 或 数采报 normal)一律不给确认,避免把跳动值写进单据。
 */
const liveQty = computed(() => (cur.value && scaleOk.value && scaleVal.value > 0 ? scaleVal.value : 0))
const canConfirm = computed(() => !!cur.value && liveQty.value > 0 && scaleOk.value && !saving.value)
/** 确认按钮旁边的一句话:为什么点不了 / 点了会发生什么 */
const qtyTip = computed(() => {
  if (scaleOk.value) return tt('数量来自电子秤实时读数,核对无误后点「确认」')
  if (scaleVal.value <= 0) return tt('取不到秤读数:请把料放上台车电子秤(或检查秤与网关是否在线)')
  return tt('读数还在跳动,稳定后才可确认')
})

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}

function clearMsg() { errText.value = ''; okText.value = '' }
function errMsgOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }

function goBack() { router.push('/panelx/list/MOBILE_MIX_SCAN') }

onMounted(() => {
  load()
  nextTick(() => matInput.value?.focus?.())
  if (!readOnly.value) startScalePolling()
})

/**
 * keep-alive 下从列表页回来时实例是旧的(与生产领料同一个坑):
 * 首次挂载已加载过,这里跳过;之后再激活都重拉一遍(别人可能已提交/打印)。
 */
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load()
  if (!readOnly.value) {
    if (!scaleTimer) startScalePolling()
  } else {
    stopScalePolling()
  }
})

onDeactivated(() => { stopScalePolling() })
onBeforeUnmount(() => { stopScalePolling() })

/** 切单 / 切模式时彻底重拉(并把扫码区的临时状态清干净) */
watch([woNo, lineNo, docNo], () => {
  head.value = {}
  rows.value = []
  softReset()
  if (readOnly.value) stopScalePolling()
  else if (!scaleTimer) startScalePolling()
  load()
  nextTick(() => matInput.value?.focus?.())
})

/** 清掉扫码区与解锁态的临时状态 */
function softReset() {
  matText.value = ''
  cur.value = null
  batchWarn.value = ''
  lastBatch.value = null
  remainInfo.value = null
  // 换单/换模式时工艺参数跟着重来(下一张单的默认值由 load() 重新给)
  params.value = { 开始时间: '', 结束时间: '', 转速: '', 物料水分: '' }
  // 最大混料重量是新单的设置,先清空,load() 再把库里的值带回来
  maxWeightText.value = ''
  weightEditing.value = false
  weightSaved.value = false
  if (weightSaveTimer) { clearTimeout(weightSaveTimer); weightSaveTimer = null }
  if (weightSavedTimer) { clearTimeout(weightSavedTimer); weightSavedTimer = null }
  clearMsg()
}

async function refreshDoc() {
  loading.value = true
  try {
    await load()
    if (!errText.value) {
      okText.value = tt('已刷新')
      setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
    }
  } finally {
    loading.value = false
  }
}

/**
 * 取数:
 * · 未完成 → `/px/mix/task`(抬头 + 混料物料清单的应投 + 已确认实投);
 * · 已保存 → `/px/mix/doc`(纸面口径的抬头 + 明细),整页只读。
 */
async function load() {
  clearMsg()
  try {
    if (readOnly.value) {
      const res = await request.get('/px/mix/doc', { params: { docNo: docNo.value } })
      const d = res.data?.data || res.data || {}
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
    const res = await request.get('/px/mix/task', { params: { orderNo: woNo.value, lineNo: lineNo.value } })
    const d = res.data?.data || res.data || {}
    head.value = {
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
      // 2026-12-09 分锅混料:最大混料重量/整单/已混/剩余/本锅重量/第几锅(服务端算,页面只显示)
      最大混料重量: Number(d.最大混料重量) || 0,
      整单应投合计: Number(d.整单应投合计) || 0,
      已投合计: Number(d.已投合计) || 0,
      剩余应投合计: Number(d.剩余应投合计) || 0,
      本批混料重量: Number(d.本批混料重量) || 0,
      已混批次: Number(d.已混批次) || 0,
      // 上一锅的配料批次号(2026-12-09 口径:物料批次一样就沿用它,只换混料记录序号)
      上次配料批次号: String(d.上次配料批次号 || ''),
    }
    // 最大混料重量:库里有的值回填到输入框(用户正在改就不打断)
    if (!weightEditing.value) {
      maxWeightText.value = head.value.最大混料重量 > 0 ? String(head.value.最大混料重量) : ''
    }
    // 工艺参数默认值只填一次(用户在页面上改过就不要再覆盖):开始时间 ← 本单首笔扫料时间,结束时间 ← 现在
    if (!params.value.开始时间) params.value.开始时间 = normDateTime(head.value.开始时间) || nowText()
    if (!params.value.结束时间) params.value.结束时间 = nowText()
    // 转速候选:历史已用值(服务端给),页面做成「可选可输」
    speedOptions.value = Array.isArray(d.转速选项) ? d.转速选项.map((v) => String(v || '').trim()).filter(Boolean) : []
    rows.value = toMixRows(d.明细)
  } catch (e) {
    errText.value = errMsgOf(e) || tt('加载单据失败')
  }
}

/**
 * 扫物料码 → **解锁**该项(与生产领料的 `/px/mobilePick/scanMaterial` 同位)。
 *
 * <p>输入框里可能是三种形态,统一交给 {@link parseBarcode} 归一:
 * `存货编码|批号`(纸面条码)、`公司代码@存货编码@批号`(材料仓条码)、或**裸编码**(手输/PDA)。
 *
 * <p>后端按《混料物料清单》(bs_mix_bom)校验:不在本单清单里的料直接拒绝并列出应投的编码,不解锁;
 * 命中则把**只读的实投重量**放出来 —— 它的值始终跟着电子秤实时跳(见 {@link liveQty}),
 * 页面上没有任何手输入口。
 */
async function scanMaterial() {
  const raw = String(matText.value || '').trim()
  clearMsg()
  cur.value = null
  if (!raw) { errText.value = tt('请先扫描或输入物料编码'); return }
  if (readOnly.value) return
  const p = parseBarcode(raw)
  if (!p.ok) { errText.value = tt('这个码里没有物料编码'); return }
  matLoading.value = true
  try {
    const res = await request.post('/px/mix/scanMaterial', {
      工单号: woNo.value, 工单行号: lineNo.value, 物料编号: p.code,
    })
    const d = res.data?.data || res.data || {}
    cur.value = {
      编码: String(d.物料编号 || p.code),
      名称: String(d.物料名称 || ''),
      规格: String(d.规格型号 || ''),
      单位: String(d.单位 || ''),
      应投: Number(d.应投) || 0,
      // 2026-12-09:这一锅该投多少(分锅混料;后端按最大混料重量折算)
      本批应投: Number(d.本批应投) || 0,
      实投: Number(d.实投) || 0,
      待投: Number(d.待投) || 0,
      批号: String(d.物料批次 || p.batch || ''),
    }
    // 同一物料换物料批次:允许(多行、按实投分摊本批应投),但提示一句 ——
    // 现场通常应该先把这一锅提交了,下一锅的配料批次号会自动 +1(2026-12-09 口径)
    const prev = rows.value.find((r) => r.编码 === cur.value.编码 && r.批号)
    const nowBatch = String(cur.value.批号 || '').trim()
    batchWarn.value = prev && nowBatch && prev.批号 !== nowBatch
      ? `${tt('本锅已投过该物料的另一批次')}(${prev.批号});${tt('继续确认会新增一行,本锅应投按实投分摊;要分开记请先提交本锅')}`
      : ''
    // 不解锁数量、也不预填:数字由秤实时给,人只负责核对与确认
    if (scaleOk.value && scaleVal.value > 0) {
      okText.value = `${tt('电子秤当前读数')}: ${fmtQty(scaleVal.value)} ${cur.value.单位 || ''}`
    }
  } catch (e) {
    errText.value = errMsgOf(e) || tt('查询物料失败')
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

/**
 * 确认:**以当下这一秤为准**,把电子秤读数写入该项(后端覆盖写入,不累加)。
 *
 * <p>与生产领料的「写入」同一动作,区别只在数量不由人填:
 * 人只判断"秤上的数对不对",点确认就把此刻的稳定读数落库。
 * 写入成功后重新拉一次单据(进度/明细由服务端给,避免界面与库里两套数)。
 */
async function saveQty() {
  if (!canConfirm.value) return
  const qty = liveQty.value
  saving.value = true
  clearMsg()
  try {
    const body = buildScanPayload({
      order: head.value,
      line: cur.value,
      qty,
      batch: cur.value.批号,
    })
    await request.post('/px/mix/scan', body)
    const applied = applyConfirm(rows.value, { code: cur.value.编码, qty, batch: cur.value.批号 })
    // 提示文案先算好:下面 load() 会清空提示条(它自带 clearMsg),所以要在**之后**再写回去
    const msg = applied.ok && applied.exceed
      ? `${tt('已确认')} ${cur.value.编码} · ${tt('超出应投')} ${fmtQty(-applied.line.待投)}`
      : `${tt('已确认')} ${cur.value.编码} · ${fmtQty(qty)} ${cur.value.单位 || ''}`
    matText.value = ''
    cur.value = null
    // 服务端为准:重拉一次(进度/待投/批次全跟着库走)
    await load()
    okText.value = progress.value.ok ? tt('全部物料已确认,可以提交') : msg
    nextTick(() => matInput.value?.focus?.())
  } catch (e) {
    errText.value = errMsgOf(e) || tt('确认失败')
  } finally {
    saving.value = false
    focusScanNow(() => matInput.value, { delay: 180 })
  }
}

/** 取消本次解锁并**重新锁定**回到扫码状态(与生产领料同一个动作) */
function cancelLock() {
  matText.value = ''
  cur.value = null
  clearMsg()
  nextTick(() => matInput.value?.focus?.())
}

/** 点明细行:只高亮提示"请扫该物料的码",**不解锁**(与生产领料同一条口径) */
function pickRow(r) {
  if (readOnly.value) return
  okText.value = `${tt('请扫物料码')}: ${r.编码}${r.名称 ? ' · ' + r.名称 : ''}`
}

/**
 * 提交**本锅**(2026-12-09 起):生成一张混料单 + 一个配料批次号,然后**停在本页**。
 *
 * <p>2026-12-06 口径是「提交后直接进半成品称重打标」;2026-12-09 用户口径改成
 * 「一个工单行可以多次混料,混料记录没混一批就一个记录」⇒ 提交后给结果卡:
 * 「去称重 / 打半成品标」(这一锅的半成品要先称重打标)与「继续下一锅」(还有剩余时)。
 * 不强制跳走,否则现场每混一锅都要回列表重新扫工单码。
 */
async function submit() {
  if (readOnly.value || !progress.value.ok) return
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
  // 与「生产领料」的提交同一道确认:这是会落库的动作,不给一次明确的"确定提交"太容易误触
  try {
    await ElMessageBox.confirm(
      `${tt('提交本锅')}:${tt('本锅投料')} ${fmtQty(head.value.本批混料重量)} kg,`
        + `${tt('生成一张混料单(混料记录里立刻可查);本锅不能再修改。')}${tt('确定提交?')}`,
      tt('提交确认'),
      { confirmButtonText: tt('确定提交'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  submitting.value = true
  clearMsg()
  try {
    const res = await request.post('/px/mix/save', buildSaveDocPayload({ order: head.value, params: params.value }))
    const saved = res.data?.data || res.data || {}
    const no = String(saved['单据编号'] || '').trim()
    if (!no) throw new Error(tt('保存后没有拿到混料单号'))
    // 2026-12-09:提交后**停在本页**(一个工单行要混很多锅)——
    // 结果卡上给「去称重 / 打半成品标」与「继续下一锅」,不再强制跳走。
    lastBatch.value = {
      单据编号: no,
      配料批次号: String(saved['配料批次号'] || ''),
      混料重量: Number(saved['混料重量']) || 0,
      混料批次: Number(saved['混料批次']) || 0,
      剩余应投合计: Number(saved['剩余应投合计']) || 0,
      是否混完: saved['是否混完'] === true,
    }
    matText.value = ''
    cur.value = null
    batchWarn.value = ''
    // 工艺参数换到下一锅:开始/结束时间重新默认(开始取新一批的首笔扫码时间、结束=现在);
    // **转速 / 物料水分沿用上一锅**(用户口径 2026-12-09:填过一次接着下一锅不用再填;
    // 只在本次页面内缓存,换单据/退出页面就没了,不落库)
    params.value = { 开始时间: '', 结束时间: '', 转速: params.value.转速, 物料水分: params.value.物料水分 }
    // 服务端为准:重拉(剩余/本批应投/已混锅数全跟着库走)
    weightEditing.value = false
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
 * 最大混料重量:**输入即自动记住**(2026-12-09 口径修正,不再点「保存」)。
 *
 * <p>防抖 800ms 落库到工单行({@code plang.混料最大重量});清空 = 取消上限(一锅混完剩余)。
 * 落库后重拉一次单据,让「本锅混料重量 / 本批应投」立刻按新上限折算。
 * 不弹成功提示(输入过程反复提示很吵),只把「已记住」显示 1.5 秒。
 */
function onWeightInput() {
  weightEditing.value = true
  weightSaved.value = false
  if (weightSaveTimer) clearTimeout(weightSaveTimer)
  weightSaveTimer = setTimeout(() => { weightSaveTimer = null; autoSaveWeight() }, 800)
}

async function autoSaveWeight() {
  const raw = String(maxWeightText.value == null ? '' : maxWeightText.value).trim()
  const v = Number(raw)
  // 清空:不发请求(保留库里的值,下次进来还在);填了才落库
  if (!raw || !(v > 0)) return
  if (Math.abs(v - Number(head.value.最大混料重量 || 0)) < 1e-9) { weightSaved.value = true; return }
  savingWeight.value = true
  try {
    await request.post('/px/mix/weight', {
      工单号: woNo.value, 工单行号: lineNo.value, 最大混料重量: v,
    })
    weightEditing.value = false
    weightSaved.value = true
    if (weightSavedTimer) clearTimeout(weightSavedTimer)
    weightSavedTimer = setTimeout(() => { weightSaved.value = false }, 1500)
    // 重拉:本锅重量 / 本批应投按新上限折算(load 会清提示,所以不写 okText)
    await load()
  } catch (e) {
    errText.value = errMsgOf(e) || tt('最大混料重量没记住,请检查网络后重试')
  } finally {
    savingWeight.value = false
  }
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

// ═══════════ 电子秤(与生产领料的唯一硬件差别) ═══════════

/**
 * 认准「电子秤」那台数采设备(2026-11-19)。
 *
 * <p>`/dc/monitor` 不带 `deviceId` 时后端取的是 `ORDER BY device_type, code` 的第一台设备,
 * 本项目里排最前的不是秤 ⇒ 会一直显示「等待称重」。所以第一次先取全量 devices 找到秤的 id,
 * 之后每次都带 `deviceId` 取它自己的点位。找不到秤就退回默认 payload(与改造前一致)。
 */
const scaleDeviceId = ref(null)

/** 把一份 `/dc/monitor` 载荷换算成本页的实时读数状态 */
function applyReading(payload) {
  const reading = scaleReadingOf(payload)
  if (!reading) return 0
  const chk = checkScaleReading(reading, prevScale.value)
  prevScale.value = reading
  scaleVal.value = reading.value > 0 ? reading.value : 0
  scaleOk.value = chk.ok
  return chk.ok ? chk.value : 0
}

/**
 * 读一次秤,刷新实时读数。
 *
 * <p>页面上**没有手输兜底**(2026-11-19 用户口径):读数取不到就不给确认,
 * 提示去查秤与网关,而不是让人抄一个数进来 —— 那正是过去实际用量写歪的来源。
 */
async function readScale() {
  try {
    if (scaleDeviceId.value == null) {
      const first = (await request.get('/dc/monitor')).data
      const body = first?.data || first
      const id = scaleDeviceIdOf(body)
      // 默认返回的就是秤(或压根没有秤设备):直接用这一份,不白打第二次请求
      if (!id || Number(body?.deviceId) === id) {
        scaleDeviceId.value = id || 0   // 0 = 已确认没有秤,别再每轮重找
        return applyReading(body)
      }
      scaleDeviceId.value = id
    }
    if (!scaleDeviceId.value) return applyReading(null)   // 没有秤设备:保持"等待称重"
    const res = (await request.get('/dc/monitor', { params: { deviceId: scaleDeviceId.value } })).data
    return applyReading(res?.data || res)
  } catch {
    scaleOk.value = false
    return 0
  }
}

/** 1 秒一抓(用户口径「实时抓取电子秤的数据」);稳定判定靠连续两次一致,所以不建议再拉长 */
function startScalePolling() {
  stopScalePolling()
  readScale()
  scaleTimer = setInterval(readScale, 1000)
}

function stopScalePolling() {
  if (scaleTimer) clearInterval(scaleTimer)
  scaleTimer = null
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
.mp-kv > span { width: 76px; flex: none; color: var(--el-text-color-secondary); }
.mp-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.mp-kv > b.ok { color: var(--el-color-success); }
.mp-kv > b i { font-style: normal; color: var(--el-text-color-secondary); }

/* 工艺参数(2026-12-06 图1「配料记录格式要求」):四个手填格,标签在左、控件在右,单指可点 */
.mp-param { display: flex; flex-direction: column; gap: 8px; }
.mp-param-row { display: flex; align-items: center; gap: 8px; }
.mp-param-lab { width: 76px; flex: none; font-size: 13px; color: var(--el-text-color-secondary); }
.mp-param-lab > i { font-style: normal; color: var(--el-color-danger); margin-right: 2px; }
.mp-param-row :deep(.el-date-editor),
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
.mp-scale-hint { font-size: 11px; color: var(--el-text-color-secondary); white-space: nowrap; }

.mp-mat {
  display: flex; align-items: center; gap: 10px;
  margin-top: 10px; padding: 10px; border-radius: 6px; background: var(--el-fill-color-lighter);
}
.mp-mat-main { flex: 1; min-width: 0; }
.mp-mat-name { font-size: 14px; font-weight: 600; }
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
.mp-line-main { flex: 1; min-width: 0; }
.mp-line-name { font-size: 14px; }
/* 明细行的字段对:编码/规格型号/单位各占一行,标签灰、值黑(与生产领料单同一套) */
.mp-line-fields { margin: 4px 0 0; padding: 0; }
.mp-line-fields > div { display: grid; grid-template-columns: 68px 1fr; gap: 6px; line-height: 1.5; }
.mp-line-fields dt { margin: 0; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-line-fields dd { margin: 0; font-size: 12px; color: var(--el-text-color-regular); word-break: break-all; }
.mp-line-qty { flex: none; min-width: 104px; display: grid; gap: 1px; font-size: 14px; font-weight: 600; }
.mp-q-row { display: flex; align-items: baseline; justify-content: flex-end; gap: 4px; line-height: 1.35; }
.mp-q-row > b { font-weight: 600; font-variant-numeric: tabular-nums; }
.mp-q-row.ok > b { color: var(--el-color-success); }
.mp-q-row.zero > b { color: var(--el-text-color-placeholder); }
.mp-q-lab { font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
.mp-line-qty i { font-style: normal; font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
/* 整单 / 剩余 只作参照,不和「本批应投 / 实投」抢视线(2026-12-09 分锅混料) */
.mp-q-scale { margin-top: 2px; font-size: 10px; font-weight: 400; color: var(--el-text-color-placeholder); text-align: right; }

/* ── 分锅混料(2026-12-09)────────────────────────────────────────────────── */
/* 最大混料重量:整行输入框 + 保存按钮(现场戴手套点,别做小) */
.mp-weight { margin-top: 10px; }
.mp-weight :deep(.el-input) { flex: 1; min-width: 0; }
.mp-weight :deep(.el-input__wrapper) { min-height: 44px; }
.mp-weight :deep(.el-input__inner) { font-size: 16px; }
.mp-batch-info {
  display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 8px;
  font-size: 12px; color: var(--el-text-color-secondary);
}
.mp-batch-info b { font-weight: 600; color: var(--el-text-color-regular); font-variant-numeric: tabular-nums; }
/* 自动记住的轻提示(输入即落库;不点保存) */
.mp-weight-state { flex: none; min-width: 40px; font-size: 11px; color: var(--el-color-success); }
.mp-weight-state.busy { color: var(--el-text-color-secondary); }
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
