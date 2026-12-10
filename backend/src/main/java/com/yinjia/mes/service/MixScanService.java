package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 手机扫码 · **扫码混料**的取数与落库服务(2026-11-18,取代已下架的「工单扫码领料」)。
 *
 * <h3>用户口径(原话)</h3>
 * 「把 wms 管理-条码管理里面的扫码领料和扫码领料记录和工单扫码领料删除。然后在手机扫码里面加一个
 *  扫码混料的面版。逻辑:扫工单码,带出一级BOM(就是物料清单,之前生产领料的是组装物料清单),
 *  逐项扫物料码,自动获取电子秤的数量(我们系统已经有了(之前的工单扫码领料读的就是这个的数据)),
 *  提交保存一笔,全部扫完,整单保存。保存后自动打印,并且保留单据,重新扫码后进入可以补打印。」
 *
 * <h3>作业链路(2026-11-18 第四轮:两页结构 + 「解锁 → 确认」,与「生产领料」同一套)</h3>
 *
 * <p>用户原话:「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,
 * 解锁对应的物料码,然后根据连接电子秤的取数,点击确认。再扫其他的物料解锁,根据电子秤再确认。
 * 全部物料确认完毕后,才可以提交。」</p>
 *
 * <ol>
 *   <li><b>列表页</b>({@code MobileMixScan.vue})=「生产领料」列表页同款:查询 + 扫码定位 +
 *       「未完成 / 已完成」两组 —— {@link #openDocs} = 已确认过料、还没整单提交的工单行;
 *       {@link #docsOf} = 已保存的混料单;</li>
 *   <li><b>明细页</b>({@code MobileMixDoc.vue})=「生产领料单」同款:{@link #taskOf} 一次取齐
 *       抬头 + 明细(混料物料清单的应投 / 已确认实投);扫物料码 → {@link #scanMaterial}
 *       <b>只解锁不落库</b> → 读电子秤 → 点「确认」→ {@link #saveScan} 写入该行;</li>
 *   <li><b>全部物料确认完毕才可提交</b>:{@link #saveDoc} 会再按混料物料清单校一遍,
 *       缺项直接拒绝(界面上的按钮同样置灰)。</li>
 * </ol>
 *
 * <p>与上一版(单页:扫工单→清单→逐笔保存→整单保存)的差别只有两处:① 拆成列表/明细两页;
 * ② 扫物料码变成「解锁」,数量由电子秤填进数量框、点「确认」才落库。
 * 「写入」的语义也与生产领料对齐:**覆盖**——同一物料再确认一次以最后一次秤值为准
 * (上一版是累加,现场重复确认会把实际用量记成两倍)。</p>
 *
 * <h3>为什么落 {@code wo_mixing_list}(混料记录)而不是新开单据表</h3>
 * 那张表就是「混料时通过电子称自动获取的实际用量」的载体(服务器原话的表注释),
 * 现役只读面板「生产过程 → 混料记录」({@code WO_MIXING_LIST})直连它 ——
 * 扫完保存的记录现场立刻能在电脑端查到,不必再造一份数据、也不必补第二套面板/权限/译名。
 * 字段口径与老系统那 8 行完全同构:{@code 单据编号(PL…)/工单号/工单行号/序号/物料编号/物料名称/
 * 计划用量/实际用量/标记(N 保存前 / Y 保存后)/asp_print(打印次数)}。
 *
 * <h3>取料表(2026-11-18 改口径:读《混料物料清单》)</h3>
 * 生产领料读《组装物料清单》({@code bs_asm_bom},组装件:炭棒/垫片…);
 * 混料投的是**炭粉/活性炭**这类原料 ⇒ 读《混料物料清单》({@code bs_mix_bom},面板 {@code MIX_BOM})。
 *
 * <p>🔴 2026-11-18 用户口径:「扫码混料也是一样,扫工单码查询对应的物料清单,带出需要称重的物料,
 * 带入的bom从物料清单改为混料物料清单。」—— 上一版读的是遗留表 {@code mate}(面板 WLBOM《物料清单》),
 * 实测正式库 0 行 ⇒ 扫工单永远带不出料。现改由 {@link MixBomService} 统一取数(定位键 = 产品编号,
 * 一个产品只有一张清单;单支含量g 按存货单位换算成单件用量),与「生成工单领料 → 混料领料单」同源,
 * 一套配方不再维护两处。
 *
 * <p>只读取数之外的写操作都限定在本服务内做参数校验与行级过滤(不接通用面板引擎:
 * {@code wo_mixing_list} 是报表型 flat 表,没有 yj_panel 的单据头/审批链)。
 */
@Service
public class MixScanService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(MixScanService.class);

    /** 混料单号前缀(与老系统 {@code PL2610210002} 同段位:PL + yyMMdd + 4 位流水) */
    private static final String DOC_PREFIX = "PL";
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyMMdd");
    /**
     * 配料批次号:年月日 + 2 位当日流水({@code 2026120901})。
     *
     * <p>2026-12-09 用户口径:「修改当前的配料记录的配料批次号为年月日期+编号…当物料批次出现
     * 不同物料批次的情况下就需要增加对应的尾数编号;物料批次相同的时候就不再增加这个配料批次号」。
     * 口径确认:一锅首个物料批次用 {@code 2026120901},出现第二个物料批次后用 {@code 2026120902}
     * (末两位 +1)⇒ **一批一个号、换批就 +1**(一批 = 一张混料单 = 一条混料记录)。
     */
    private static final DateTimeFormatter BATCH_DAY_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");
    /** 分批混料:本批投料合计的最小值(小于它的"一锅"没有意义,按没填处理) */
    private static final double MIN_BATCH_KG = 1e-4;
    /** 逐笔保存 = 保存前;整单保存后置 Y(表注释口径:保存前=N,保存后=Y) */
    private static final String MARK_DRAFT = "N";
    private static final String MARK_SAVED = "Y";

    private final JdbcTemplate jdbc;
    /**
     * 混料物料清单取数(2026-11-18 收口):扫码混料与「生成工单领料 → 混料领料单」共用同一份
     * {@code bs_mix_bom} 取数/单位换算,避免两端各读一张表导致"扫码能带出料、领料单却是另一套"。
     */
    private final MixBomService mixBom;

    public MixScanService(JdbcTemplate jdbc, MixBomService mixBom) {
        this.jdbc = jdbc;
        this.mixBom = mixBom;
    }

    // ═══════════════════════ 取数:工单行 + 混料物料清单 ═══════════════════════

    /**
     * 按工单号(+可选行号)取工单行。
     *
     * @param orderNo 工单号({@code plang.pl_no})
     * @param lineNo  工单行号({@code plang.pl_xc});&lt;=0 = 整单全部行
     * @return 每行含 行id/工单号/工单行号/产品编码/产品名称/生产线/排产数量/批号
     */
    public List<Map<String, Object>> workOrderLines(String orderNo, int lineNo) {
        String no = trim(orderNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供工单号");
        StringBuilder sql = new StringBuilder(
                "SELECT id, pl_no, pl_xc, dm, mc, scx, pl_sl, lot_no, od_no, pl_date"
                        + " FROM dbo.plang WHERE pl_no = ? AND ISNULL(asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        args.add(no);
        if (lineNo > 0) {
            sql.append(" AND pl_xc = ?");
            args.add(lineNo);
        }
        sql.append(" ORDER BY pl_xc");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", longOf(r.get("id")));
            v.put("工单号", trim(r.get("pl_no")));
            v.put("工单行号", intOf(r.get("pl_xc")));
            v.put("产品编码", trim(r.get("dm")));
            v.put("产品名称", trim(r.get("mc")));
            v.put("生产线", trim(r.get("scx")));
            v.put("排产数量", dbl(r.get("pl_sl")));
            v.put("批号", trim(r.get("lot_no")));
            v.put("销售订单号", trim(r.get("od_no")));
            out.add(v);
        }
        return out;
    }

    /**
     * 按产品编码取**混料物料清单**(面板 {@code MIX_BOM} 的底表 {@code bs_mix_bom})。
     *
     * <p>🔴 2026-11-18 用户口径:「带入的bom从物料清单改为混料物料清单」—— 上一版读遗留表
     * {@code mate}(面板 WLBOM《物料清单》),正式库实测 0 行,扫工单永远带不出料。现在改读
     * 《混料物料清单》(数据来自已归档的烧结工艺清单/X烧结工艺清单),与「生成工单领料 → 混料领料单」
     * **同源**(都走 {@link MixBomService})。
     *
     * <p>没有维护清单时**返回空列表**而不是抛错:页面据此提示
     * 「该产品在「混料物料清单」里还没有维护用料,请先归档烧结工艺清单或到 数据建模 → 物料及价格 →
     * 混料物料清单 维护」,静默显示空清单会让人以为是系统坏了。
     *
     * @param productCode 产品编码(工单产品 / 半成品编码皆可,候选归一在 {@link MixBomService} 内)
     */
    public List<Map<String, Object>> bomOf(String productCode) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> b : bomRowsOf(productCode)) {
            Map<String, Object> v = new LinkedHashMap<>();
            // 老键名保持原样(既有客户端/打印链路认这套键);新代码一律用 {@link #bomRowsOf} 的新键
            v.put("子件代码", b.get("物料编号"));
            v.put("子件名称", b.get("物料名称"));
            v.put("规格型号", b.get("规格型号"));
            v.put("子件单位", b.get("单位"));
            v.put("标准用量", b.get("标准用量"));
            v.put("损耗量", b.get("损耗量"));
            v.put("备注", b.get("备注"));
            out.add(v);
        }
        return out;
    }

    /**
     * 混料物料清单的**归一化行**(内部统一键,明细页/扫料解锁/整单校验共用一份取数)。
     *
     * <p>行结构由 {@link MixBomService#rowsOf(String)} 给出,与领料端同口径:
     * {@code 标准用量} = 单支含量g 按存货计量单位换算后的**单件用量**,{@code 损耗量} = 0
     * (混料清单没有损耗列)。同一物料多行只认第一行、不累加。
     *
     * @param productCode 产品编码(候选归一在 {@link MixBomService} 内,支持 {@code **TB} / {@code -tb} 写法)
     * @return [{物料编号, 物料名称, 规格型号, 单位, 标准用量, 损耗量, 备注, 单支含量g, 添加比例, 设计添加量}]
     */
    public List<Map<String, Object>> bomRowsOf(String productCode) {
        return mixBom.rowsOf(productCode);
    }

    /**
     * 按混料物料清单 + 排产数量算出**应投料量**:单件用量 × 排产数量 + 损耗量(与界面/纸面同一口径)。
     *
     * <p>2026-12-08 起 {@code 标准用量} 已包含清单表头的「超额数量%」
     * ({@code 单支含量g × (1+超额%/100)} 再按存货单位换算) ⇒ 本方法**不再乘**余量,
     * 否则会乘两遍。订单数量 = {@code plang.pl_sl}(混料领料端还会再乘半成品的单件用量)。
     *
     * @param standard 单件用量({@code MixBomService} 归一行:单支需求g 已按存货单位换算)
     * @param loss     损耗量(混料清单没有损耗列 ⇒ 0)
     * @param planQty  排产数量({@code plang.pl_sl})
     * @return 应投量(4 位小数)
     */
    private static double requiredOf(double standard, double loss, double planQty) {
        return round4(standard * planQty + loss).doubleValue();
    }

    // ═══════════════════ 分锅混料(2026-12-09):最大混料重量 / 本批应投 ═══════════════════

    /**
     * 一个工单行**当前这一锅**的应投口径(整单 / 已混 / 剩余 / 本批)。
     *
     * @param required   整单应投(混料物料清单 × 排产数量,零件单位)
     * @param done       已投(已提交单据的**实投**合计,按物料 —— 2026-12-10 口径,见 {@link #DONE_QTY_SQL})
     * @param remain     剩余应投(= required − done,不小于 0)
     * @param batchNeed  本批应投(= remain × 本批混料重量 ÷ 剩余合计)
     * @param units      物料计量单位(kg/g/t;用于把不同单位的剩余量折成 kg 再加总)
     * @param requiredKg 整单应投折 kg 合计
     * @param doneKg     已混合计(kg)
     * @param remainKg   剩余合计(kg)
     * @param maxWeight  工单行填的「最大混料重量」(0 = 没填)
     * @param batchKg    本批混料重量 = min(maxWeight, remainKg);没填就是一锅混完
     * @param batches    这一工单行已经混了几锅(已提交单据数)
     */
    private record BatchPlan(Map<String, Double> required, Map<String, Double> done, Map<String, Double> remain,
                             Map<String, Double> batchNeed, Map<String, String> units,
                             double requiredKg, double doneKg, double remainKg,
                             double maxWeight, double batchKg, int batches) {
    }

    /**
     * 「已投」的取数口径:**前面各锅实际投进去的量**(电子秤实投),不是计划量。
     *
     * <p>2026-12-10 用户口径(原话):「这个计算的剩余投料重量是根据当前的最大投料重量来的,
     * 但是实际投的重量会存在些许偏差值,这个剩余应投合计重量需要实现是按照前面实际投的重量计算,
     * 而不是填写的理论当前锅数最大投料重量计算。」
     * ⇒ 计划 100kg 一锅、秤上实际投了 110.13kg,后面每一锅的剩余都必须按 110.13kg 扣;
     * 仍按计划量扣的话剩余会一直偏大,越到后面越对不上(实测:整单 401.135kg、已投计划 100kg、
     * 实投 110.13kg ⇒ 剩余应是 291.005kg,不是 301.135kg)。
     *
     * <p>取 {@code 实际用量}(电子秤读数);该行为空/0 的老数据退回 {@code 计划用量}
     * (改造前的老单可能只写了应投)—— 否则历史单会被当成"没投过",剩余又变回整单。
     * 只算**已提交**的行({@code 标记='Y'} 且已有单据编号):草稿行是本锅正在投的,不算已投。
     */
    static final String DONE_QTY_SQL =
            "SELECT ISNULL(物料编号,N'') AS code,"
            + " SUM(CASE WHEN ISNULL(实际用量,0) > 0 THEN 实际用量 ELSE ISNULL(计划用量,0) END) AS q"
            + " FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ?"
            + "   AND ISNULL(asp_cancel,'N') <> 'Y'"
            + "   AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
            + " GROUP BY 物料编号";

    /**
     * 算这一锅能混多少、每种料该投多少。
     *
     * <p>用户口径(2026-12-09):「需要填写最大混料重量,然后根据这个混料重量计算这一次混料需要的物料重量」
     * + 口径确认「按投料总重换算」⇒
     * <pre>
     *   已投(物料)      = 前面各锅的**实际用量**合计(2026-12-10 口径;老数据无实投才退回计划用量)
     *   剩余应投(物料)  = max(0, 整单应投 − 已投)
     *   本批混料重量 W  = min(最大混料重量, 剩余应投合计kg)      (没填最大重量 ⇒ W = 剩余合计)
     *   本批每种料应投 = 剩余应投 × (W ÷ 剩余应投合计kg)
     * </pre>
     * 剩余量按**单位折 kg 后**加总:各物料计量单位可能不同(kg / g / t),
     * 直接加原始数字会把 30000(g) 和 181(kg) 加成一个没有意义的数。
     * 已投量取**已提交单据的实投**(草稿行是还没混完的账,不算)。
     */
    private BatchPlan batchPlanOf(String woNo, int lineNo, double maxWeight) {
        String wo = trim(woNo);
        Map<String, Double> required = new LinkedHashMap<>();
        Map<String, String> units = new LinkedHashMap<>();
        if (!wo.isEmpty()) {
            Map<String, Object> row = tail(workOrderLines(wo, lineNo));
            if (row != null) {
                double planQty = dbl(row.get("排产数量"));
                for (Map<String, Object> b : bomRowsOf(trim(row.get("产品编码")))) {
                    String code = trim(b.get("物料编号"));
                    if (code.isEmpty() || required.containsKey(code)) continue;
                    required.put(code, requiredOf(dbl(b.get("标准用量")), dbl(b.get("损耗量")), planQty));
                    units.put(code, trim(b.get("单位")));
                }
            }
        }
        Map<String, Double> done = new LinkedHashMap<>();
        if (!wo.isEmpty()) {
            try {
                for (Map<String, Object> d : jdbc.queryForList(DONE_QTY_SQL, wo, lineNo, MARK_SAVED)) {
                    String code = trim(d.get("code"));
                    if (!code.isEmpty()) done.put(code, dbl(d.get("q")));
                }
            } catch (Exception e) {
                log.warn("混料已投量取数失败(按 0 处理) 工单={} 行={} 原因={}", wo, lineNo, e.getMessage());
            }
        }
        return computePlan(required, units, done, maxWeight, batchCountOf(wo, lineNo));
    }

    /**
     * 分锅口径的**纯计算**(取数在 {@link #batchPlanOf})。
     *
     * <p>单独拆出来是为了能脱离数据库做规则级验证(见
     * {@code tools/archive/_mix-actual-remain-20261210/}) —— 这里决定"剩余按实投扣"的核心算术,
     * 与 SQL 取数分开后,算术本身可被逐条断言。
     *
     * @param required  整单应投(物料 → 数量,零件单位)
     * @param units     物料计量单位(kg/g/t;认不出的按原值)
     * @param done      已投(物料 → 前面各锅**实投**合计,零件单位)
     * @param maxWeight 页面上的最大混料重量(0 = 没填)
     * @param batches   这一工单行已经提交了几锅
     */
    static BatchPlan computePlan(Map<String, Double> required, Map<String, String> units,
                                 Map<String, Double> done, double maxWeight, int batches) {
        Map<String, Double> remain = new LinkedHashMap<>();
        Map<String, Double> need = new LinkedHashMap<>();
        double requiredKg = 0;
        double doneKg = 0;
        double remainKg = 0;
        for (Map.Entry<String, Double> e : required.entrySet()) {
            String code = e.getKey();
            double r = Math.max(round4(e.getValue()).doubleValue() - done.getOrDefault(code, 0d), 0d);
            remain.put(code, round4(r).doubleValue());
            requiredKg += kgOf(e.getValue(), units.get(code));
            doneKg += kgOf(done.getOrDefault(code, 0d), units.get(code));
            remainKg += kgOf(r, units.get(code));
        }
        requiredKg = round4(requiredKg).doubleValue();
        doneKg = round4(doneKg).doubleValue();
        remainKg = round4(remainKg).doubleValue();
        double batchKg = remainKg <= MIN_BATCH_KG ? 0d
                : (maxWeight > MIN_BATCH_KG ? Math.min(maxWeight, remainKg) : remainKg);
        if (remainKg > MIN_BATCH_KG) {
            for (Map.Entry<String, Double> e : remain.entrySet()) {
                need.put(e.getKey(), round4(e.getValue() * batchKg / remainKg).doubleValue());
            }
        }
        return new BatchPlan(required, done, remain, need, units, requiredKg, doneKg, remainKg,
                maxWeight, round4(batchKg).doubleValue(), batches);
    }

    /**
     * 数量 + 计量单位 → kg(用于把不同单位的料加总成"这一锅多重")。
     *
     * <p>认不出重量单位(支 / 个 / 袋…)时按原值参与:宁可比例有一点点偏,
     * 也不能让整批应投算不出来、现场投不了料。
     */
    private static double kgOf(double amount, String unit) {
        String u = trim(unit).toLowerCase(java.util.Locale.ROOT);
        if (u.isEmpty() || u.equals("kg") || u.contains("千克") || u.contains("公斤")) return amount;
        if (u.contains("吨") || u.equals("t")) return amount * 1000d;
        if (u.contains("毫克") || u.equals("mg")) return amount / 1_000_000d;
        if (u.equals("g") || u.contains("克")) return amount / 1000d;
        return amount;
    }

    // 2026-12-09 口径修正:最大混料重量**不写库**、也不存 plang ——
    // 它只是手机页面的输入值,每次 task / scanMaterial / save 随请求带上来(见各方法的 maxWeight 参数),
    // 服务端按它现算本锅应投;刷新/换单后页面自己就没了(用户口径「只需要在页面内缓存」)。

    /**
     * 这一锅该用哪个配料批次号(2026-12-09 口径,含「同一天」补充)。
     *
     * <p>用户口径:「物料批次完全一样就一直用同一个配料批次号,只变换这个混料记录序号」+
     * 「当这个投料的物料批次无变化,**且当前日期不变化**,这个批次号就不改变」。
     * ⇒ 号的身份是**物料批次组合 + 当天**:
     * <ul>
     *   <li>本锅每行 (物料编号, 物料批次) 的集合与**上一锅**(同工单行最近一张已提交单)完全一样,
     *       且上一锅的号就是**今天**取的号 ⇒ 沿用上一锅的配料批次号,
     *       只把「混料批次」(第几锅/记录序号)+1;</li>
     *   <li>集合不同,或上一锅是**昨天/更早**的号(跨天)⇒ 取下一个号
     *       ({@link #nextBatchNo(LocalDate)})。</li>
     * </ul>
     * 比较用排序后的 `物料编号|物料批次` 串,行序/重复不影响判断。
     *
     * <p>为什么跨天也必须换号:号里带 {@code yyyyMMdd},沿用昨天的号会把今天这一锅记成昨天的批次;
     * 历史回填成 {@code PL…} 的行不是纯数字号,同样不沿用(见 {@link #reusableSameDay})。
     */
    private String batchNoFor(String woNo, int lineNo, List<Map<String, Object>> draft) {
        LocalDate today = LocalDate.now();
        if (!batchCols()) return nextBatchNo(today);
        String sig = batchSignature(draft);
        try {
            String lastDoc = first(jdbc.queryForList(
                    "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                            + " AND 标记 = ? AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                            + " ORDER BY id DESC", String.class, woNo, lineNo, MARK_SAVED));
            if (lastDoc != null && !lastDoc.trim().isEmpty()) {
                List<Map<String, Object>> prev = jdbc.queryForList(
                        "SELECT ISNULL(物料编号,N'') AS 物料编号, ISNULL(物料批次,N'') AS 物料批次"
                                + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND 标记 = ?"
                                + " AND ISNULL(asp_cancel,'N') <> 'Y'", lastDoc.trim(), MARK_SAVED);
                if (sig.equals(batchSignature(prev))) {
                    String no = first(jdbc.queryForList(
                            "SELECT TOP 1 配料批次号 FROM dbo.wo_mixing_list WHERE 单据编号 = ?",
                            String.class, lastDoc.trim()));
                    if (reusableSameDay(no, today)) {
                        log.info("[扫码混料] 物料批次与上一锅一致且是今天的号,沿用配料批次号 {} 工单={} 行={}",
                                no.trim(), woNo, lineNo);
                        return no.trim();
                    }
                    log.info("[扫码混料] 物料批次与上一锅一致,但上一锅的号 {} 不是今天的(跨天/历史号),取新号 工单={} 行={}",
                            trim(no), woNo, lineNo);
                }
            }
        } catch (Exception e) {
            log.warn("配料批次号沿用判断失败(本次取新号) 工单={} 行={} 原因={}", woNo, lineNo, e.getMessage());
        }
        return nextBatchNo(today);
    }

    /**
     * 上一锅的配料批次号能否在本锅沿用:**必须是今天取的号**({@code yyyyMMdd} + 流水)。
     *
     * <p>2026-12-09 补充口径:「当这个投料的物料批次无变化,且当前日期不变化,这个批次号就不改变」
     * ⇒ 跨天即使物料批次完全一样也要换号,否则今天这一锅会顶着昨天的日期号。
     * 纯数字校验顺带挡住历史单回填的 {@code PL…}(正式库当前没有混料记录,这是兜底)。
     *
     * @param batchNo 上一锅的配料批次号
     * @param today   当前日期(服务端)
     * @return true = 可以沿用
     */
    private static boolean reusableSameDay(String batchNo, LocalDate today) {
        String v = trim(batchNo);
        if (v.length() < 10) return false; // yyyyMMdd + 至少 2 位流水
        for (int i = 0; i < v.length(); i++) {
            if (!Character.isDigit(v.charAt(i))) return false;
        }
        return v.startsWith(today.format(BATCH_DAY_FMT));
    }

    /** 一锅的「物料批次组合」指纹:排序去重后的 `物料编号|物料批次` 串 */
    private static String batchSignature(List<Map<String, Object>> rows) {
        java.util.TreeSet<String> set = new java.util.TreeSet<>();
        for (Map<String, Object> r : rows) {
            String code = trim(r.get("物料编号"));
            if (code.isEmpty()) continue;
            set.add(code + "|" + trim(r.get("物料批次")));
        }
        return String.join(";", set);
    }

    /** 这一工单行**上一锅**的配料批次号(没有/缺列给空串);下一锅是否沿用取决于扫到的物料批次 */
    private String lastBatchNoOf(String woNo, int lineNo) {
        String wo = trim(woNo);
        if (wo.isEmpty() || !batchCols()) return "";
        try {
            String no = first(jdbc.queryForList(
                    "SELECT TOP 1 配料批次号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                            + " AND 标记 = ? AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                            + " ORDER BY id DESC", String.class, wo, lineNo, MARK_SAVED));
            return no == null ? "" : no.trim();
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * 取一个配料批次号:{@code yyyyMMdd} + 当日流水。
     *
     * <p>流水**至少 2 位**,超过 99 自动变 3 位、再往上继续加位({@code %02d} 只是最小宽度)。
     * 计数必须把 3 位及以上的号也算进来:旧写法按 {@code LEN=10} + {@code RIGHT(…,2)} 只认 2 位,
     * 第 100 锅生成 {@code 20261209100} 后不在统计范围,下一锅仍算出 100(重号)。
     * 现在按「前缀 = 今天 + 第 9 位起转 int」取最大值,位数随流水自然增加。
     *
     * @param today 当前日期(与 {@link #batchNoFor} 用同一个,避免跨零点时两处日期不一致)
     */
    private String nextBatchNo(LocalDate today) {
        String day = today.format(BATCH_DAY_FMT);
        int max = 0;
        try {
            Integer m = jdbc.queryForObject(
                    "SELECT MAX(TRY_CAST(SUBSTRING(RTRIM(配料批次号), 9, 10) AS int)) FROM dbo.wo_mixing_list"
                            + " WHERE LEN(RTRIM(配料批次号)) >= 10 AND RTRIM(配料批次号) LIKE ?",
                    Integer.class, day + "[0-9]%");
            max = m == null ? 0 : Math.max(m, 0);
        } catch (Exception e) {
            log.warn("配料批次号取当日流水失败(本轮从 01 起) 前缀={} 原因={}", day, e.getMessage());
        }
        int seq = max + 1;
        return day + String.format("%02d", seq);
    }

    /** 这一工单行已提交几锅(= 几张混料单) */
    private int batchCountOf(String woNo, int lineNo) {
        String wo = trim(woNo);
        if (wo.isEmpty()) return 0;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(DISTINCT 单据编号) FROM dbo.wo_mixing_list"
                            + " WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + "   AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''",
                    Integer.class, wo, lineNo, MARK_SAVED);
            return n == null ? 0 : n;
        } catch (Exception e) {
            return 0;
        }
    }

    // ═══════════════════════ 列表页:未完成 / 已完成 ═══════════════════════

    /**
     * **未完成的混料单** = 已经确认过料、还没整单提交的工单行(草稿行标记 {@code N})。
     *
     * <p>与「生产领料」的未完成组同一形态:{@code 工单号 + 工单行号} 就是这张单的身份
     * (混料单号要等提交才生成 —— 见 {@link #saveDoc})。点进明细页后走
     * {@link #taskOf}/{@link #scanMaterial}/{@link #saveScan}。
     *
     * @param keyword 可选:工单号 / 产品编码 / 产品名称 / 物料编号的片段
     * @return [{工单号, 工单行号, 工单行id, 产品编码, 产品名称, 生产线, 排产数量,
     *          已确认项数, 明细数, 应投合计, 实投合计, 开始时间, 更新时间, 操作人, 单据编号:''}]
     */
    public List<Map<String, Object>> openDocs(String keyword) {
        String kw = trim(keyword);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 200 l.工单号, l.工单行号, COUNT(*) AS 已确认项数,"
                        + " SUM(ISNULL(l.计划用量,0)) AS 应投合计, SUM(ISNULL(l.实际用量,0)) AS 实投合计,"
                        + " MIN(l.asp_time1) AS 开始时间, MAX(ISNULL(l.asp_time2,l.asp_time1)) AS 更新时间,"
                        + " MAX(l.asp_user1) AS 操作人, MAX(l.工单行id) AS 工单行id"
                        + " FROM dbo.wo_mixing_list l"
                        + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号"
                        + " WHERE l.标记 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND (l.单据编号 IS NULL OR LTRIM(RTRIM(l.单据编号)) = '')");
        List<Object> args = new ArrayList<>();
        args.add(MARK_DRAFT);
        if (!kw.isEmpty()) {
            sql.append(" AND (l.工单号 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ? OR l.物料编号 LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append(" GROUP BY l.工单号, l.工单行号 ORDER BY MAX(ISNULL(l.asp_time2,l.asp_time1)) DESC");
        List<Map<String, Object>> groups = jdbc.queryForList(sql.toString(), args.toArray());
        // 操作人印**姓名**(2026-12-04 用户口径「配料人要是姓名」;未完成组展示的也是配料的人)
        List<String> makers = new ArrayList<>();
        for (Map<String, Object> g : groups) makers.add(trim(g.get("操作人")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> g : groups) {
            String woNo = trim(g.get("工单号"));
            int woLine = intOf(g.get("工单行号"));
            Map<String, Object> wo = tail(workOrderLines(woNo, woLine));
            String product = wo == null ? "" : trim(wo.get("产品编码"));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("工单号", woNo);
            v.put("工单行号", woLine);
            v.put("工单行id", wo == null ? longOf(g.get("工单行id")) : longOf(wo.get("行id")));
            v.put("产品编码", product);
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            v.put("排产数量", wo == null ? 0d : dbl(wo.get("排产数量")));
            v.put("已确认项数", intOf(g.get("已确认项数")));
            // 明细数 = 混料物料清单行数(提交闸门的分母;清单没维护时为 0,页面据此提示)
            v.put("明细数", bomRowsOf(product).size());
            v.put("应投合计", dbl(g.get("应投合计")));
            v.put("实投合计", dbl(g.get("实投合计")));
            v.put("开始时间", trim(g.get("开始时间")));
            v.put("更新时间", trim(g.get("更新时间")));
            v.put("操作人", nameOf(names, trim(g.get("操作人"))));
            // 还没提交 ⇒ 没有混料单号(与生产领料列表的「未生成」同一写法)
            v.put("单据编号", "");
            out.add(v);
        }
        return out;
    }

    /**
     * **单据明细页的取数**:工单行 + 物料清单(应投)+ 已确认的实投,一次给齐。
     *
     * <p>对应「生产领料单」明细页的 {@code GET /px/mobilePick/doc}:页面拿这一份就能画出
     * 抬头、扫码解锁区与明细,不必再分别拉 BOM 和草稿。
     *
     * @param orderNo 工单号
     * @param lineNo  工单行号
     * @return {工单号, 工单行号, 工单行id, 产品编码, 产品名称, 规格型号, 计量单位, 生产线,
     *          排产数量, 批号, 上次单号, 明细:[{行id, 物料编号, 物料名称, 规格型号, 单位,
     *          应投, 实投, 待投, 物料批次, 已确认}], 进度:{done,total,ok}}
     */
    public Map<String, Object> taskOf(String orderNo, int lineNo, double maxWeight) {
        String woNo = trim(orderNo);
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码或输入工单号");
        Map<String, Object> wo = tail(workOrderLines(woNo, lineNo));
        if (wo == null) {
            throw new IllegalArgumentException(lineNo > 0
                    ? "没有找到工单行 " + woNo + " #" + lineNo
                    : "没有找到工单 " + woNo);
        }
        int useLine = intOf(wo.get("工单行号"));
        String product = trim(wo.get("产品编码"));
        double planQty = dbl(wo.get("排产数量"));

        // 已确认的草稿行(标记 N):**按物料编号汇总实投**(2026-12-09 起同一物料可能按物料批次占多行),
        // 物料批次取最后一次扫到的那个(纸面「物料批次」列显示扫到的批号)
        Map<String, Double> actualOf = new LinkedHashMap<>();
        Map<String, String> batchOf = new LinkedHashMap<>();
        Map<String, Long> rowIdOf = new LinkedHashMap<>();
        for (Map<String, Object> d : draftRows(woNo, useLine)) {
            String code = trim(d.get("物料编号"));
            if (code.isEmpty()) continue;
            actualOf.merge(code, dbl(d.get("实际用量")), Double::sum);
            String batch = trim(d.get("物料批次"));
            if (!batch.isEmpty()) batchOf.put(code, batch);
            rowIdOf.put(code, longOf(d.get("行id")));
        }

        // 分锅口径:整单应投 / 已混 / 剩余 / 本批应投(最大混料重量来自请求,页面内缓存、不落库)
        BatchPlan plan = batchPlanOf(woNo, useLine, maxWeight);

        List<Map<String, Object>> bom = bomRowsOf(product);
        List<Map<String, Object>> lines = new ArrayList<>();
        java.util.Set<String> used = new java.util.HashSet<>();
        double requiredSum = 0;
        for (Map<String, Object> b : bom) {
            String code = trim(b.get("物料编号"));
            double required = requiredOf(dbl(b.get("标准用量")), dbl(b.get("损耗量")), planQty);
            requiredSum += required;
            used.add(code);
            lines.add(lineRow(code, trim(b.get("物料名称")), trim(b.get("规格型号")), trim(b.get("单位")),
                    required,
                    plan.done().getOrDefault(code, 0d),
                    plan.remain().getOrDefault(code, 0d),
                    plan.batchNeed().getOrDefault(code, 0d),
                    actualOf.getOrDefault(code, 0d),
                    batchOf.get(code),
                    rowIdOf.getOrDefault(code, 0L)));
        }
        // 清单后来改过、草稿里还有清单外的料:照样列出来(否则提交时会漏算它)——
        // 它们没有"本批应投"口径,按实际投料量展示,不再拦提交
        for (Map.Entry<String, Double> e : actualOf.entrySet()) {
            if (used.contains(e.getKey())) continue;
            double actual = e.getValue();
            lines.add(lineRow(e.getKey(), e.getKey(), "", "", actual, 0d, 0d, actual, actual,
                    batchOf.get(e.getKey()), rowIdOf.getOrDefault(e.getKey(), 0L)));
        }

        int done = 0;
        for (Map<String, Object> l : lines) {
            if (dbl(l.get("实投")) > 0) done += 1;
        }

        String lastDocNo = first(jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                        + " ORDER BY id DESC", String.class, woNo, useLine, MARK_SAVED));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("工单号", woNo);
        out.put("工单行号", useLine);
        out.put("工单行id", longOf(wo.get("行id")));
        out.put("产品编码", product);
        out.put("产品名称", trim(wo.get("产品名称")));
        out.put("规格型号", specOf(product));
        out.put("计量单位", uomOf(product));
        out.put("生产线", trim(wo.get("生产线")));
        out.put("排产数量", planQty);
        out.put("批号", trim(wo.get("批号")));
        out.put("上次单号", lastDocNo == null ? "" : lastDocNo);
        // 2026-12-06(图1 配料记录格式要求):「配方版本号」扫码生产单后随配方信息带出;
        // 「开始时间」给页面一个初值(= 本单第一笔扫料时间,可手改) —— 提交时前端一并写回。
        out.put("配方版本号", formulaVersionOf(woNo, useLine));
        out.put("开始时间", fmtTs(first(jdbc.queryForList(
                "SELECT MIN(asp_time1) FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                        + " AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                java.sql.Timestamp.class, woNo, useLine, MARK_DRAFT))));
        // 「转速」在页面上是**选项**(2026-12-06 用户口径「填四个:时间、转速…」):
        // 候选取历史已用过的值(同一车间就那几个数),同时允许手输新的 —— 不硬编码一份字典。
        out.put("转速选项", speedOptions());
        // 2026-12-08:超额数量随清单带回(应投已含它;页面可提示「含超额 3%」,不改计算)
        out.put("超额数量", bom.isEmpty() ? "" : trim(bom.get(0).get("超额数量")));
        out.put("应投合计", round4(requiredSum).doubleValue());
        // ↓ 2026-12-09 分锅混料:最大混料重量**只在页面内缓存**(不落库),这里原样回给页面
        out.put("最大混料重量", plan.maxWeight());
        out.put("整单应投合计", plan.requiredKg());
        out.put("已投合计", plan.doneKg());
        out.put("剩余应投合计", plan.remainKg());
        out.put("本批混料重量", plan.batchKg());
        out.put("已混批次", plan.batches());
        // 2026-12-09(口径修正):配料批次号 = **按物料批次组合**的号 ——
        // 上一锅的物料批次完全一样就沿用同一个号,只换「混料记录序号」(第几锅);
        // 物料批次一变才取新号。这里只回**上一锅**的号给页面参考(下一锅是否沿用取决于扫到的批次)。
        out.put("上次配料批次号", lastBatchNoOf(woNo, useLine));
        out.put("明细", lines);
        Map<String, Object> prog = new LinkedHashMap<>();
        prog.put("done", done);
        prog.put("total", lines.size());
        prog.put("ok", !lines.isEmpty() && done == lines.size());
        out.put("进度", prog);
        return out;
    }

    /**
     * 明细页的一行(整单应投 / 已混 / 剩余 / **本批应投** / 本批实投 / 待投)。
     *
     * <p>2026-12-09 起「应投」不再是"整单一次投完"的数字:一锅一锅混时,现场要看的是
     * **这一锅该投多少**(= 本批应投);整单/已混/剩余只作参照。
     */
    private Map<String, Object> lineRow(String code, String name, String spec, String uom,
                                        double required, double done, double remain, double need,
                                        double actual, String batch, long rowId) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("行id", rowId);
        v.put("物料编号", code);
        v.put("物料名称", name);
        v.put("规格型号", spec);
        v.put("单位", uom);
        // 旧键:保留「应投」(整单口径)给既有调用方;新页面一律看「本批应投」
        v.put("应投", round4(required).doubleValue());
        v.put("整单应投", round4(required).doubleValue());
        v.put("已投", round4(done).doubleValue());
        v.put("剩余应投", round4(remain).doubleValue());
        v.put("本批应投", round4(need).doubleValue());
        v.put("实投", round4(actual).doubleValue());
        v.put("待投", round4(need - actual).doubleValue());
        v.put("物料批次", batch == null ? "" : batch);
        // 已确认 = 该行已有实投(>0) —— 与「全部确认完毕才能提交」同一判据
        v.put("已确认", round4(actual).doubleValue() > 0);
        return v;
    }

    /**
     * 扫物料码 → **解锁该项**(2026-11-18 第四轮,对应「生产领料」的 {@code /scanMaterial})。
     *
     * <p>只做校验与取数,**不落库**:物料不在本工单行的《混料物料清单》里就明确拒绝并列出该投哪些料;
     * 命中则回该行的应投/已投/待投与单位,页面据此把数量框解锁(默认填电子秤读数)。
     *
     * @param orderNo   工单号
     * @param lineNo    工单行号
     * @param code      物料编码(物料码 {@code 存货编码|批号} 的前半段)
     * @param maxWeight 页面上的最大混料重量(kg;0 = 没填)—— 只用于现算本批应投,不落库
     * @return {物料编号, 物料名称, 规格型号, 单位, 应投, 实投, 待投, 物料批次, 行id, 排产数量}
     */
    public Map<String, Object> scanMaterial(String orderNo, int lineNo, String code, double maxWeight) {
        String woNo = trim(orderNo);
        String matCode = trim(code);
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码");
        if (matCode.isEmpty()) throw new IllegalArgumentException("请先扫描或输入物料编码");
        Map<String, Object> task = taskOf(woNo, lineNo, maxWeight);
        int useLine = intOf(task.get("工单行号"));
        double planQty = dbl(task.get("排产数量"));
        String product = trim(task.get("产品编码"));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lines = (List<Map<String, Object>>) task.get("明细");
        Map<String, Object> hit = null;
        for (Map<String, Object> l : lines) {
            if (matCode.equals(trim(l.get("物料编号")))) { hit = l; break; }
        }
        if (hit == null) {
            // 说清"本来该投什么",现场好判断是扫错料还是清单没维护
            StringBuilder names = new StringBuilder();
            for (Map<String, Object> l : lines) {
                if (names.length() > 0) names.append("、");
                names.append(trim(l.get("物料编号")));
            }
            throw new IllegalArgumentException("该物料不在本工单行的混料物料清单里:" + matCode
                    + (names.length() == 0
                        ? "(该产品在《混料物料清单》里还没有维护用料,请先归档烧结工艺清单/X烧结工艺清单,"
                            + "或到 数据建模 → 物料及价格 → 混料物料清单 维护)"
                        : "(本单应投:" + names + ")"));
        }
        Map<String, Object> out = new LinkedHashMap<>(hit);
        out.put("工单号", woNo);
        out.put("工单行号", useLine);
        out.put("产品编码", product);
        out.put("排产数量", planQty);
        out.put("应投合计", dbl(task.get("应投合计")));
        // 2026-12-09 分锅混料:解锁时就把「这一锅该投多少」与整单/剩余一起给页面,
        // 页面不再用"整单应投"当本批目标(否则第一锅就会把整张工单的料都称进去)
        out.put("本批混料重量", dbl(task.get("本批混料重量")));
        out.put("剩余应投合计", dbl(task.get("剩余应投合计")));
        out.put("已混批次", intOf(task.get("已混批次")));
        double remain = dbl(task.get("剩余应投合计"));
        if (remain <= MIN_BATCH_KG) {
            throw new IllegalStateException("本工单行已经混完了(剩余应投为 0):"
                    + "要再配一锅请先核对《混料物料清单》或已混数量");
        }
        return out;
    }

    /** 产品的主物料规格型号(抬头用:取物料清单第一行的规格;取不到就空) */
    private String specOf(String product) {
        List<Map<String, Object>> bom = bomRowsOf(product);
        return bom.isEmpty() ? "" : trim(bom.get(0).get("规格型号"));
    }

    /** 产品的主物料计量单位(抬头用:取物料清单第一行的单位;取不到就空) */
    private String uomOf(String product) {
        List<Map<String, Object>> bom = bomRowsOf(product);
        return bom.isEmpty() ? "" : trim(bom.get(0).get("单位"));
    }

    /** 取列表的最后一条(整单码扫进来时 workOrderLines 可能回多行,默认取最后一行=行号最大) */
    private static Map<String, Object> tail(List<Map<String, Object>> list) {
        return list == null || list.isEmpty() ? null : list.get(list.size() - 1);
    }

    // ═══════════════════════ 确认一笔(写入,标记 N) ═══════════════════════

    /**
     * **确认一笔**:把「扫到的物料 + 电子秤读数」**写入**该物料那一行混料记录。
     *
     * <p>🔴 2026-11-19 口径:实投量**只认电子秤**(页面已无手输入口,见 MobileMixDoc.vue
     * 的 {@code liveQty} / {@code canConfirm}) ⇒ 这里只有"没读到稳定秤值"一种失败,
     * 提示也说清是秤的问题,不再引导人抄一个数进来。
     *
     * <p>🔴 2026-11-18 第四轮改口径(与「生产领料」的 {@code setQty} 完全对齐):
     * <b>覆盖写入</b>,不再累加。上一版同一物料重复扫就相加,现场"扫一次看一眼再确认一次"
     * 会把实际用量记成两倍;现在同一物料再确认一次 = 以最后一次秤值为准
     * (要改回来就重扫该物料再确认,界面上还有「撤回本项」)。
     *
     * <p>2026-12-09 口径:同一「工单行 + 物料」一锅只保留**一个物料批次**的一行;扫到第二个批次
     * 直接拒绝,要求先把本锅投完提交、再为另一个批次开新锅(一张混料单只有一个配料批次号)。
     * 同批次再次确认仍是覆盖写入(不累加),这样明细页/纸面/混料记录都是一料一批次一行。
     *
     * @param body {工单号, 工单行id?, 工单行号?, 产品编码?, 产品名称?, 物料编号, 物料名称?,
     *             物料批次?, 计划用量?, 实际用量, 单位?, 秤值?, 秤设备?, 秤时间?}
     * @param user 登录账号(记 asp_user1 / asp_user2)
     * @return {行id, 序号, 单据编号(仍为空直到提交), 实际用量, 操作人}
     */
    @Transactional
    public Map<String, Object> saveScan(Map<String, Object> body, String user) {
        String woNo = trim(body.get("工单号"));
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码");
        int woLine = intOf(body.get("工单行号"));
        String materialCode = trim(body.get("物料编号"));
        if (materialCode.isEmpty()) throw new IllegalArgumentException("请先扫物料码");
        BigDecimal qty = round4(body.get("实际用量"));
        if (qty.signum() <= 0) throw new IllegalArgumentException(
                "实际用量要大于 0:请确认电子秤已连接并有稳定读数(页面不支持手动填写数量)");
        String batch = trim(body.get("物料批次"));

        // 2026-12-09 口径:同一物料**一锅只能有一个物料批次**;批次不同必须分开编号(两张混料单)。
        // 一张混料单只有一个「配料批次号」,一锅两批次时号没法跟着批次变 ⇒ 扫第二个批次直接拦,
        // 让现场先把本锅投完提交,再为另一个批次开新锅;两个号都会进混料记录。
        List<Map<String, Object>> sameMaterial = jdbc.queryForList(
                "SELECT id, 实际用量, ISNULL(物料批次,'') AS 物料批次 FROM dbo.wo_mixing_list"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND 物料编号 = ? AND 标记 = ?"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC",
                woNo, woLine, materialCode, MARK_DRAFT);
        String conflict = batchConflict(materialCode, sameMaterial, batch);
        if (!conflict.isEmpty()) {
            throw new IllegalStateException("同一物料本锅只能有一个物料批次:" + conflict
                    + "。批次不同必须分开编号 —— 请先把本锅的料投完并提交,再为另一个批次开新锅扫描;"
                    + "如果只是扫错批次,请先在明细里撤回该物料的已投行,再重扫正确的批次");
        }
        Map<String, Object> exists = sameMaterial.isEmpty() ? null : sameMaterial.get(0);

        if (exists != null) {
            long id = longOf(exists.get("id"));
            // 同批次再次确认 = 覆盖(不累加);本次码里没带批号 ⇒ 保留原来的,别把已扫到的批次清空
            jdbc.update("UPDATE dbo.wo_mixing_list SET 实际用量 = ?, 计划用量 = 0, 物料名称 = ?,"
                            + " 物料批次 = COALESCE(NULLIF(?, ''), 物料批次),"
                            + " asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                    qty, nonEmptyOr(trim(body.get("物料名称")), materialCode), batch, user, id);
            return rowResult(id, woNo, woLine, materialCode, qty, user);
        }

        int seq = 1 + nullToInt(jdbc.queryForObject(
                "SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ?"
                        + " AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, woNo, woLine, MARK_DRAFT));

        // 单支物料含量/配料比/设计添加量 本版不写(官方口径走混料物料清单,不挂成型配方)
        // 计划用量先写 0:2026-12-09 起按「本批应投」在提交时统一分配
        jdbc.update("INSERT INTO dbo.wo_mixing_list ("
                        + "工单号, 工单行id, 工单行号, 序号, 物料编号, 物料名称, 计划用量, 实际用量, 物料批次, 标记,"
                        + "asp_user1, asp_time1, asp_cancel) VALUES (?,?,?,?,?,?,?,?,?,?,?,GETDATE(),'N')",
                woNo, longOrNull(body.get("工单行id")), woLine, String.format("%d", seq),
                materialCode, nonEmptyOr(trim(body.get("物料名称")), materialCode),
                0, qty, batch, MARK_DRAFT, user);
        Long id = jdbc.queryForObject("SELECT MAX(id) FROM dbo.wo_mixing_list WHERE 工单号 = ? AND 工单行号 = ?"
                + " AND 物料编号 = ? AND 标记 = ? AND ISNULL(物料批次,'') = ?", Long.class,
                woNo, woLine, materialCode, MARK_DRAFT, batch);
        return rowResult(id == null ? 0 : id, woNo, woLine, materialCode, qty, user);
    }

    /** 空串用兜底值(物料名称为空时用编码,纸面才不会印出空名字) */
    private static String nonEmptyOr(String v, String fallback) {
        return v == null || v.trim().isEmpty() ? fallback : v;
    }

    /**
     * 同一物料在本锅是否已有冲突批次(2026-12-09 口径:一锅一个物料批次,批次不同必须分锅编号)。
     *
     * <p>为什么不允许一锅两批次:一张混料单只有一个「配料批次号」,而用户口径是
     * 「物料批次一变,混料批次号就要变」——一锅两批次时这个号没法跟着行变。拆成两张单
     * (先提交本锅、再为另一个批次开新锅)后,两个批次各有一个号,且都会进混料记录。
     *
     * @param materialCode 物料编号
     * @param sameMaterial 本工单行、本物料、未提交({@code 标记=N})的行
     * @param newBatch     本次扫到的物料批次(可空)
     * @return 空串 = 可以继续;非空 = 冲突说明
     */
    private static String batchConflict(String materialCode, List<Map<String, Object>> sameMaterial, String newBatch) {
        if (sameMaterial.size() > 1) {
            java.util.TreeSet<String> batches = new java.util.TreeSet<>();
            for (Map<String, Object> r : sameMaterial) {
                String b = trim(r.get("物料批次"));
                batches.add(b.isEmpty() ? "(未带批号)" : b);
            }
            return materialCode + " 在本锅已有多条批次记录(" + String.join(" / ", batches) + ")";
        }
        if (sameMaterial.isEmpty()) return "";
        String old = trim(sameMaterial.get(0).get("物料批次"));
        String now = trim(newBatch);
        if (!old.isEmpty() && !now.isEmpty() && !old.equals(now)) {
            return materialCode + " 已投批次 " + old + ",本次扫到 " + now;
        }
        return "";
    }

    /**
     * 本锅草稿里是否有同一物料占了多条批次行(提交前的兜底闸门,防旧草稿绕过扫码拦截)。
     *
     * @return 冲突的物料编号;没有返回空串
     */
    private static String multiBatchMaterial(List<Map<String, Object>> draft) {
        Map<String, Integer> count = new LinkedHashMap<>();
        for (Map<String, Object> d : draft) {
            count.merge(trim(d.get("物料编号")), 1, Integer::sum);
        }
        for (Map.Entry<String, Integer> e : count.entrySet()) {
            if (e.getValue() > 1) return e.getKey();
        }
        return "";
    }

    private Map<String, Object> rowResult(long id, String woNo, int woLine, String code, BigDecimal qty, String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("行id", id);
        out.put("工单号", woNo);
        out.put("工单行号", woLine);
        out.put("物料编号", code);
        out.put("实际用量", qty.doubleValue());
        out.put("操作人", user == null ? "" : user);
        // 还没整单保存 ⇒ 没有单号,前端据此提示「本单还没保存」
        String docNo = first(jdbc.queryForList(
                "SELECT TOP 1 单据编号 FROM dbo.wo_mixing_list WHERE id = ?", String.class, id));
        out.put("单据编号", docNo == null ? "" : docNo);
        return out;
    }

    /**
     * 撤回一笔(扫错料 / 秤取错时的兜底):只允许删**未保存**(标记 N)的行。
     *
     * @param id   混料记录行 id
     * @param user 操作人(只删自己的行;管理员另行处理,不在这里开口子)
     * @return 删除行数(0 = 行不存在/已保存/不是自己的)
     */
    public int undoScan(long id, String user) {
        if (id <= 0) return 0;
        return jdbc.update("DELETE FROM dbo.wo_mixing_list WHERE id = ? AND 标记 = ?"
                + " AND ISNULL(asp_cancel,'N') <> 'Y' AND (asp_user1 = ? OR ? IS NULL OR ? = '')",
                id, MARK_DRAFT, trim(user), trim(user), trim(user));
    }

    // ═══════════════════════ 整单保存(标记 Y + 单号) ═══════════════════════

    /**
     * **提交(整单保存)**:给本工单行的未保存行取一个混料单号,并把标记置 {@code Y}(保存后)。
     *
     * <p>🔴 2026-11-18 第四轮用户口径:「全部物料确认完毕后,才可以提交」——
     * 上一版允许"先存已投的料"(缺料是车间常态),本版按用户口径改成**硬闸门**:
     * 先按《混料物料清单》算出本单应投的料,再核对草稿行,缺任何一项都拒绝提交并点名缺哪几项。
     * 界面上的「提交」按钮同样按这个判据置灰 —— 这里再挡一道,是防旧客户端/重放请求绕过。
     *
     * <p>单号口径与老系统一致:{@code PL + yyMMdd + 4 位流水},按当天已有单号取 max+1
     * (号池 {@code s_allno} 里没有 PL 段,故以业务表为准;本方法 synchronized,
     * 单实例内不会两个页签同时算出同一个号)。
     *
     * <p>🔴 2026-12-06 用户口径(图1「配料记录格式要求」):「打印报表的信息要按照图1的要求来」——
     * 纸面「开始时间 / 结束时间 / 转速 / 物料水分」是**手填**的,页面在提交前填,随本请求带上来
     * ({@code body.开始时间/结束时间/转速/物料水分});配料人 = 扫码创建人({@code asp_user1});
     * 「配方版本号」= 本产品《混料物料清单》的版本号(扫码生产单后随配方信息一起带出)。
     *
     * <p>🔴 2026-12-07 口径变更(用户原话:「不要之前确认人的填入逻辑了」):
     * **提交不再写「确认人」** —— 确认人是「混料完成确认」那一步由**确认人账号**回填的
     * (见 {@link #confirmDoc})。提交时把它显式清空(草稿行本来没有值,这里清一次防旧数据残留)。
     *
     * @param body {工单号, 工单行号, 开始时间?, 结束时间?, 转速?, 物料水分?}
     * @param user 操作人(配料人;**不是**确认人)
     * @return {单据编号, 行数, 实际用量合计, 明细}
     */
    @Transactional
    public synchronized Map<String, Object> saveDoc(Map<String, Object> body, String user) {
        String woNo = trim(body.get("工单号"));
        if (woNo.isEmpty()) throw new IllegalArgumentException("请先扫工单码");
        int woLine = intOf(body.get("工单行号"));

        List<Map<String, Object>> draft = jdbc.queryForList(
                "SELECT id, 物料编号, 物料名称, 计划用量, 实际用量, 物料批次 FROM dbo.wo_mixing_list"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id", woNo, woLine, MARK_DRAFT);
        if (draft.isEmpty()) {
            throw new IllegalStateException("这张工单行还没有确认过的料,不能提交");
        }
        // 2026-12-09 口径:一锅一个物料批次;旧草稿/绕过扫码的行若同一物料占了多行,提交前再挡一道
        String dupMaterial = multiBatchMaterial(draft);
        if (!dupMaterial.isEmpty()) {
            throw new IllegalStateException("同一物料在本锅存在多条批次记录(" + dupMaterial
                    + "):批次不同必须分开编号 —— 请撤回多出的批次、提交本锅,再为另一个批次开新锅");
        }
        requireAllConfirmed(woNo, woLine, draft);

        // 本批口径由**服务端**重算(不信任界面传上来的数字):剩余多少就混多少,最后一锅自然收口。
        // 最大混料重量从请求带上来(页面内缓存,不落库),没有就一锅混完剩余。
        double maxWeight = dbl(body.get("最大混料重量"));
        BatchPlan plan = batchPlanOf(woNo, woLine, maxWeight);
        if (plan.batchKg() <= MIN_BATCH_KG) {
            throw new IllegalStateException("本工单行已没有可混的料(剩余应投为 0):"
                    + "请检查《混料物料清单》或已经混完的数量;要加混请先在清单里补用量");
        }

        String docNo = nextDocNo();
        // 2026-12-09 口径修正:物料批次与上一锅完全一样 ⇒ 沿用同一个配料批次号,只换混料批次(记录序号)
        String batchNo = batchNoFor(woNo, woLine, draft);
        int batchSeq = plan.batches() + 1;
        // 工艺参数(图1:开始/结束时间、转速、物料水分 = 手动输入)
        java.sql.Timestamp startAt = parseTs(body.get("开始时间"), "开始时间");
        java.sql.Timestamp endAt = parseTs(body.get("结束时间"), "结束时间");
        String speed = trim(body.get("转速"));
        String moisture = trim(body.get("物料水分"));
        // 配方版本号 ← 混料物料清单的版本号(取不到就留空,不因此拦提交:纸面那格留白好过整张单发不出去)
        String formulaVer = formulaVersionOf(woNo, woLine);

        // 本批应投分配到草稿行:同一物料一锅一行(上面的闸门已保证),直接给该物料本批应投;
        // 保留按行分组的写法作旧数据兜底(真出现多行时按实投占比分摊,尾差给最后一行)
        Map<String, List<Map<String, Object>>> byMaterial = new LinkedHashMap<>();
        for (Map<String, Object> d : draft) {
            byMaterial.computeIfAbsent(trim(d.get("物料编号")), k -> new ArrayList<>()).add(d);
        }
        Map<Long, BigDecimal> planOf = new LinkedHashMap<>();
        for (Map.Entry<String, List<Map<String, Object>>> e : byMaterial.entrySet()) {
            List<Map<String, Object>> rows = e.getValue();
            double need = plan.batchNeed().getOrDefault(e.getKey(), 0d);
            double sumActual = 0;
            for (Map<String, Object> r : rows) sumActual += dbl(r.get("实际用量"));
            BigDecimal assigned = BigDecimal.ZERO;
            for (int i = 0; i < rows.size(); i++) {
                BigDecimal v;
                if (i == rows.size() - 1) {
                    v = round4(need - assigned.doubleValue());
                } else {
                    v = sumActual > 0 ? round4(need * dbl(rows.get(i).get("实际用量")) / sumActual)
                            : BigDecimal.ZERO;
                }
                if (v.signum() < 0) v = BigDecimal.ZERO;
                assigned = assigned.add(v);
                planOf.put(longOf(rows.get(i).get("id")), v);
            }
        }

        for (Map<String, Object> d : draft) {
            long id = longOf(d.get("id"));
            BigDecimal q = planOf.getOrDefault(id, BigDecimal.ZERO);
            if (paramCols()) {
                jdbc.update("UPDATE dbo.wo_mixing_list SET 单据编号 = ?, 标记 = ?, 计划用量 = ?,"
                                + " asp_user2 = ?, asp_time2 = GETDATE(),"
                                + " 开始时间 = COALESCE(?, 开始时间), 结束时间 = COALESCE(?, 结束时间),"
                                + " 转速 = COALESCE(NULLIF(?, ''), 转速),"
                                + " 物料水分 = COALESCE(NULLIF(?, ''), 物料水分),"
                                // 确认人留空:等「混料完成确认」面板由确认人账号回填(2026-12-07 口径)
                                + " 确认人 = NULL,"
                                + " 配方版本 = COALESCE(NULLIF(?, ''), 配方版本)"
                                + " WHERE id = ?",
                        docNo, MARK_SAVED, q, user, startAt, endAt, speed, moisture, formulaVer, id);
            } else {
                // 迁移还没跑(旧库):照旧口径保存,纸上那五格留空 —— 见 paramCols() 的 warn
                jdbc.update("UPDATE dbo.wo_mixing_list SET 单据编号 = ?, 标记 = ?, 计划用量 = ?,"
                                + " asp_user2 = ?, asp_time2 = GETDATE() WHERE id = ?",
                        docNo, MARK_SAVED, q, user, id);
            }
        }

        // 分批三列(2026-12-09)整批一次写:配料批次号 / 本批投料合计 / 本工单行第几锅
        if (batchCols()) {
            jdbc.update("UPDATE dbo.wo_mixing_list SET 配料批次号 = ?, 混料重量 = ?, 混料批次 = ?"
                            + " WHERE 单据编号 = ? AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                    batchNo, plan.batchKg(), batchSeq, docNo, MARK_SAVED);
        }

        // 2026-12-10 口径:剩余按**实投**重算 —— 本锅刚落的行已经带上电子秤实投(计划用量只是分摊值),
        // 所以这里重新取一次(不能再用"剩余 − 本锅计划重量":计划 100kg、实投 110.13kg 时会算多 10.13kg)
        double remainAfter;
        try {
            remainAfter = Math.max(batchPlanOf(woNo, woLine, 0d).remainKg(), 0d);
        } catch (Exception e) {
            log.warn("提交后剩余量重算失败(退回按计划量估算) 工单={} 行={} 单号={} 原因={}",
                    woNo, woLine, docNo, e.getMessage());
            remainAfter = Math.max(round4(plan.remainKg() - plan.batchKg()).doubleValue(), 0d);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", docNo);
        out.put("工单号", woNo);
        out.put("工单行号", woLine);
        out.put("行数", draft.size());
        // ↓ 2026-12-09 分锅混料:本批的身份与结果(手机端据此提示"还剩多少 / 能不能继续下一批")
        out.put("配料批次号", batchNo);
        out.put("混料重量", plan.batchKg());
        out.put("混料批次", batchSeq);
        out.put("最大混料重量", plan.maxWeight());
        out.put("已混批次", batchSeq);
        out.put("剩余应投合计", remainAfter);
        out.put("是否混完", remainAfter <= MIN_BATCH_KG);
        out.put("明细", docRows(docNo).get("明细"));
        return out;
    }

    /**
     * 本工单行产品的《混料物料清单》版本号(纸面「配方版本号」列)。
     *
     * <p>取不到(清单没维护/已删除/查询出错)就回空串:**配方版本号是纸面信息,不该拦住提交**
     * —— 现场把料都称好了,因为查不到版本号不让提交,比纸上那格留白糟糕得多。
     */
    private String formulaVersionOf(String woNo, int woLine) {
        try {
            Map<String, Object> wo = tail(workOrderLines(woNo, woLine));
            if (wo == null) return "";
            MixBomService.Doc doc = mixBom.of(trim(wo.get("产品编码")));
            return doc == null || doc.version() == null ? "" : trim(doc.version());
        } catch (Exception e) {
            log.warn("混料单取配方版本号失败(纸上那格留空,不拦提交) 工单={} 行={} 原因={}",
                    woNo, woLine, e.getMessage());
            return "";
        }
    }

    /**
     * 提交前的硬闸门:**按《混料物料清单》核对本单每一项是否都确认了实投**。
     *
     * <p>用户口径「全部物料确认完毕后,才可以提交」。判据与界面完全一致:
     * 混料物料清单里有的每一项物料,草稿里都要有一行且 {@code 实际用量 > 0}。
     *
     * <p>清单里没维护用料(混料物料清单 0 行,正式库在烧结单归档前就是这种状态)时**不拦** ——
     * 那时明细页本身是空的,没有"该确认的项",拦下来只会让人提交不了已扫的料。
     *
     * @param woNo   工单号
     * @param woLine 工单行号
     * @param draft  本单未保存的草稿行
     */
    private void requireAllConfirmed(String woNo, int woLine, List<Map<String, Object>> draft) {
        Map<String, Object> wo = tail(workOrderLines(woNo, woLine));
        if (wo == null) return;
        List<Map<String, Object>> bom = bomRowsOf(trim(wo.get("产品编码")));
        if (bom.isEmpty()) return;
        java.util.Set<String> done = new java.util.HashSet<>();
        for (Map<String, Object> d : draft) {
            if (dbl(d.get("实际用量")) > 0) done.add(trim(d.get("物料编号")));
        }
        List<String> missing = new ArrayList<>();
        for (Map<String, Object> b : bom) {
            String code = trim(b.get("物料编号"));
            if (!done.contains(code)) {
                String name = trim(b.get("物料名称"));
                missing.add(name.isEmpty() ? code : code + " " + name);
            }
        }
        if (!missing.isEmpty()) {
            throw new IllegalStateException("还有 " + missing.size() + " 项物料没有确认投料,不能提交:"
                    + String.join("、", missing));
        }
    }

    /**
     * 取一个混料单号:{@code PL + yyMMdd + 4 位流水}。
     *
     * <p>基准 = {@code wo_mixing_list} 里同日前缀的最大流水(老系统那批 {@code PL2610210002}
     * 就是这么排的)+ 1;{@code s_allno} 号池里没有 PL 段,不去动它(动它要与 FormNoService 的
     * 格式假设对齐,得不偿失)。
     */
    private String nextDocNo() {
        String day = LocalDate.now().format(DAY_FMT);
        String prefix = DOC_PREFIX + day;
        Integer max = jdbc.queryForObject(
                "SELECT MAX(TRY_CAST(RIGHT(RTRIM(单据编号), 4) AS int)) FROM dbo.wo_mixing_list"
                        + " WHERE RTRIM(单据编号) LIKE ?", Integer.class, prefix + "[0-9][0-9][0-9][0-9]");
        int seq = (max == null ? 0 : max) + 1;
        return prefix + String.format("%04d", seq);
    }

    // ═══════════════════ 混料记录 · 单据式列表(2026-12-02 用户口径) ═══════════════════

    /**
     * 混料记录的**分组键表达式**(SQL 片段,别名恒为 {@code l})。
     *
     * <p>用户口径(2026-12-02):「混料记录修改一下,改成单据的记录形式,和合单生单的界面一样。
     * 单据作为父行号,每个物料单独为子行,主要是对投料数量做记录。」⇒ 列表必须**按单成组**,
     * 组内一行一个物料。一张单的身份 = {@code 单据编号}。
     *
     * <p>⚠ 2026-12-04 起**草稿行不再进混料记录**(用户口径:「只有提交了的才做记录,没有的没有混料记录」,
     * 过滤条件在 {@link #recordDocs} 的 where 里:`标记='Y'`)。`D|` 前缀那条分支因此取不到行,
     * 保留它只是为了让分组键表达式**对历史/异常数据也不撞键**(单号理论上可能等于工单号),
     * 不是"草稿会显示"。
     */
    private static final String RECORD_GKEY =
            "CASE WHEN l.单据编号 IS NULL OR LTRIM(RTRIM(l.单据编号)) = ''"
            + " THEN N'D|' + ISNULL(l.工单号, N'') + N'#' + CONVERT(nvarchar(20), ISNULL(l.工单行号, 0))"
            + " ELSE N'N|' + LTRIM(RTRIM(l.单据编号)) END";

    /**
     * **混料记录 · 单据式列表**(分页单位 = 单据,不是物料行)。
     *
     * <p>为什么分页必须按单据:页面用 el-table 的 span-method 把「单据编号/日期/工单/合计」这些
     * 单据级列**纵向合并成一格**(与「合单生单 · 选单」弹窗同一个形态)。若还按物料行分页,
     * 一张单的物料会被页边界劈成两半,第二页开头就冒出半组没有抬头的行。
     * 所以这里:① 先按组键分页(取本页的单据);② 再取这几张单的**全部**物料行
     * (关键字只用来筛"哪些单命中",命中后整张单完整显示 —— 按物料名搜到的一张单,
     *  也要能看见它的其他物料,否则合计对不上)。
     *
     * <p>「物料行」的判据见 {@link #recordDocOf}:编码与名称都为空的占位行(老系统的合计行)不算物料,
     * 不进明细、不进合计,否则列表上会凭空多出一条没有名字的空行(实测 PL2610210002 就有这样一行)。
     *
     * @param keyword  可选:单据编号 / 工单号 / 产品编码 / 产品名称 / 物料编号 / 物料名称 的片段
     * @param dateFrom 可选:开始日期(yyyy-MM-dd,按创建时间 asp_time1)
     * @param dateTo   可选:结束日期(yyyy-MM-dd,**含当天**)
     * @param pageNo   页码(从 1 起)
     * @param pageSize 每页单据数(夹在 1..200)
     * @return {totalSize(单据数), list:[{单据编号, 单据状态, 单据日期, 创建时间, 保存时间, 工单号,
     *          工单行号, 产品编码, 产品名称, 生产线, 操作人, 打印次数, 行数, 应投合计, 投料合计,
     *          明细:[{行号, 物料编号, 物料名称, 规格型号, 单位, 应投数量, 投料数量, 物料批次}]}]}
     */
    public Map<String, Object> recordDocs(String keyword, String dateFrom, String dateTo,
                                          int pageNo, int pageSize) {
        String kw = trim(keyword);
        int size = Math.min(Math.max(pageSize, 1), 200);
        int page = Math.max(pageNo, 1);

        // ① 组的过滤条件(与下面取明细行**分开**拼:明细行不过滤,见方法注释)
        //    🔴 2026-12-04 用户口径(原话):「**只有提交了的才做记录,没有的没有混料记录**」
        //    ⇒ 草稿行(`标记='N'`、还没有单据编号 —— 手机扫码扫了一半就退出的作业)只留在
        //    「扫码混料 → 未完成」里可继续/撤回,**不进混料记录**。此前按 `D|工单号#行号`
        //    成组显示成「未保存」草稿,现场会当成脏数据(见 RECORD_GKEY 的历史注释)。
        StringBuilder where = new StringBuilder(" WHERE ISNULL(l.asp_cancel,'N') <> 'Y'");
        List<Object> args = new ArrayList<>();
        where.append(" AND l.标记 = ?");
        args.add(MARK_SAVED);
        if (!kw.isEmpty()) {
            String like = "%" + kw + "%";
            where.append(" AND (l.单据编号 LIKE ? OR l.工单号 LIKE ? OR l.物料编号 LIKE ? OR l.物料名称 LIKE ?"
                    + " OR p.dm LIKE ? OR p.mc LIKE ?)");
            for (int i = 0; i < 6; i++) args.add(like);
        }
        String from = trim(dateFrom);
        if (!from.isEmpty()) {
            where.append(" AND l.asp_time1 >= ?");
            args.add(from);
        }
        String to = trim(dateTo);
        if (!to.isEmpty()) {
            // 含当天:<= 结束日 23:59:59(库里 asp_time1 是 datetime,直接比日期会漏掉当天)
            where.append(" AND l.asp_time1 < DATEADD(day, 1, CAST(? AS date))");
            args.add(to);
        }
        String fromSql = " FROM dbo.wo_mixing_list l"
                + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号";

        Integer total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM (SELECT " + RECORD_GKEY + " AS gkey" + fromSql + where
                        + " GROUP BY " + RECORD_GKEY + ") g", Integer.class, args.toArray());
        int totalSize = total == null ? 0 : total;

        // ② 本页的单据组(按创建时间倒序:最新的单在最上面,与既有列表页同一口径)
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add((page - 1) * size);
        pageArgs.add(size);
        List<Map<String, Object>> groups = jdbc.queryForList(
                "SELECT " + RECORD_GKEY + " AS gkey, MAX(l.asp_time1) AS t" + fromSql + where
                        + " GROUP BY " + RECORD_GKEY
                        + " ORDER BY MAX(l.asp_time1) DESC, " + RECORD_GKEY + " DESC"
                        + " OFFSET ? ROWS FETCH NEXT ? ROWS ONLY", pageArgs.toArray());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("totalSize", totalSize);
        if (groups.isEmpty()) {
            out.put("list", List.of());
            return out;
        }
        List<String> keys = new ArrayList<>();
        for (Map<String, Object> g : groups) keys.add(trim(g.get("gkey")));

        // ③ 这几张单的**全部**物料行(不过滤:整张单完整呈现)
        String in = String.join(",", java.util.Collections.nCopies(keys.size(), "?"));
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT " + RECORD_GKEY + " AS gkey, l.id, ISNULL(l.单据编号,N'') AS 单据编号,"
                        + " ISNULL(l.工单号,N'') AS 工单号, ISNULL(l.工单行号,0) AS 工单行号,"
                        + " ISNULL(l.序号,N'') AS 序号, ISNULL(l.物料编号,N'') AS 物料编号,"
                        + " ISNULL(l.物料名称,N'') AS 物料名称, ISNULL(l.物料批次,N'') AS 物料批次,"
                        + " ISNULL(l.计划用量,0) AS 计划用量, ISNULL(l.实际用量,0) AS 实际用量,"
                        + " ISNULL(l.标记,N'') AS 标记, ISNULL(l.asp_user1,N'') AS 创建人,"
                        + " l.asp_time1, l.asp_time2, ISNULL(l.asp_print,0) AS 打印次数"
                        + batchSelectCols("l")
                        + " FROM dbo.wo_mixing_list l"
                        + " WHERE ISNULL(l.asp_cancel,'N') <> 'Y' AND " + RECORD_GKEY + " IN (" + in + ")"
                        + " ORDER BY TRY_CAST(l.序号 AS int), l.id", keys.toArray());

        // 物料单位/规格来自存货档案(混料记录表本身没有这两列;混料物料清单可能已被改/删,不能依赖它)
        Map<String, Map<String, Object>> invIndex = invIndexOf(rows);
        // 工单行抬头(产品编码/名称/生产线)一次批量取齐,别在循环里逐单查
        Map<String, Map<String, Object>> woIndex = woIndexOf(rows);
        // 操作人印姓名(不是登录账号):同样一次批量解析,别逐单发 SQL
        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("创建人")));
        Map<String, String> namesIndex = realNamesOf(makers);

        Map<String, List<Map<String, Object>>> byKey = new LinkedHashMap<>();
        for (String k : keys) byKey.put(k, new ArrayList<>());
        for (Map<String, Object> r : rows) {
            List<Map<String, Object>> bucket = byKey.get(trim(r.get("gkey")));
            if (bucket != null) bucket.add(r);
        }

        List<Map<String, Object>> list = new ArrayList<>();
        for (String key : keys) {
            List<Map<String, Object>> bucket = byKey.get(key);
            if (bucket == null || bucket.isEmpty()) continue;
            list.add(recordDocOf(key, bucket, invIndex, woIndex, namesIndex));
        }
        out.put("list", list);
        return out;
    }

    /** 把一组物料行拼成一张"单据"(抬头汇总 + 明细),见 {@link #recordDocs} */
    private Map<String, Object> recordDocOf(String key, List<Map<String, Object>> bucket,
                                            Map<String, Map<String, Object>> invIndex,
                                            Map<String, Map<String, Object>> woIndex,
                                            Map<String, String> namesIndex) {
        // 老系统那批数据里混着"非物料行"(实测 PL2610210002 有一行 工单号/序号/物料编号 全 NULL、
        // 计划用量 1 的合计占位行)⇒ 不算物料、不进合计,否则列表上会多出一条没有名字的空物料行。
        // 判据取"编码与名称都没有":只剩名称的残行仍然显示(可能是历史数据丢了编码)。
        List<Map<String, Object>> materials = new ArrayList<>();
        for (Map<String, Object> r : bucket) {
            if (!trim(r.get("物料编号")).isEmpty() || !trim(r.get("物料名称")).isEmpty()) materials.add(r);
        }
        Map<String, Object> head = materials.isEmpty() ? bucket.get(0) : materials.get(0);
        String docNo = trim(head.get("单据编号"));
        String woNo = trim(head.get("工单号"));
        int woLine = intOf(head.get("工单行号"));
        Map<String, Object> wo = woIndex.getOrDefault(woNo + "#" + woLine, Map.of());

        double planSum = 0;
        double realSum = 0;
        for (Map<String, Object> r : materials) {
            planSum += dbl(r.get("计划用量"));
            realSum += dbl(r.get("实际用量"));
        }

        List<Map<String, Object>> lines = new ArrayList<>();
        int seq = 0;
        for (Map<String, Object> r : materials) {
            seq += 1;
            Map<String, Object> inv = invIndex.getOrDefault(trim(r.get("物料编号")), Map.of());
            Map<String, Object> v = new LinkedHashMap<>();
            // 行号:库里「序号」是文本(老系统那批是 '1'..'5'),解析不出就按顺序号兜底
            int no = intOf(r.get("序号"));
            v.put("行号", no > 0 ? String.valueOf(no) : String.valueOf(seq));
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名称", trim(r.get("物料名称")));
            v.put("规格型号", trim(inv.get("规格型号")));
            v.put("单位", trim(inv.get("计量单位")));
            v.put("应投数量", round4(r.get("计划用量")).doubleValue());
            v.put("投料数量", round4(r.get("实际用量")).doubleValue());
            v.put("物料批次", trim(r.get("物料批次")));
            lines.add(v);
        }

        java.sql.Timestamp created = timestampOf(head.get("asp_time1"));
        java.sql.Timestamp saved = timestampOf(head.get("asp_time2"));
        boolean isSaved = MARK_SAVED.equals(trim(head.get("标记"))) || !docNo.isEmpty();

        Map<String, Object> v = new LinkedHashMap<>();
        v.put("单据编号", docNo);
        v.put("分组键", key);
        // 2026-12-09:配料批次号(年月日+流水)是纸面/现场的"这批料的号";历史单据回退单据编号
        String batchNo = trim(head.get("配料批次号"));
        v.put("配料批次号", batchNo.isEmpty() ? docNo : batchNo);
        v.put("混料重量", round4(head.get("混料重量")).doubleValue());
        v.put("混料批次", intOf(head.get("混料批次")));
        // 状态口径:有单号/标记 Y = 已保存;草稿(还没提交)明确写"未保存",别让人以为是本系统的正式单据
        v.put("单据状态", isSaved ? "已保存" : "未保存");
        v.put("单据日期", created == null ? "" : created.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd")));
        v.put("创建时间", created == null ? "" : created.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")));
        v.put("保存时间", saved == null ? "" : saved.toLocalDateTime()
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")));
        v.put("工单号", woNo);
        v.put("工单行号", woLine);
        v.put("产品编码", trim(wo.get("dm")));
        v.put("产品名称", trim(wo.get("mc")));
        v.put("生产线", trim(wo.get("scx")));
        v.put("操作人", nameOf(namesIndex, trim(head.get("创建人"))));
        v.put("打印次数", intOf(head.get("打印次数")));
        v.put("行数", lines.size());
        v.put("应投合计", round4(planSum).doubleValue());
        v.put("投料合计", round4(realSum).doubleValue());
        v.put("明细", lines);
        return v;
    }

    /** 物料编码 → 存货档案(规格型号 / 计量单位);一次批量查,缺档案就给空(不影响列表打开) */
    private Map<String, Map<String, Object>> invIndexOf(List<Map<String, Object>> rows) {
        java.util.Set<String> codes = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String c = trim(r.get("物料编号"));
            if (!c.isEmpty()) codes.add(c);
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (codes.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(codes.size(), "?"));
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(存货编码,N'') AS code, ISNULL(规格型号,N'') AS spec,"
                        + " ISNULL(计量单位,N'') AS unit FROM dbo.bs_inv"
                        + " WHERE 存货编码 IN (" + in + ") AND ISNULL(asp_cancel,'N') <> 'Y'",
                codes.toArray())) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("规格型号", trim(r.get("spec")));
            v.put("计量单位", trim(r.get("unit")));
            out.putIfAbsent(trim(r.get("code")), v);
        }
        return out;
    }

    /** 「工单号#行号」→ 工单行抬头(产品编码/名称/生产线);一次批量查 */
    private Map<String, Map<String, Object>> woIndexOf(List<Map<String, Object>> rows) {
        java.util.Set<String> nos = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : rows) {
            String no = trim(r.get("工单号"));
            if (!no.isEmpty()) nos.add(no);
        }
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (nos.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(nos.size(), "?"));
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT ISNULL(pl_no,N'') AS pl_no, ISNULL(pl_xc,0) AS pl_xc, ISNULL(dm,N'') AS dm,"
                        + " ISNULL(mc,N'') AS mc, ISNULL(scx,N'') AS scx FROM dbo.plang"
                        + " WHERE pl_no IN (" + in + ") AND ISNULL(asp_cancel,'N') <> 'Y'",
                nos.toArray())) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("dm", trim(r.get("dm")));
            v.put("mc", trim(r.get("mc")));
            v.put("scx", trim(r.get("scx")));
            out.put(trim(r.get("pl_no")) + "#" + intOf(r.get("pl_xc")), v);
        }
        return out;
    }

    /** JDBC 日期列 → Timestamp(兼容驱动把 datetime 回成 LocalDateTime 的情形) */
    private static java.sql.Timestamp timestampOf(Object o) {
        if (o instanceof java.sql.Timestamp ts) return ts;
        if (o instanceof java.time.LocalDateTime d) return java.sql.Timestamp.valueOf(d);
        if (o instanceof java.util.Date d) return new java.sql.Timestamp(d.getTime());
        return null;
    }

    // ═══════════════════════ 单据查询 / 补打印 ═══════════════════════

    /**
     * 列**已保存的混料单**(列表页「已完成」组 + 补打印入口)。
     *
     * @param orderNo 工单号(可空 = 不限工单;列表页按关键字筛)
     * @param lineNo  工单行号(&lt;=0 = 该工单全部行)
     * @param keyword 可选:单据编号 / 工单号 / 产品编码 / 产品名称的片段
     * @return [{单据编号, 保存时间, 行数, 实际用量合计, 计划用量合计, 打印次数, 操作人,
     *          工单号, 工单行号, 产品编码, 产品名称, 生产线}]
     */
    public List<Map<String, Object>> docsOf(String orderNo, int lineNo, String keyword) {
        String woNo = trim(orderNo);
        String kw = trim(keyword);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP 200 l.单据编号, MIN(l.asp_time1) AS 保存时间, COUNT(*) AS 行数,"
                        + " SUM(ISNULL(l.实际用量,0)) AS 实际用量合计, SUM(ISNULL(l.计划用量,0)) AS 计划用量合计,"
                        + " MAX(ISNULL(l.asp_print,0)) AS 打印次数, MAX(l.asp_user1) AS 操作人,"
                        + " MIN(l.工单行号) AS 工单行号, MIN(l.工单号) AS 工单号"
                        + batchAggCols("l")
                        + " FROM dbo.wo_mixing_list l"
                        + " LEFT JOIN dbo.plang p ON p.pl_no = l.工单号 AND p.pl_xc = l.工单行号"
                        + " WHERE l.标记 = ? AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                        + "   AND l.单据编号 IS NOT NULL AND LTRIM(RTRIM(l.单据编号)) <> ''");
        List<Object> args = new ArrayList<>();
        args.add(MARK_SAVED);
        if (!woNo.isEmpty()) {
            sql.append(" AND l.工单号 = ?");
            args.add(woNo);
        }
        if (lineNo > 0) {
            sql.append(" AND l.工单行号 = ?");
            args.add(lineNo);
        }
        if (!kw.isEmpty()) {
            sql.append(" AND (l.单据编号 LIKE ? OR l.工单号 LIKE ? OR p.dm LIKE ? OR p.mc LIKE ?)");
            String like = "%" + kw + "%";
            args.add(like);
            args.add(like);
            args.add(like);
            args.add(like);
        }
        sql.append(" GROUP BY l.单据编号 ORDER BY MIN(l.asp_time1) DESC, l.单据编号 DESC");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        // 操作人印姓名(2026-12-04 用户口径:人是人名,不是登录账号)
        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("操作人")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String rowWo = trim(r.get("工单号"));
            int rowLine = intOf(r.get("工单行号"));
            Map<String, Object> wo = rowWo.isEmpty() ? null : tail(workOrderLines(rowWo, rowLine));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", trim(r.get("单据编号")));
            // 2026-12-09:配料批次号(年月日+流水)与这一锅投了多少;历史单据回退单据编号
            String batchNo = trim(r.get("配料批次号"));
            v.put("配料批次号", batchNo.isEmpty() ? trim(r.get("单据编号")) : batchNo);
            v.put("混料重量", dbl(r.get("混料重量")));
            v.put("混料批次", intOf(r.get("混料批次")));
            // 保存时间:卡上只印到分钟(库里是 datetime2,trim 出来会带 ".673" 的毫秒尾巴)
            v.put("保存时间", fmtTs(r.get("保存时间")));
            v.put("行数", intOf(r.get("行数")));
            v.put("实际用量合计", dbl(r.get("实际用量合计")));
            v.put("计划用量合计", dbl(r.get("计划用量合计")));
            v.put("打印次数", intOf(r.get("打印次数")));
            v.put("操作人", nameOf(names, trim(r.get("操作人"))));
            v.put("工单号", rowWo);
            v.put("工单行号", rowLine);
            v.put("产品编码", wo == null ? "" : trim(wo.get("产品编码")));
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            out.add(v);
        }
        return out;
    }

    // ═══════════════════════ 混料完成确认(2026-12-07) ═══════════════════════

    /**
     * **待确认的混料单** = 已提交({@code 标记='Y'})+ **确认人为空**。
     *
     * <p>用户口径(2026-12-07):「手机端加一个混料完成确认面版,进入这个界面可以看到混料记录里面
     * 未确认的已经完成秤重确认并打印的混料单据,然后点击确认后,列表里面的对应的单据就消失。
     * 电脑端的确认人就填入。**不要之前确认人的填入逻辑了**」
     * ⇒ 提交时不再写确认人({@link #saveDoc}),确认人只由 {@link #confirmDoc} 写;
     * 本方法就是那个「待确认」清单,每行带半成品标识卡的打印情况(件数/已打/未打)。
     *
     * @param keyword 可选:混料单号 / 工单号 / 产品编码 / 产品名称 片段
     * @param limit   最多返回多少张(默认 100)
     * @return [{单据编号, 工单号, 工单行号, 产品编码, 产品名称, 配料人, 保存时间, 行数,
     *          投料合计, 件数, 已打件数, 未打件数}]
     */
    public List<Map<String, Object>> unconfirmedDocs(String keyword, int limit) {
        if (!paramCols()) {
            // 老库没有「确认人」列:这个面板用不了,但别让接口 500(页面会给提示)
            log.warn("混料完成确认不可用:wo_mixing_list 缺「确认人」列,请先执行"
                    + " tools/migrate-mix-record-params-20261206.sql");
            return List.of();
        }
        int top = Math.min(Math.max(limit, 1), 300);
        StringBuilder sql = new StringBuilder(
                "SELECT TOP " + top + " m.单据编号 AS no, MIN(m.工单号) AS wo, MIN(m.工单行号) AS wl,"
                        + " MIN(m.asp_time2) AS savedAt, MAX(m.asp_user1) AS maker, COUNT(*) AS lineCount,"
                        + " SUM(ISNULL(m.实际用量,0)) AS realSum,"
                        + " (SELECT COUNT(*) FROM dbo.wo_semi_print s WHERE s.混料单号 = m.单据编号"
                        + "     AND ISNULL(s.asp_cancel,'N') <> 'Y') AS pieces,"
                        + " (SELECT COUNT(*) FROM dbo.wo_semi_print s WHERE s.混料单号 = m.单据编号"
                        + "     AND ISNULL(s.asp_cancel,'N') <> 'Y' AND ISNULL(s.asp_print,0) > 0) AS printed"
                        + " FROM dbo.wo_mixing_list m"
                        + " WHERE m.标记 = ? AND ISNULL(m.asp_cancel,'N') <> 'Y'"
                        + "   AND ISNULL(m.单据编号,N'') <> N''"
                        + "   AND LTRIM(RTRIM(ISNULL(m.确认人,N''))) = N''");
        List<Object> args = new ArrayList<>();
        args.add(MARK_SAVED);
        String kw = trim(keyword);
        if (!kw.isEmpty()) {
            sql.append(" AND (m.单据编号 LIKE ? OR m.工单号 LIKE ? OR EXISTS (SELECT 1 FROM dbo.plang p"
                    + "   WHERE p.pl_no = m.工单号 AND p.pl_xc = m.工单行号"
                    + "   AND (p.dm LIKE ? OR p.mc LIKE ?)))");
            String like = "%" + kw + "%";
            for (int i = 0; i < 4; i++) args.add(like);
        }
        sql.append(" GROUP BY m.单据编号 ORDER BY MIN(m.asp_time2) DESC, m.单据编号 DESC");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        // 配料人印姓名(不是登录账号)
        List<String> makers = new ArrayList<>();
        for (Map<String, Object> r : rows) makers.add(trim(r.get("maker")));
        Map<String, String> names = realNamesOf(makers);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String no = trim(r.get("no"));
            String woNo = trim(r.get("wo"));
            int woLine = intOf(r.get("wl"));
            Map<String, Object> wo = woNo.isEmpty() ? null : tail(workOrderLines(woNo, woLine));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("单据编号", no);
            v.put("工单号", woNo);
            v.put("工单行号", woLine);
            v.put("产品编码", wo == null ? "" : trim(wo.get("产品编码")));
            v.put("产品名称", wo == null ? "" : trim(wo.get("产品名称")));
            v.put("生产线", wo == null ? "" : trim(wo.get("生产线")));
            v.put("配料人", nameOf(names, trim(r.get("maker"))));
            v.put("保存时间", fmtTs(r.get("savedAt")));
            v.put("行数", intOf(r.get("lineCount")));
            v.put("投料合计", round4(r.get("realSum")).doubleValue());
            int pieces = intOf(r.get("pieces"));
            int printed = intOf(r.get("printed"));
            v.put("件数", pieces);
            v.put("已打件数", printed);
            v.put("未打件数", Math.max(pieces - printed, 0));
            out.add(v);
        }
        return out;
    }

    /**
     * **确认一张混料单**:把「确认人」写成**当前登录人的姓名**(图1「确认环节…扫码后根据账户自动填」)。
     *
     * <p>幂等:只从**空态**写(`WHERE 确认人为空`)。已经有人确认过的单不再改写,
     * 返回值里带上现确认人,页面据此提示「已被 X 确认」而不是默默覆盖别人的签名。
     *
     * <p>🔴 2026-12-04 用户口径:「确认人和配料人都要是**姓名**,不是账号」⇒ 落库值是
     * `yj_user.real_name`(查不到姓名才退回账号);**账号留在 `asp_user2`** 供追溯
     * (账号是审计键、姓名是纸面署名,与 `ButtonService.realNameOf` 同口径)。
     *
     * @param docNo 混料单号(PL…)
     * @param user  确认人账号
     * @return {单据编号, 确认人(姓名), 更新行数, 是否已确认过}
     */
    @Transactional
    public Map<String, Object> confirmDoc(String docNo, String user) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供混料单号");
        if (!paramCols()) throw new IllegalStateException(
                "库还没有「确认人」列:请先执行 tools/migrate-mix-record-params-20261206.sql");
        String signer = realNameOf(user);
        int n = jdbc.update("UPDATE dbo.wo_mixing_list SET 确认人 = ?, asp_user2 = ?, asp_time2 = GETDATE()"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " AND LTRIM(RTRIM(ISNULL(确认人,N''))) = N''",
                signer, user, no);
        String cur = first(jdbc.queryForList(
                "SELECT TOP 1 确认人 FROM dbo.wo_mixing_list WHERE 单据编号 = ?", String.class, no));
        if (n == 0 && (cur == null || cur.trim().isEmpty())) {
            throw new IllegalArgumentException("没有找到混料单 " + no + "(或它已作废)");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("单据编号", no);
        // 历史单可能存的是账号(2026-12-04 之前):回给页面的一律是姓名
        out.put("确认人", realNameOf(cur));
        out.put("更新行数", n);
        out.put("是否已确认过", n == 0);
        return out;
    }

    /**
     * **扫半成品标识卡 → 反查混料记录**(2026-12-07 用户口径:「手机端再加一个混料记录扫码面版,
     * 通过扫半成品的二维码查询物料编码和物料批次号,显示混料记录的详细信息」)。
     *
     * <p>标签二维码内容 = {@code 物料编码|批次号|重量}(见 business/semiLabel.js)。
     * 匹配口径:① 先按「产品编码 + 批次号」找件(标准标签);② 找不到再退回只按「产品编码」
     * (老标签/批次为空的件);③ 都没有就明确说"查不到",不编造。
     * 命中的件拿去重(混料单号)聚合,每个混料单号附一份纸面抬头 + 全部物料行,页面直接展示。
     *
     * @param code  物料编码(半成品的存货编码)
     * @param batch 物料批次号(可空)
     * @return {物料编码, 物料批次号, 匹配方式, 件:[{行id, 混料单号, 序号, 重量, 批次号, 生产日期, 打印次数}],
     *          单据:[{单据编号, 工单号, 工单行号, 产品名称, 车间, 配料人, 开始时间, 结束时间, 转速,
     *                 物料水分, 件数, 明细:[…]}]}
     */
    public Map<String, Object> semiLookup(String code, String batch) {
        String c = trim(code);
        String b = trim(batch);
        if (c.isEmpty()) throw new IllegalArgumentException("请扫描半成品标识卡上的二维码(或输入物料编码)");
        String base = "SELECT TOP 200 id, ISNULL(混料单号,N'') AS no, ISNULL(工单号,N'') AS wo,"
                + " ISNULL(工单行号,0) AS wl, ISNULL(序号,0) AS seq, ISNULL(重量,0) AS w,"
                + " ISNULL(批次号,N'') AS batch,"
                // 生产日期 = 这件**称重那天**(表里没有独立列,与 SemiPrintService 同口径取 asp_time1 的日期)
                + " CONVERT(nvarchar(10), asp_time1, 120) AS madeAt,"
                + " ISNULL(asp_print,0) AS printed"
                + " FROM dbo.wo_semi_print WHERE 产品编码 = ? AND ISNULL(asp_cancel,'N') <> 'Y'";
        List<Map<String, Object>> rows = new ArrayList<>();
        String mode = "";
        if (!b.isEmpty()) {
            rows = jdbc.queryForList(base + " AND 批次号 = ? ORDER BY id DESC", c, b);
            if (!rows.isEmpty()) mode = "编码+批次";
        }
        if (rows.isEmpty()) {
            rows = jdbc.queryForList(base + " ORDER BY id DESC", c);
            if (!rows.isEmpty()) mode = b.isEmpty() ? "编码" : "编码(该批次没有件,退回按编码)";
        }
        List<Map<String, Object>> pieces = new ArrayList<>();
        Map<String, List<Map<String, Object>>> byDoc = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("行id", longOf(r.get("id")));
            p.put("混料单号", trim(r.get("no")));
            p.put("工单号", trim(r.get("wo")));
            p.put("工单行号", intOf(r.get("wl")));
            p.put("序号", intOf(r.get("seq")));
            p.put("重量", round4(r.get("w")).doubleValue());
            p.put("物料批次号", trim(r.get("batch")));
            p.put("生产日期", trim(r.get("madeAt")));
            p.put("打印次数", intOf(r.get("printed")));
            pieces.add(p);
            String no = trim(r.get("no"));
            if (!no.isEmpty()) byDoc.computeIfAbsent(no, k -> new ArrayList<>()).add(p);
        }
        List<Map<String, Object>> docs = new ArrayList<>();
        for (Map.Entry<String, List<Map<String, Object>>> e : byDoc.entrySet()) {
            Map<String, Object> sheet;
            try {
                sheet = docRows(e.getKey());
            } catch (RuntimeException ex) {
                log.warn("扫半成品反查混料记录失败:单号={} 原因={}", e.getKey(), ex.getMessage());
                continue;
            }
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("单据编号", trim(sheet.get("单据编号")));
            d.put("工单号", trim(sheet.get("工单号")));
            d.put("工单行号", intOf(sheet.get("工单行号")));
            d.put("产品名称", trim(sheet.get("产品名称")));
            d.put("产品编号", trim(sheet.get("产品编号")));
            d.put("车间", trim(sheet.get("车间")));
            d.put("配料人", trim(sheet.get("配料人")));
            d.put("确认人", trim(sheet.get("确认人")));
            d.put("开始时间", trim(sheet.get("开始时间")));
            d.put("结束时间", trim(sheet.get("结束时间")));
            d.put("转速", trim(sheet.get("转速")));
            d.put("物料水分", trim(sheet.get("物料水分")));
            d.put("配方版本号", trim(sheet.get("配方版本号")));
            // 2026-12-07 用户口径「投料明细没有把混料记录的明细数据全部显示出来(如比例那些)」:
            // 手机页要摆「应投合计 / 实投合计」,这里必须一起带出去(原来只挑了抬头字段,合计被丢掉)
            d.put("计划用量合计", sheet.get("计划用量合计"));
            d.put("实际用量合计", sheet.get("实际用量合计"));
            d.put("件数", e.getValue().size());
            d.put("件", e.getValue());
            d.put("明细", sheet.get("明细"));
            docs.add(d);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("物料编码", c);
        out.put("物料批次号", b);
        out.put("匹配方式", mode);
        out.put("件", pieces);
        out.put("单据", docs);
        return out;
    }

    /**
     * 本工单行**还没整单保存**的已扫料(重进页面恢复用 —— 手机熄屏/App 被杀不该把扫了一半的活丢掉)。
     *
     * @param orderNo 工单号
     * @param lineNo  工单行号
     * @return [{行id, 物料编号, 物料名称, 计划用量, 实际用量, 序号}]
     */
    public List<Map<String, Object>> draftRows(String orderNo, int lineNo) {        String woNo = trim(orderNo);
        if (woNo.isEmpty()) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, 序号, 物料编号, 物料名称, 计划用量, 实际用量 FROM dbo.wo_mixing_list"
                        + " WHERE 工单号 = ? AND 工单行号 = ? AND 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id", woNo, lineNo, MARK_DRAFT);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("行id", longOf(r.get("id")));
            v.put("序号", trim(r.get("序号")));
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名称", trim(r.get("物料名称")));
            v.put("计划用量", dbl(r.get("计划用量")));
            v.put("实际用量", dbl(r.get("实际用量")));
            out.add(v);
        }
        return out;
    }

    /**
     * 按混料单号取一张单(**《成型配料记录》纸面** + 明细页共用)。
     *
     * <p>2026-11-18 用户给了纸样:「这是混料打印的格式,按横板的 A4 打印」——
     * 纸面是《成型配料记录》(文件编码 YJ-QR-147),横板 A4:
     * <pre>
     *   序号 | 车间 | 产品编号 | 配方版本号 | 物料编号 | 物料名 | 添加比例 | 应投重量 |
     *   实投重量 | 物料批次 | 开始时间 | 结束时间 | 转速 | 配料批次号 | 物料水分 | 配料人 | 确认人
     * </pre>
     * 左四列与右七列在纸上是**纵向合并**的一格(整张单一行头 + N 行物料)。
     *
     * <p>各列取值:
     * <ul>
     *   <li>序号 ← **自动生**(当天的第几张混料单,见 {@link #docSeqOf});</li>
     *   <li>车间/产品编号 ← {@code plang.scx / plang.dm}(工单行,扫码带出);</li>
     *   <li>配方版本号 ← {@code wo_mixing_list.配方版本}(2026-12-06 起提交时写入《混料物料清单》版本号;
     *       老单据留空则回查清单版本号);</li>
     *   <li>添加比例 ← 该行 计划用量 / 本单 计划用量合计(与配方配料比同口径);</li>
     *   <li>应投重量 ← 计划用量;实投重量 ← 实际用量(电子秤);</li>
     *   <li>物料批次 ← 扫码时从物料码 {@code 存货编码|批号} 带下来的批号;</li>
     *   <li>开始/结束时间 ← 提交前手填的值(2026-12-06 图1 口径);老单据(列未填)退回
     *       「首笔扫码时间 / 保存时间」;</li>
     *   <li>转速 / 物料水分 ← 提交前手填;确认人 ← 「混料完成确认」扫码签名的人(**姓名**);
     *       配料批次号 ← 混料单号;配料人 ← 扫码创建人(**姓名**,账号存 asp_user1)。</li>
     * </ul>
     *
     * @param docNo 混料单号(PL…)
     */
    public Map<String, Object> docRows(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) throw new IllegalArgumentException("请提供混料单号");
        // 工艺参数列(2026-12-06 迁移新增)可能还没跟上(旧库/未跑迁移):按 paramCols() 决定取不取
        boolean pc = paramCols();
        List<Map<String, Object>> heads = jdbc.queryForList(
                "SELECT TOP 1 工单号, 工单行号, asp_user1, asp_time1, ISNULL(asp_print,0) AS 打印次数,"
                        + " 配方版本, ISNULL(物料批次,'') AS 物料批次"
                        + (pc ? ", 开始时间, 结束时间, 转速, 物料水分, 确认人" : "")
                        + batchSelectCols("")
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id", no);
        if (heads.isEmpty()) throw new IllegalArgumentException("没有找到混料单 " + no);
        Map<String, Object> h = heads.get(0);
        String woNo = trim(h.get("工单号"));
        int woLine = intOf(h.get("工单行号"));

        // 工单行:车间(生产线)/产品编号/产品名称;工单行不存在(历史数据)就留空,不让整张纸打不出来
        Map<String, Object> wo = null;
        if (!woNo.isEmpty()) {
            List<Map<String, Object>> woRows = jdbc.queryForList(
                    "SELECT TOP 1 scx, dm, mc FROM dbo.plang WHERE pl_no = ? AND pl_xc = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", woNo, woLine);
            if (woRows.isEmpty()) {
                woRows = jdbc.queryForList(
                        "SELECT TOP 1 scx, dm, mc FROM dbo.plang WHERE pl_no = ?"
                                + " AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY pl_xc", woNo);
            }
            if (!woRows.isEmpty()) wo = woRows.get(0);
        }

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT 序号, 物料编号, 物料名称, 计划用量, 实际用量, ISNULL(物料批次,'') AS 物料批次"
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY TRY_CAST(序号 AS int), id", no);

        // 添加比例的分母 = 本单应投合计(与配方「配料比」同口径;合计为 0 时整列留空)
        double planSum = 0;
        double realSum = 0;
        for (Map<String, Object> r : rows) {
            planSum += dbl(r.get("计划用量"));
            realSum += dbl(r.get("实际用量"));
        }

        // 明细页要显示「规格型号 / 计量单位」(与生产领料单同一口径):按混料物料清单补两份字典,
        // 清单里查不到就留空(历史单可能已经不在清单里了,不能因此让整张单打不开)
        Map<String, Map<String, Object>> bomIndex = new LinkedHashMap<>();
        for (Map<String, Object> b : bomRowsOf(wo == null ? "" : trim(wo.get("dm")))) {
            bomIndex.put(trim(b.get("物料编号")), b);
        }

        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            double plan = dbl(r.get("计划用量"));
            double real = dbl(r.get("实际用量"));
            Map<String, Object> bom = bomIndex.get(trim(r.get("物料编号")));
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("物料编号", trim(r.get("物料编号")));
            v.put("物料名", trim(r.get("物料名称")).isEmpty() ? trim(r.get("物料编号")) : trim(r.get("物料名称")));
            // 纸面「添加比例」按百分比印(18.67%);分母 0 ⇒ 空串,不印 "0.00%"
            v.put("添加比例", planSum > 0 ? pct(plan / planSum) : "");
            v.put("应投重量", num(plan));
            v.put("实投重量", num(real));
            v.put("物料批次", trim(r.get("物料批次")));
            v.put("规格型号", bom == null ? "" : trim(bom.get("规格型号")));
            v.put("单位", bom == null ? "" : trim(bom.get("单位")));
            // 兼容旧调用方(明细页/老的 7 列版式)的键:同一份数据换个名字
            v.put("材料名称", v.get("物料名"));
            v.put("请领数量", plan);
            v.put("实发数量", real);
            v.put("备注", trim(r.get("物料批次")));
            v.put("序号", trim(r.get("序号")));
            lines.add(v);
        }

        List<Map<String, Object>> times = jdbc.queryForList(
                "SELECT MIN(asp_time1) AS 开始时间, MAX(ISNULL(asp_time2, asp_time1)) AS 结束时间"
                        + " FROM dbo.wo_mixing_list WHERE 单据编号 = ?", no);
        Object rawStart = times.isEmpty() ? null : times.get(0).get("开始时间");
        // 2026-12-06:手填的开始/结束时间优先;没填(老单据)才退回「首笔扫码时间 / 保存时间」
        Object colStart = pc ? h.get("开始时间") : null;
        Object colEnd = pc ? h.get("结束时间") : null;
        String startAt = fmtTs(colStart != null ? colStart : rawStart);
        String endAt = fmtTs(colEnd != null ? colEnd : (times.isEmpty() ? null : times.get(0).get("结束时间")));
        // 配方版本号:提交时写入的清单版本;老单据没写就回查当前清单版本(取不到留空)
        String formulaVer = trim(h.get("配方版本"));
        if (formulaVer.isEmpty()) formulaVer = formulaVersionOf(woNo, woLine);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", PagePanelRegistry.MIX_SCAN);
        out.put("单据编号", no);
        // ↓ 纸面《成型配料记录》抬头
        out.put("标题", "成型配料记录");
        out.put("文件编码", "YJ-QR-147");
        out.put("序号", docSeqOf(no, colStart != null ? colStart : rawStart));
        out.put("工单号", woNo);
        out.put("工单行号", woLine);
        out.put("车间", wo == null ? "" : trim(wo.get("scx")));
        out.put("产品编号", wo == null ? "" : trim(wo.get("dm")));
        out.put("产品名称", wo == null ? "" : trim(wo.get("mc")));
        out.put("配方版本号", formulaVer);
        out.put("开始时间", startAt);
        out.put("结束时间", endAt);
        out.put("转速", pc ? trim(h.get("转速")) : "");
        // 2026-12-09:配料批次号改为「年月日+流水」(历史单据仍回退显示原混料单号),
        // 另外把这一锅投了多少 / 第几锅一起给页面与打印载荷
        String batchNo = trim(h.get("配料批次号"));
        out.put("配料批次号", batchNo.isEmpty() ? no : batchNo);
        out.put("混料重量", round4(h.get("混料重量")).doubleValue());
        out.put("混料批次", intOf(h.get("混料批次")));
        out.put("物料水分", pc ? trim(h.get("物料水分")) : "");
        // 2026-12-04 用户口径:「确认人和配料人都要是**姓名**,不是账号」——
        // 库里配料人存的是扫码账号(asp_user1),确认人 2026-12-04 起直接存姓名,
        // 但历史单可能存账号 ⇒ 两者都过一遍 realNameOf(查不到姓名就退回原值,历史单不留白)。
        out.put("配料人", realNameOf(trim(h.get("asp_user1"))));
        out.put("确认人", pc ? realNameOf(trim(h.get("确认人"))) : "");
        // ↓ 明细页/兼容用的抬头
        out.put("单据日期", startAt);
        // 保存时间(2026-12-07):电脑端「混料记录」用它判断「这是不是 2026-12-06 改造前的老单」
        // (老单的 转速/物料水分/物料批次 那时候还没开始采集,纸面那几格空是历史数据)。
        // 不能再用「确认人为空」当判据 —— 2026-12-07 起提交本来就不写确认人,得等「混料完成确认」才填。
        out.put("保存时间", fmtTs(times.isEmpty() ? null : times.get(0).get("结束时间")));
        out.put("部门", trim(h.get("asp_user1")));
        out.put("创建人", realNameOf(trim(h.get("asp_user1"))));
        out.put("打印次数", intOf(h.get("打印次数")));
        out.put("计划用量合计", num(planSum));
        out.put("实际用量合计", num(realSum));
        out.put("明细", lines);
        return out;
    }

    /** 百分比文案:0.1867 → "18.67%"(两位小数,与纸样一致) */
    private static String pct(double v) {
        return BigDecimal.valueOf(v * 100).setScale(2, RoundingMode.HALF_UP).toPlainString() + "%";
    }

    /** 重量文案:去掉无意义的尾随 0(86.172 / 21.04 / 100) */
    private static String num(double v) {
        return BigDecimal.valueOf(v).setScale(4, RoundingMode.HALF_UP)
                .stripTrailingZeros().toPlainString();
    }

    /**
     * 记一次打印(补打印也算):{@code asp_print + 1}。
     *
     * <p>打印失败不该回滚业务(前端打印是次要动作),故调用方吞异常;这里只负责计数。
     *
     * @param docNo 混料单号
     * @return 更新后的打印次数(0 = 单号不存在)
     */
    public int markPrinted(String docNo) {
        String no = trim(docNo);
        if (no.isEmpty()) return 0;
        try {
            jdbc.update("UPDATE dbo.wo_mixing_list SET asp_print = ISNULL(asp_print,0) + 1 WHERE 单据编号 = ?", no);
            Integer n = jdbc.queryForObject(
                    "SELECT MAX(ISNULL(asp_print,0)) FROM dbo.wo_mixing_list WHERE 单据编号 = ?", Integer.class, no);
            return n == null ? 0 : n;
        } catch (Exception e) {
            log.warn("混料单打印次数累加失败(不影响出纸):{}", e.getMessage());
            return 0;
        }
    }

    // ═══════════════════════ 小工具 ═══════════════════════

    /** 纸面时间文案:yyyy-MM-dd HH:mm(打印代理按空格折成两行;带秒/毫秒在现场纸上反而难看) */
    private static final DateTimeFormatter MIN_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /**
     * 工艺参数列是否已在库里(2026-12-06 迁移 {@code migrate-mix-record-params-20261206.sql})。
     *
     * <p>为什么要探测:这些列是「纸面补齐」新增的,老库/漏跑迁移的库上没有 ——
     * 直接写 {@code SET 开始时间 = ?} 会抛「列名无效」,表现是**整张单提交不了**,
     * 比纸上那五格留白严重得多。所以探一次(缓存住),缺列就退回旧口径并 warn 出迁移脚本名。
     */
    private volatile Boolean paramColsReady;

    private boolean paramCols() {
        Boolean ready = paramColsReady;
        if (ready != null) return ready;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('dbo.wo_mixing_list')"
                            + " AND name IN (N'开始时间', N'结束时间', N'转速', N'物料水分', N'确认人')",
                    Integer.class);
            ready = n != null && n >= 5;
        } catch (Exception e) {
            ready = false;
        }
        if (!ready) {
            log.warn("混料记录缺工艺参数列(开始时间/结束时间/转速/物料水分/确认人):"
                    + "请先执行 tools/migrate-mix-record-params-20261206.sql;本次按旧口径处理,纸上这五格留空");
        }
        paramColsReady = ready;
        return ready;
    }

    /**
     * 分批混料列({@code 配料批次号 / 混料重量 / 混料批次})是否已在库里
     * (2026-12-09 迁移 {@code migrate-mix-batch-no-20261209.sql})。
     *
     * <p>与 {@link #paramCols()} 同一个理由:缺列时直接 SELECT/UPDATE 会整页 500,
     * 后退口径(配料批次号回退单据编号、混料重量留空)比"混料记录打不开"好得多。
     */
    private volatile Boolean batchColsReady;

    private boolean batchCols() {
        Boolean ready = batchColsReady;
        if (ready != null) return ready;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('dbo.wo_mixing_list')"
                            + " AND name IN (N'配料批次号', N'混料重量', N'混料批次')",
                    Integer.class);
            ready = n != null && n >= 3;
        } catch (Exception e) {
            ready = false;
        }
        if (!ready) {
            log.warn("混料记录缺分批列(配料批次号/混料重量/混料批次):请先执行"
                    + " tools/migrate-mix-batch-no-20261209.sql;本次按旧口径处理(批次号回退单据编号)");
        }
        batchColsReady = ready;
        return ready;
    }

    /**
     * 记录/纸面查询里「分批」三列的 SELECT 片段(缺列时给常量,查询不 500)
     */
    private String batchSelectCols(String alias) {
        if (!batchCols()) return ", N'' AS 配料批次号, 0 AS 混料重量, 0 AS 混料批次";
        String a = alias == null || alias.isEmpty() ? "" : alias + ".";
        return ", ISNULL(" + a + "配料批次号,N'') AS 配料批次号, ISNULL(" + a + "混料重量,0) AS 混料重量,"
                + " ISNULL(" + a + "混料批次,0) AS 混料批次";
    }

    /** 分组查询(GROUP BY 单据编号)里「分批」三列的聚合片段 */
    private String batchAggCols(String alias) {
        if (!batchCols()) return ", N'' AS 配料批次号, 0 AS 混料重量, 0 AS 混料批次";
        String a = alias == null || alias.isEmpty() ? "" : alias + ".";
        return ", MAX(ISNULL(" + a + "配料批次号,N'')) AS 配料批次号,"
                + " MAX(ISNULL(" + a + "混料重量,0)) AS 混料重量,"
                + " MAX(ISNULL(" + a + "混料批次,0)) AS 混料批次";
    }

    /**
     * 「转速」的历史候选(手机端做成**可选可输**的下拉,2026-12-06 用户口径)。
     *
     * <p>为什么要候选:现场同一台机台的转速就那几个数(1200/1500…),每次手打容易打错一个 0;
     * 但又不该硬编码一份字典(不同车间型号不一样)⇒ 取**已用过的值**,同时允许自己输入新的。
     * 列不存在(迁移没跑)或查询出错一律回空列表,页面退化成纯输入框。
     */
    private List<String> speedOptions() {
        if (!paramCols()) return List.of();
        try {
            List<String> out = new ArrayList<>();
            for (String v : jdbc.queryForList(
                    "SELECT DISTINCT TOP 20 转速 FROM dbo.wo_mixing_list"
                            + " WHERE ISNULL(asp_cancel,'N') <> 'Y' AND LTRIM(RTRIM(ISNULL(转速,''))) <> ''"
                            + " ORDER BY 转速 DESC", String.class)) {
                String t = trim(v);
                if (!t.isEmpty()) out.add(t);
            }
            return out;
        } catch (Exception e) {
            log.warn("混料转速候选取数失败(页面退化成纯输入):{}", e.getMessage());
            return List.of();
        }
    }

    /** 纸面「序号」:**自动生** = 本单开始的当天,排在这张单之前的混料单数 + 1(取不到就给 1) */    private int docSeqOf(String docNo, Object anchor) {
        java.sql.Timestamp t = timestampOf(anchor);
        if (t == null) return 1;
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM (SELECT 单据编号, MIN(asp_time1) AS t FROM dbo.wo_mixing_list"
                            + " WHERE 标记 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + "   AND 单据编号 IS NOT NULL AND LTRIM(RTRIM(单据编号)) <> ''"
                            + "   AND 单据编号 <> ? GROUP BY 单据编号) g"
                            + " WHERE CAST(g.t AS date) = CAST(? AS date) AND g.t < ?",
                    Integer.class, MARK_SAVED, docNo, t, t);
            return (n == null ? 0 : n) + 1;
        } catch (Exception e) {
            log.warn("混料单序号推算失败(纸上按 1 印) 单号={} 原因={}", docNo, e.getMessage());
            return 1;
        }
    }

    /** 时间列 → 纸面文案;空值给空串 */
    private static String fmtTs(Object o) {
        java.sql.Timestamp ts = timestampOf(o);
        return ts == null ? "" : ts.toLocalDateTime().format(MIN_FMT);
    }

    /**
     * 手机端传来的时间文案 → Timestamp。
     *
     * <p>接受 {@code yyyy-MM-dd HH:mm}(时间控件)/ {@code yyyy-MM-dd HH:mm:ss} / {@code yyyy-MM-dd}
     * / ISO 的 {@code T} 分隔与 {@code /} 分隔;空串给 null(不覆盖库里的值)。
     */
    private static java.sql.Timestamp parseTs(Object v, String label) {
        String s = trim(v);
        if (s.isEmpty()) return null;
        String t = s.replace('T', ' ').replace('/', '-').trim();
        if (t.length() == 10) t = t + " 00:00:00";
        else if (t.length() == 16) t = t + ":00";
        try {
            return java.sql.Timestamp.valueOf(t);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException(label + "格式不对:" + s + "(应为 yyyy-MM-dd HH:mm)");
        }
    }

    private static <T> T first(List<T> list) {
        return list == null || list.isEmpty() ? null : list.get(0);
    }

    // ─────────────── 账号 → 姓名(纸面上的人一律印人名,不印登录账号) ───────────────

    /**
     * **账号 → 姓名**(`yj_user.real_name`)。
     *
     * <p>2026-12-04 用户口径:「确认人和配料人都要是**姓名**,不是账号」。项目里通用口径同
     * `ButtonService.realNameOf` / `QueryService.realNameOf`:**查不到姓名就退回账号本身**
     * (历史单据的制单账号可能已不在 `yj_user` 里,退回账号好过纸上留白)。
     *
     * @param account 登录账号({@code wo_mixing_list.asp_user1 / 确认人})
     * @return 姓名;空账号回空串
     */
    private String realNameOf(String account) {
        String acc = trim(account);
        if (acc.isEmpty()) return "";
        try {
            String name = first(jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(real_name,N'') FROM dbo.yj_user WHERE username = ?", String.class, acc));
            return name == null || name.trim().isEmpty() ? acc : name.trim();
        } catch (Exception e) {
            log.warn("混料记录取姓名失败(回退账号) 账号={} 原因={}", acc, e.getMessage());
            return acc;
        }
    }

    /**
     * **批量**账号 → 姓名(一次查完,列表页别在循环里逐行发 SQL)。
     *
     * <p>键统一按**小写账号**存:库里的账号大小写不统一(`Admin` / `admin` 并存),
     * SQL Server 的默认排序规则不区分大小写能查到,Java 的 Map 可区分 —— 所以两边都折成小写。
     *
     * @param accounts 出现的账号(可空、可重复、可含空串)
     * @return {小写账号 → 姓名};查不到姓名的账号不在 Map 里(取值处回退账号)
     */
    private Map<String, String> realNamesOf(java.util.Collection<String> accounts) {
        Map<String, String> out = new LinkedHashMap<>();
        java.util.Set<String> accs = new java.util.LinkedHashSet<>();
        for (String a : accounts) {
            String t = trim(a);
            if (!t.isEmpty()) accs.add(t);
        }
        if (accs.isEmpty()) return out;
        String in = String.join(",", java.util.Collections.nCopies(accs.size(), "?"));
        try {
            for (Map<String, Object> r : jdbc.queryForList(
                    "SELECT ISNULL(username,N'') AS acc, ISNULL(real_name,N'') AS name FROM dbo.yj_user"
                            + " WHERE username IN (" + in + ")", accs.toArray())) {
                String name = trim(r.get("name"));
                if (!name.isEmpty()) out.put(trim(r.get("acc")).toLowerCase(), name);
            }
        } catch (Exception e) {
            log.warn("混料记录批量取姓名失败(回退账号) 原因={}", e.getMessage());
        }
        return out;
    }

    /** 批量结果里取姓名:查不到退回账号本身(与 {@link #realNameOf} 同口径) */
    private static String nameOf(Map<String, String> names, String account) {
        String acc = trim(account);
        if (acc.isEmpty()) return "";
        String hit = names.get(acc.toLowerCase());
        return hit == null || hit.isEmpty() ? acc : hit;
    }

    private static String trim(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int intOf(Object o) {
        if (o instanceof Number n) return n.intValue();
        try {
            return (int) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static long longOf(Object o) {
        if (o instanceof Number n) return n.longValue();
        try {
            return (long) Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static Long longOrNull(Object o) {
        long v = longOf(o);
        return v > 0 ? v : null;
    }

    private static double dbl(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(trim(o));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static int nullToInt(Integer v) {
        return v == null ? 0 : v;
    }

    /** 数量统一按 4 位小数落地(与 decimal(18,8) 存储、界面显示一致,消掉浮点尾差) */
    private static BigDecimal round4(Object o) {
        return BigDecimal.valueOf(dbl(o)).setScale(4, RoundingMode.HALF_UP);
    }
}
