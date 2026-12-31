package com.yinjia.mes.service;

import com.yinjia.mes.controller.FrameLabelController;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

/** 离线运行 main。模拟其他工位在扫码和打印之间换单，检查拒绝时没有分配批次或写入框标。 */
public final class FrameLabelServiceTest {
    private static final class Db extends JdbcTemplate {
        String previous;
        boolean locked, matched;
        int allocations, writes;

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("AS 生产限制")) return List.of(Map.of("生产限制",""));
            if (sql.contains("TABLOCKX")) {
                locked = true;
                return List.of();
            }
            if (sql.contains("FROM dbo.wo_semi_print")) {
                check(locked == sql.contains("UPDLOCK"));
                matched = true;
                return List.of(Map.of("混料单号","PL2", "工单号","WO1", "工单行号",2,
                        "产品编码","P", "配料批次号","BATCH", "半成品件id",42L));
            }
            if (sql.contains("TOP 1 f.混料单号")) {
                check(matched && args.length == 1 && "WO1".equals(args[0]));
                check(sql.contains("b.工单号=?") && sql.contains("b.asp_cancel='N'")
                        && sql.contains("f.asp_cancel='N'") && sql.contains("f.框序号=1")
                        && sql.contains("f.打印次数>0") && sql.contains("ORDER BY f.id DESC"));
                matched = false;
                return previous == null ? List.of() : List.of(Map.of("混料单号",previous));
            }
            if (sql.contains("FROM dbo.wo_carb_batch")) {
                allocations++;
                return List.of();
            }
            if (sql.contains("TOP 20") && sql.contains("AND f.单据编号=?"))
                return List.of(Map.of("单据编号",args[0]));
            throw new AssertionError(sql);
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            return type.cast(1);
        }

        @Override public int update(String sql, Object... args) {
            check(sql.contains("INSERT dbo.wo_carb_batch"));
            writes++;
            return 1;
        }

        @Override public int[] batchUpdate(String sql, List<Object[]> rows) {
            check(sql.contains("INSERT dbo.wo_frame_label") && rows.size() == 2);
            check(rows.stream().allMatch(row -> "PL2".equals(row[4]) && Long.valueOf(42).equals(row[5])));
            writes++;
            return new int[]{1,1};
        }
    }

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    private static void run(String previous, String from, String to, int expected) {
        var db = new Db();
        var controller = new FrameLabelController(new FrameLabelService(db),new PanelPermissionService(db,null) {
            @Override public void requirePanelView(String panel) {}
            @Override public void requireAnyPerm(String panel, String action, String... words) {}
        });
        var input = new FrameLabelService.Scan(" WO1 ",2,"P|BATCH|5|B42",42,"2","request-0001",from,to);
        db.previous = previous == null ? null : "PL1 ";
        var scan = controller.scan(input).getData();
        check((previous == null ? "" : "PL1").equals(scan.get("上次混料单号")));
        db.previous = previous;
        var result = controller.print(input,() -> "operator");
        check(db.locked && !db.matched && result.getCode() == expected);
        if (expected == 409) {
            check("混料编号已更换，请核对后再打印".equals(result.getMessage()));
            check(result.getData().equals(Map.of("上次混料单号",previous,"本次混料单号","PL2")));
            check(db.allocations == 0 && db.writes == 0);
        } else {
            check(db.allocations == 1 && db.writes == 2 && result.getData().containsKey("单据编号"));
        }
    }

    public static void main(String[] args) {
        run(null,null,null,200);             // 首次打印
        run("PL2",null,null,200);            // 同单换袋
        run("PL1",null,null,409);            // 换单未确认
        run("PL1","PL1","PL3",409);          // 确认的本次单号与实际袋码不符
        run("PL3","PL1","PL2",409);          // 其他工位已打印，原确认失效
        run("PL3","PL3","PL2",200);          // 按最新单号重新确认
        System.out.println("PASS: frame label mix confirmation");
    }
}
