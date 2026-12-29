package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** 无数据库。以实际写入口检查工单限制、复称回退、重签和历史单据重试。 */
public class MixProductionGuardTest {
    private static final String USER = "operator";
    private static final String POT = "PL1";
    private static final String WO = "GD1";
    private static final int LINE = 3;

    private static void check(boolean ok, String detail) {
        if (!ok) throw new AssertionError(detail);
    }

    private static void reject(String reason, Runnable action) {
        try {
            action.run();
            throw new AssertionError("应拒绝 " + reason);
        } catch (IllegalStateException ex) {
            check(ex.getMessage().contains(reason), ex.getMessage());
        }
    }

    private static final class Db extends JdbcTemplate {
        String restriction = "", signer = "";
        int line = LINE, orderLocks, potLocks, writes, retries;
        boolean piece, consumed, pending, ambiguous;

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("AS 生产限制")) {
                check(sql.contains("UPDLOCK") && WO.equals(args[0]) && args[1].equals(LINE), sql);
                orderLocks++;
                return List.of(Map.of("生产限制", restriction));
            }
            if (sql.contains("FROM dbo.wo_mixing_list") && sql.contains("工单行id")) {
                check(POT.equals(args[0]) && sql.contains("标记='Y'"), sql);
                if (sql.contains("UPDLOCK")) potLocks++;
                return List.of(Map.of("id", 11L, "工单号", WO, "工单行号", line, "工单行id", 0));
            }
            if (sql.contains("SELECT DISTINCT 工单号,工单行号 FROM dbo.wo_mixing_list")) {
                check(POT.equals(args[0]) && !signer.isBlank(), "签名落库后才能重试结案");
                return List.of(Map.of("工单号", WO, "工单行号", LINE));
            }
            if (sql.startsWith("SELECT 工单号,工单行号 FROM dbo.wo_mixing_list"))
                return List.of(Map.of("工单号", WO, "工单行号", LINE));
            if (sql.startsWith("SELECT asp_user1 FROM dbo.wo_mixing_list"))
                return List.of(Map.of("asp_user1", USER));
            if (sql.contains("FROM dbo.wo_mix_weigh")) return List.of();
            if (sql.contains("FROM dbo.wo_semi_print")) {
                check(POT.equals(args[0]) && sql.contains("asp_cancel"), sql);
                return piece ? List.of(Map.of("id", 12L)) : List.of();
            }
            if (sql.contains("FROM dbo.wo_semi_weigh") && sql.contains("称量人"))
                return pending ? List.of(Map.of("行id", 13L, "重量", BigDecimal.ONE)) : List.of();
            throw new AssertionError(sql);
        }

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            if (sql.contains("SELECT 混料单号 FROM dbo.wo_semi_print")) return List.of(type.cast(POT));
            if (sql.startsWith("SELECT id FROM dbo.wo_semi_print WITH")) {
                check(sql.contains("UPDLOCK") && sql.contains("asp_cancel") && POT.equals(args[0]), sql);
                return piece ? List.of(type.cast(12L)) : List.of();
            }
            if (sql.contains("SELECT TOP 2 pl_xc"))
                return ambiguous ? List.of(type.cast(1), type.cast(LINE)) : List.of(type.cast(LINE));
            if (sql.startsWith("SELECT id FROM dbo.plang WITH")) return List.of(type.cast(101L));
            if (sql.contains("dbo.yj_user")) return List.of();
            if (sql.contains("SELECT p.id FROM dbo.plang p WITH")) {
                check(WO.equals(args[0]) && args[1].equals(LINE), "结案必须定位原工单行");
                retries++;
                return List.of();
            }
            throw new AssertionError(sql);
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            if (sql.contains("sp_getapplock")) return type.cast(0);
            if (sql.contains("确认人") && sql.contains("wo_mixing_list")) return type.cast(signer);
            if (sql.contains("wo_semi_weigh") && sql.contains("半成品件id IS NULL"))
                return type.cast(pending ? 1 : 0);
            throw new AssertionError(sql);
        }

        @Override public int update(String sql, Object... args) {
            writes++;
            if (sql.startsWith("UPDATE dbo.wo_semi_print")) {
                check(sql.contains("wo_frame_label") && sql.contains("领料单号"), sql);
                if (consumed) return 0;
                piece = false;
            } else if (sql.startsWith("UPDATE dbo.wo_semi_weigh")) {
                pending = false;
            } else if (sql.contains("确认人=NULL")) {
                check(!piece && !pending && POT.equals(args[2]) && sql.contains("asp_cancel"), sql);
                signer = "";
            } else if (sql.contains("SET 确认人 = ?")) {
                check(piece && !pending && signer.isEmpty() && POT.equals(args[3]), sql);
                signer = args[0].toString();
            } else if (sql.startsWith("UPDATE dbo.wo_mixing_list SET asp_cancel='Y'")) {
                check(args[2].equals(221L), sql);
            } else throw new AssertionError(sql);
            return 1;
        }
    }

    public static void main(String[] args) {
        Db db = new Db();
        var mix = new MixScanService(db, new MixBomService(db));
        var semi = new SemiPrintService(db);
        var frame = new FrameLabelService(db);
        var scan = new FrameLabelService.Scan(WO, LINE, "A|L|10", 12L, "2", "request-12345");
        var row = Map.<String,Object>of("工单号", WO, "工单行号", LINE);
        var weigh = Map.<String,Object>of("混料单号", POT, "最后行id", 0, "重量", 10, "请求号", "id1");
        for (var reason : List.of("未排产", "已结案")) {
            db.restriction = reason;
            int before = db.orderLocks;
            reject(reason, () -> mix.saveScan(row, USER));
            reject(reason, () -> mix.saveDoc(row, USER));
            reject(reason, () -> semi.append(weigh, USER));
            reject(reason, () -> semi.weigh(weigh, USER));
            reject(reason, () -> semi.undoPiece(12L, USER));
            reject(reason, () -> mix.confirmDoc(POT, USER));
            reject(reason, () -> frame.print(scan, USER));
            check(db.orderLocks == before + 7 && db.potLocks == 0 && db.writes == 0, "守卫必须先于锁锅和写入");
        }
        db.signer = "已签名";
        check(Boolean.TRUE.equals(mix.confirmDoc(POT, USER).get("是否已确认过")) && db.writes == 0, "结案重试");
        db.pending = true;
        semi.undoLast(Map.of("混料单号", POT, "行id", 13), USER);
        check(!db.pending && db.writes == 1, "结案后允许清理未提交的最后一秤");

        db.restriction = "";
        db.piece = db.consumed = true;
        reject("已领走", () -> semi.undoPiece(12L, USER));
        check(!db.signer.isEmpty(), "已领用或灌料时不能撤回签名");
        db.consumed = false;
        check(semi.undoPiece(12L, USER) == 1 && db.signer.isEmpty() && !db.piece, "重称须撤回原签名");
        reject("复称", () -> mix.confirmDoc(POT, USER));
        db.piece = db.pending = true;
        reject("复称", () -> mix.confirmDoc(POT, USER));
        db.pending = false;
        check(USER.equals(mix.confirmDoc(POT, USER).get("确认人")) && db.retries == 1, "重称后重新确认");
        check(USER.equals(mix.confirmDoc(POT, "other").get("确认人")) && db.retries == 1, "重复确认保留签名");
        check(mix.undoScan(221L, 0L, "other") == 0 && db.retries == 1, "撤回不成功不重试");
        check(mix.undoScan(221L, 0L, USER) == 1 && db.retries == 2, "撤回未提交投料后重试结案");
        db.line = 0;
        check(SemiReweigh.lockActivePot(db, POT) == LINE, "旧锅次按唯一工单行定位");
        db.ambiguous = true;
        reject("请指定工单行", () -> SemiReweigh.lockActivePot(db, POT));
        System.out.println("[PASS] MixProductionGuardTest");
    }
}
