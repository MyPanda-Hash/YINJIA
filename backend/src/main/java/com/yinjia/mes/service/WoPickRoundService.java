package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * 混料领料**轮次台账** {@code wo_pick_round}(2026-12-11,方案 v4.4 §3.3.1 / §3.3.2)。
 *
 * <h3>为什么需要它(不建行不行)</h3>
 * 台账 {@code wo_pick_doc} 只有**一个** {@code 领料单号},而且是在生成台账那一刻从号池**预留**的
 * ({@code formNo.next()} → 写进台账,提交时才用它建材料出库单)。而混料的口径是
 * 「**一张完整领料单,他们应该可以多次领料**」—— 现场实测 {@code LL-2026-12-0003} 一次就生成了
 * 完整需求(583/374/418/120 kg),只领了 1 kg/项 ⇒ 提交后立刻「已完成 4/4」,**再也领不了**。
 * 多轮就必然要多张单号,所以每轮单独记一行:轮次 / 领料单号 / 数量合计 / 幂等键。
 *
 * <p>⚠ 不把多张单号拼进台账:仓库里 {@code plang.ll_no2} 已经是这种"单号串",400 字上限、
 * 只留最近几张,查询和打印都别扭 —— 不再复制这个写法。
 *
 * <h3>本类负责什么 / 不负责什么</h3>
 * 只写这张台账与出库单删除(作废)时的回退。弃审保留草稿，仍占用本轮数量。**不写库存、不建单**:
 * 材料出库单仍由 {@code MobilePickController.submit} 走 {@code ButtonService} 建**草稿**,
 * 库存要等仓管在「生产领料单」面板审核时才由 {@link StockLedgerService} 按
 * {@code kucun(物料,仓库,批号)} 扣。所以本类不改变库存批次追溯的任何验收口径。
 */
@Service
public class WoPickRoundService {

    private static final Logger log = LoggerFactory.getLogger(WoPickRoundService.class);

    private final JdbcTemplate jdbc;

    public WoPickRoundService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 一轮(给接口/页面下发用)。
     *
     * @param id       主键
     * @param docId    台账id({@code wo_pick_doc.id})
     * @param seq      轮次(1,2,3…)
     * @param outNo    本轮的材料出库单号(每轮一张)
     * @param qty      本轮出库数量合计(**只有本次的量**,不是累计)
     * @param submitBy 提交人
     * @param submitAt 提交时间(格式 yyyy-MM-dd HH:mm:ss;空 = "")
     * @param canceled 该轮是否已作废(出库单被作废 ⇒ Y,数量已回退)
     */
    public record Round(long id, long docId, int seq, String outNo, double qty,
                        String submitBy, String submitAt, boolean canceled) { }

    /** 轮次表在不在(迁移没跑时降级:混料退回"单轮"行为,不让页面 500) */
    public boolean tableReady() {
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_round','U') IS NULL THEN 0 ELSE 1 END", Integer.class);
            return n != null && n == 1;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** 某台账的所有轮次(含已作废的,前端要能看出"这轮不算了");按轮次升序 */
    public List<Round> ofDoc(long docId) {
        if (docId <= 0 || !tableReady()) return List.of();
        List<Round> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList(
                "SELECT id, 台账id, 轮次, ISNULL(领料单号,N'') AS 领料单号, ISNULL(数量合计,0) AS 数量合计,"
                        + " ISNULL(提交人,N'') AS 提交人,"
                        + " CONVERT(varchar(19), 提交时间, 120) AS 提交时间,"
                        + " ISNULL(asp_cancel,'N') AS asp_cancel"
                        + " FROM dbo.wo_pick_round WHERE 台账id = ? ORDER BY 轮次, id", docId)) {
            out.add(new Round(
                    toLong(r.get("id")), toLong(r.get("台账id")), toInt(r.get("轮次")),
                    str(r.get("领料单号")), num(r.get("数量合计")),
                    str(r.get("提交人")), str(r.get("提交时间")),
                    "Y".equalsIgnoreCase(str(r.get("asp_cancel")))));
        }
        return out;
    }

    /**
     * 原提交人近七天被删除、仍需处理的轮次。详情页传台账 id 也必须限定当前账号。
     * 旧轮次可能在新一轮提交后才删除，因此判断是否重提要按删除时间。手工结单在删除后
     * 发生，表示现场已决定停止领料，不再提醒。仅弃审时轮次保持有效，不产生通知。
     */
    public List<Map<String, Object>> withdrawals(String user, Long docId) {
        String account = str(user);
        if (account.isEmpty() || (docId != null && docId <= 0)) return List.of();
        String sql = """
                SELECT r.台账id, r.id AS 轮次id, r.领料单号, r.轮次, d.工单号, d.工单行号,
                       CONVERT(varchar(23),r.asp_time2,121) AS 撤回时间,
                       d.状态, ISNULL(d.完成方式,N'') AS 完成方式,
                       ISNULL(d.领料类型,N'组装') AS 领料类型, ISNULL(d.批次号,1) AS 批次号
                FROM dbo.wo_pick_round r
                JOIN dbo.wo_pick_doc d ON d.id=r.台账id
                WHERE r.提交人=? AND r.asp_cancel='Y' AND r.asp_time2>=DATEADD(day,-7,SYSDATETIME())
                  AND ISNULL(d.asp_cancel,'N')<>'Y'
                  AND (d.状态=N'未完成' OR (d.状态=N'已完成' AND d.完成方式=N'结单'
                       AND (d.提交时间 IS NULL OR d.提交时间<=r.asp_time2)))
                  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_round nextRound
                                  WHERE nextRound.台账id=r.台账id AND nextRound.提交时间>r.asp_time2)
                  AND EXISTS (SELECT 1 FROM dbo.plang p WHERE p.pl_no=d.工单号 AND p.pl_xc=d.工单行号
                              AND ISNULL(p.asp_cancel,'N')<>'Y' AND %s)
                """.formatted(PlangClose.notClosed("p"));
        if (docId != null) sql += " AND r.台账id=?";
        sql += " ORDER BY r.asp_time2 DESC,r.id DESC";
        return docId == null ? jdbc.queryForList(sql, account) : jdbc.queryForList(sql, account, docId);
    }

    /** 某台账**有效轮次**的累计已提交量(Σ 数量合计,不含已作废) */
    public double submittedTotal(long docId) {
        double t = 0;
        for (Round r : ofDoc(docId)) if (!r.canceled()) t += r.qty();
        return round4(t);
    }

    /**
     * 按**出库单号**找那一轮(扫码定位第 5 段 / 列表按任意一轮单号查 / 打印按本轮取数都要它)。
     *
     * @return 没有则 null
     */
    public Round byOutNo(String outNo) {
        String no = outNo == null ? "" : outNo.trim();
        if (no.isEmpty() || !tableReady()) return null;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 id, 台账id, 轮次, ISNULL(领料单号,N'') AS 领料单号, ISNULL(数量合计,0) AS 数量合计,"
                        + " ISNULL(提交人,N'') AS 提交人, CONVERT(varchar(19), 提交时间, 120) AS 提交时间,"
                        + " ISNULL(asp_cancel,'N') AS asp_cancel"
                        + " FROM dbo.wo_pick_round WHERE 领料单号 = ? ORDER BY 轮次 DESC, id DESC", no);
        if (rows.isEmpty()) return null;
        Map<String, Object> r = rows.get(0);
        return new Round(toLong(r.get("id")), toLong(r.get("台账id")), toInt(r.get("轮次")),
                str(r.get("领料单号")), num(r.get("数量合计")), str(r.get("提交人")),
                str(r.get("提交时间")), "Y".equalsIgnoreCase(str(r.get("asp_cancel"))));
    }

    /** 该台账有效轮次次数(0 = 还没提交过 / 老数据) */
    public int activeCount(long docId) {
        int n = 0;
        for (Round r : ofDoc(docId)) if (!r.canceled()) n++;
        return n;
    }

    /** 下一个轮次号 = 现有最大(含已作废)+ 1(作废不重排,避免单号与轮次错位) */
    public int nextSeq(long docId) {
        if (docId <= 0 || !tableReady()) return 1;
        Integer n = jdbc.queryForObject(
                "SELECT ISNULL(MAX(轮次),0) + 1 FROM dbo.wo_pick_round WHERE 台账id = ?", Integer.class, docId);
        return n == null || n < 1 ? 1 : n;
    }

    /**
     * 查幂等键:同一个 {@code roundToken} 只能建一轮(方案 §3.3.2)。
     *
     * @return 已建的那一轮(连点/重试/断网重发直接返回它),没有则 null
     */
    public Round byToken(long docId, String token) {
        String t = token == null ? "" : token.trim();
        if (t.isEmpty() || docId <= 0 || !tableReady()) return null;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP 1 id, 台账id, 轮次, ISNULL(领料单号,N'') AS 领料单号, ISNULL(数量合计,0) AS 数量合计,"
                        + " ISNULL(提交人,N'') AS 提交人, CONVERT(varchar(19), 提交时间, 120) AS 提交时间,"
                        + " ISNULL(asp_cancel,'N') AS asp_cancel"
                        + " FROM dbo.wo_pick_round WHERE 台账id = ? AND 幂等键 = ? ORDER BY id", docId, t);
        if (rows.isEmpty()) return null;
        Map<String, Object> r = rows.get(0);
        return new Round(toLong(r.get("id")), toLong(r.get("台账id")), toInt(r.get("轮次")),
                str(r.get("领料单号")), num(r.get("数量合计")), str(r.get("提交人")),
                str(r.get("提交时间")), "Y".equalsIgnoreCase(str(r.get("asp_cancel"))));
    }

    /**
     * 记一轮提交。
     *
     * <p>⚠ 必须在**同一个事务**里、台账行已用 {@code WITH (UPDLOCK, ROWLOCK)} 锁住之后调用
     * (方案 §3.3.2「一轮一个事务」)。撞 {@code UX_wo_pick_round_token} 时抛异常,
     * 调用方应按 {@link #byToken} 回落到已建的那一轮。
     *
     * @return 本轮主键
     */
    public long append(long docId, int seq, String outNo, double qty, String token, String user) {
        if (!tableReady()) {
            log.warn("wo_pick_round 表不存在(迁移未执行?),轮次未落库:台账={} 单号={}", docId, outNo);
            return 0;
        }
        jdbc.update("INSERT INTO dbo.wo_pick_round"
                        + " (台账id, 轮次, 领料单号, 数量合计, 幂等键, 提交人, 提交时间,"
                        + "  asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel)"
                        + " VALUES (?,?,?,?,?,?,SYSDATETIME(),?,SYSDATETIME(),?,SYSDATETIME(),'N')",
                docId, Math.max(1, seq), outNo, round4(qty),
                token == null || token.isBlank() ? null : token.trim(), user, user, user);
        Long id = jdbc.queryForObject(
                "SELECT TOP 1 id FROM dbo.wo_pick_round WHERE 台账id = ? AND 轮次 = ?",
                Long.class, docId, Math.max(1, seq));
        return id == null ? 0 : id;
    }

    /**
     * 重算该台账每行的 {@code 已提交数量}(2026-12-11)。
     *
     * <p>为什么用"重算"而不是"提交时 += / 作废时 −=":轮次行只记**整单数量合计**,
     * 按物料的那一份只有出库明细知道;增量式的加减一旦中间错一次(并且没有事务包住某一步)
     * 就再也回不到正确值。这里直接从**有效轮次**的明细重算,永远和轮次表一致:
     * <pre>
     *   已提交数量(某物料) = Σ(未作废轮次的出库明细里该物料的数量)
     * </pre>
     * 提交后调用一次、作废回退后调用一次 —— 两个方向都走同一条算式。
     *
     * @param docId 台账id({@code wo_pick_doc.id})
     */
    public int recalcSubmitted(long docId) {
        if (docId <= 0 || !tableReady()) return 0;
        return recalcKnownRounds(docId);
    }

    private int recalcKnownRounds(long docId) {
        try {
            return jdbc.update(
                    "UPDATE x SET x.已提交数量 = ISNULL(("
                            + "  SELECT SUM(ISNULL(l.数量,0))"
                            + "    FROM dbo.wo_pick_round r"
                            + "    JOIN dbo.bd_material_out h ON h.单据编号 = r.领料单号"
                            + "    JOIN dbo.bl_material_out l ON l.单据编号 = h.单据编号 AND ISNULL(l.asp_cancel,'N') <> 'Y'"
                            + "   WHERE r.台账id = x.单头id AND ISNULL(r.asp_cancel,'N') <> 'Y'"
                            + "     AND COALESCE(NULLIF(l.原物料编号,N''),l.材料编码,N'') = ISNULL(x.物料编码,N'')), 0)"
                            + "  FROM dbo.wo_pick_line x WHERE x.单头id = ? AND ISNULL(x.asp_cancel,'N') <> 'Y'",
                    docId);
        } catch (RuntimeException e) {
            throw new IllegalStateException("重算领料累计失败，台账 " + docId,e);
        }
    }

    /** 列表批删不经 callButton，每张生产领料单单独保证状态、已发数量与重开在同一个事务内。 */
    @Transactional
    public Map<String,Object> deleteDraft(String no, Supplier<Map<String,Object>> delete) {
        lockDraft(no);
        return delete.get();
    }

    /**
     * 手机单按工单行、请领单、单据状态的顺序加锁。删除与重新保存、提交审批、直接审核
     * 必须在同一把锁内检查草稿状态，避免删除后另一人凭旧状态复活单据。
     */
    public void lockDraft(String no) {
        var rows = jdbc.queryForList("""
                SELECT TOP (2) r.台账id,d.工单号,d.工单行号 FROM dbo.wo_pick_round r
                LEFT JOIN dbo.wo_pick_doc d ON d.id=r.台账id WHERE r.领料单号=?
                """, no);
        if (rows.isEmpty()) return;
        if (rows.size() != 1 || rows.getFirst().get("工单号") == null)
            throw new IllegalStateException("领料单 " + no + " 关联的请领单异常，请核对领料轮次");
        var row = rows.getFirst();
        // 撤销排产后也允许清理草稿，不要求工单仍可发料。
        jdbc.queryForList("SELECT id FROM dbo.plang WITH (UPDLOCK,ROWLOCK)"
                + " WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'",
                row.get("工单号"), row.get("工单行号"));
        jdbc.queryForList("SELECT id FROM dbo.wo_pick_doc WITH (UPDLOCK,ROWLOCK) WHERE id=?", row.get("台账id"));
        var status = jdbc.queryForList("SELECT canceled FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE panel_code=N'MATERIAL_OUT' AND doc_no=?", no);
        if (!status.isEmpty() && "Y".equals(str(status.getFirst().get("canceled"))))
            throw new IllegalStateException("领料单 " + no + " 已作废，请刷新后重试");
    }

    /**
     * 出库单**作废**后回退这一轮(方案 §2.4.2 的"草稿作废"路径)。
     *
     * <p>作废 = 这张单真的不存在了(草稿删除/整单作废)⇒ 该轮作废 + 数量回退 + 台账可重开。
     * 单号**保留不重号**(作废的单号不回收,回收会让历史纸面与台账对不上)。
     *
     * @param outNo 出库单号(= 某一轮的领料单号)
     * @param user  操作人
     * @return 受影响的台账id(0 = 这张单不是手机扫码领料建的 / 已经回退过)
     */
    public long cancelByOutNo(String outNo, String user) {
        String no = outNo == null ? "" : outNo.trim();
        if (no.isEmpty()) return 0;
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP (2) id, 台账id FROM dbo.wo_pick_round WITH (UPDLOCK,ROWLOCK)"
                        + " WHERE 领料单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC", no);
        if (rows.isEmpty()) return 0;
        if (rows.size() != 1) throw new IllegalStateException("领料单 " + no + " 关联了多个有效轮次，不能删除");
        long roundId = toLong(rows.get(0).get("id"));
        long docId = toLong(rows.get(0).get("台账id"));
        int n = jdbc.update("UPDATE dbo.wo_pick_round SET asp_cancel = 'Y', asp_user2 = ?,"
                + " asp_time2 = SYSDATETIME() WHERE id = ? AND ISNULL(asp_cancel,'N') <> 'Y'", user, roundId);
        if (n == 0) return 0;
        // 数量回退:按"有效轮次"重算,不是简单减法(见 recalcSubmitted 的说明)
        recalcKnownRounds(docId);
        log.info("[领料轮次回退] 出库单 {} 作废 → 台账 {} 的轮次已置作废(已提交数量已重算)", no, docId);
        return docId;
    }

    /**
     * 作废时把台账**重开**(组装回未完成 / 混料回未完成,除非是手工结单)。
     *
     * <p>调用顺序:先 {@link #cancelByOutNo} 回退轮次,再本方法重开台账 —— 一个事务内做完,
     * 避免"作废了台账、出库单还挂着"(方案 §3.5)。
     *
     * <p>🔴 还要**把作废掉的那个预留单号清掉**(2026-12-11 实测踩到):台账的 {@code 领料单号}
     * 是生单时从号池**预留**的,提交时沿用它建单。作废那张单只是软删(canceled='Y'),
     * 行还在;台账重开后若再提交,拿同一个号去"保存"会命中那张**已作废**的单
     * ⇒ 界面报「已作废单据不可审核」,这一批永远提交不上去。
     * 清空后由提交侧另取新号(见 {@code createMaterialOutFromPick} 对空号的兜底)。
     */
    public boolean onVoid(String outNo, WoPickDocService docs, String user) {
        String no = outNo == null ? "" : outNo.trim();
        if (no.isEmpty()) return false;
        long docId = cancelByOutNo(no, user);
        long targetId = docId;
        if (targetId <= 0) {
            WoPickDocService.PickDoc d = docs.findByOutNo(no);
            // 只有从未分轮的历史单才按头部单号回退。已作废轮次重复处理不可再次重开、清零。
            if (d != null && !jdbc.queryForList("SELECT TOP 1 id FROM dbo.wo_pick_round WHERE 台账id=?", d.id()).isEmpty())
                return false;
            targetId = d == null ? 0 : d.id();
        }
        if (targetId <= 0) return false;
        // 允许超发。删除较早轮次后，其余轮次仍可能已发齐；无轮次的老单仍按原逻辑恢复。
        boolean reopened = (docId <= 0 || !stillFulfilled(docId)) && docs.reopen(targetId, user);
        // 2026-12-11 二期(用户报障):作废/删除回退要把「本次(实领数量)」一起清零 ——
        //   只重开状态不清数量,手机端会继续显示「已领 50」,而且不用重新扫码就能再提交一次。
        //   只在**真的重开**了才清(重开 = 这张单原本已完成,行上的数量是提交前填的那份)。
        if (reopened) docs.clearPickedQty(targetId, user);
        releaseReservedNo(targetId, no, user);
        return reopened;
    }

    /** 使用刚按原料编码重算的数量（含替代料），逐项核对，超发不能抵其他物料的缺口。 */
    private boolean stillFulfilled(long docId) {
        return !jdbc.queryForList("""
                SELECT 单头id FROM dbo.wo_pick_line
                WHERE 单头id=? AND ISNULL(asp_cancel,'N')<>'Y'
                  AND UPPER(ISNULL(物料编码,N'')) NOT LIKE N'%**TB%'
                GROUP BY 单头id
                HAVING SUM(ISNULL(需求数量,0))>0
                   AND MAX(CASE WHEN ISNULL(已提交数量,0)<ISNULL(需求数量,0) THEN 1 ELSE 0 END)=0
                """, docId).isEmpty();
    }

    /**
     * 若台账预留号已作废，显示剩余有效轮次的单号，没有时清空。
     *
     * @param docId 台账id
     * @param no    刚作废的出库单号
     */
    private void releaseReservedNo(long docId, String no, String user) {
        if (docId <= 0 || no == null || no.isBlank()) return;
        // 仅替换已删除的预留号，其他有效轮次的单号保持不变。没有剩余轮次时标量子查询返回 NULL。
        int n = jdbc.update("""
                UPDATE d SET 领料单号=(SELECT TOP 1 r.领料单号 FROM dbo.wo_pick_round r
                                   WHERE r.台账id=d.id AND r.asp_cancel='N' ORDER BY r.轮次 DESC,r.id DESC),
                             asp_user2=?,asp_time2=SYSDATETIME()
                FROM dbo.wo_pick_doc d WHERE d.id=? AND d.领料单号=?
                """, user, docId, no.trim());
        if (n > 0) log.info("[领料作废] 台账 {} 的预留单号 {} 已释放(下次提交另取新号)", docId, no);
    }

    /**
     * 作废/弃审前置守卫:这张出库单**已经有有效退料** ⇒ 拒绝(方案 §3.6 两处连带风险 1)。
     *
     * <p>为什么必须补:退料单**不在** {@code form_flow_link} 链上,所以
     * {@code ButtonService.ensureNoLiveDownstream} 抓不到 —— 可以作废一张已退过料的领料单,
     * 留下"料退回去了、领料单却不在了"的悬空台账。分批后单数变多,更容易踩。
     *
     * <p>判据:该单号**自己**在 {@code wo_pick_return} 里有有效退料记录;
     * 或者(按工单行退料的场景)该工单行的任何有效退料记录。后者交给控制器按 `(工单号,行号)` 查,
     * 这里只查单号这一层(够用且不会误伤别的工单行)。
     */
    public void ensureNoActiveReturn(String outNo) {
        ensureNoActiveReturn(outNo, false);
    }

    public void requireNoReturnForDelete(String outNo) {
        ensureNoActiveReturn(outNo, true);
    }

    private void ensureNoActiveReturn(String outNo, boolean deleting) {
        String no = outNo == null ? "" : outNo.trim();
        if (no.isEmpty()) return;
        Integer n;
        try {
            n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM dbo.wo_pick_return"
                            + " WHERE 领料单号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", Integer.class, no);
        } catch (RuntimeException e) {
            if (deleting) throw new IllegalStateException("无法核对领料单 " + no + " 的退料记录，删除已取消", e);
            // 退料台账不可用(迁移未跑)⇒ 与其它护栏同口径:只记 warn 不阻断
            log.warn("[作废守卫] 取退料台账失败,跳过校验 {} : {}", no, e.getMessage());
            return;
        }
        if (n != null && n > 0) {
            throw new IllegalStateException("领料单 " + no + " 已经退过料(" + n
                    + " 条有效退料记录),不能作废/弃审:请先作废对应的生产退料单,把已退数量放回来后再操作");
        }
    }

    private static long toLong(Object o) {
        if (o == null) return 0;
        try { return (long) Double.parseDouble(String.valueOf(o).trim()); } catch (RuntimeException e) { return 0; }
    }

    private static int toInt(Object o) {
        if (o == null) return 0;
        try { return (int) Double.parseDouble(String.valueOf(o).trim()); } catch (RuntimeException e) { return 0; }
    }

    private static double num(Object o) {
        if (o == null) return 0;
        try { return round4(Double.parseDouble(String.valueOf(o).trim())); } catch (RuntimeException e) { return 0; }
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static double round4(double v) {
        return Math.round(v * 10000d) / 10000d;
    }

    /** 给页面下发的轮次数组(键名与前端约定一致) */
    public List<Map<String, Object>> views(long docId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Round r : ofDoc(docId)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("轮次", r.seq());
            m.put("领料单号", r.outNo());
            m.put("数量合计", r.qty());
            m.put("提交人", r.submitBy());
            m.put("提交时间", r.submitAt());
            m.put("作废", r.canceled());
            out.add(m);
        }
        return out;
    }
}
