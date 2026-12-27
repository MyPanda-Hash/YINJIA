import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.service.ProductionSettingsService;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;
import java.util.List;
import java.util.UUID;

/** 与 WoPickRollbackTest 一起编译。沿用其本机测试账套白名单、外层回滚和库存、领料行数核对。 */
public class WoPickUpstreamRollbackTest {
    private final String no = "GD-" + UUID.randomUUID().toString().substring(0, 10);
    private final JdbcTemplate db;
    private final MobilePickController pick;

    WoPickUpstreamRollbackTest(JdbcTemplate db, MobilePickController pick) {
        this.db = db;
        this.pick = pick;
    }

    public static void main(String[] args) {
        WoPickRollbackTest.run((ctx, db) ->
                new WoPickUpstreamRollbackTest(db, ctx.getBean(MobilePickController.class)).exercise());
    }

    private int residue() {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM dbo.plang WHERE pl_no=?)
                     + (SELECT COUNT(*) FROM dbo.plang_pc WHERE pl_no=?)
                     + (SELECT COUNT(*) FROM dbo.bs_route WHERE 工艺路线编码=?)
                     + (SELECT COUNT(*) FROM dbo.wo_bom WHERE 工单号=?)
                     + (SELECT COUNT(*) FROM dbo.scjl WHERE gldh=?)
                     + (SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 工单号=?)
                """, Integer.class, no, no, no, no, no, no);
    }

    private void seed() {
        ProductionSettingsService.save(db, Map.of("允许超产比例", 10), "admin");
        db.update("""
                INSERT INTO dbo.bs_route(工艺路线编码,工艺路线名称,工序编码,工序名称,加工顺序,换算率,状态,asp_cancel)
                VALUES (?,N'请领回归','OP-CX',N'成型',1,1,N'启用','N'),
                       (?,N'请领回归','OP-QT',N'切炭',2,2,N'启用','N'),
                       (?,N'请领回归','OP-ZZ',N'组装',3,1,N'启用','N')
                """, no, no, no);
        for (int line : List.of(1, 2)) {
            db.update("""
                    INSERT INTO dbo.plang(comm,pl_no,pl_xc,pl_date,dm,mc,pl_sl,scx,工艺路线,asp_cancel)
                    VALUES ('0',?,?,GETDATE(),?,N'请领回归',500,N'成型1线',?,'N')
                    """, no, line, no, no);
            db.update("""
                    INSERT INTO dbo.plang_pc(comm,pl_no,pl_xc,plang_id,dm,scx,asp_cancel)
                    SELECT comm,pl_no,pl_xc,id,dm,scx,'N' FROM dbo.plang WHERE pl_no=? AND pl_xc=?
                    """, no, line);
            db.update("""
                    INSERT INTO dbo.wo_bom(工单号,工单行id,工单行号,产品编码,行序,子件编码,子件名称,计量单位,标准用量)
                    SELECT pl_no,id,pl_xc,dm,1,?,N'请领回归件',N'支',2 FROM dbo.plang WHERE pl_no=? AND pl_xc=?
                    """, no, no, line);
        }
    }

    private void report(int line, String op, int qty, String suffix, String approved) {
        db.update("""
                INSERT INTO dbo.scjl(comm,sc_no,gldh,gd_id,gxdm,sl,wgzt,asp_cancel)
                SELECT comm,?,pl_no,id,?,?,?,'N' FROM dbo.plang_pc WHERE pl_no=? AND pl_xc=?
                """, no + suffix, op, qty, approved, no, line);
    }

    private Map<String,Object> sheet(int line, int cut, int limit, int left) {
        var data = pick.pickSheet(no, line).getData();
        var basis = (Map<?,?>) data.get("请领依据");
        var row = WoPickRollbackTest.row(data, no);
        WoPickRollbackTest.check("切炭".equals(basis.get("上道工序"))
                && ((Number) basis.get("上道已报工")).doubleValue() == cut
                && ((Number) basis.get("上道折成品")).doubleValue() == cut / 2d
                && ((Number) basis.get("请领基数")).doubleValue() == limit / 2d
                && WoPickRollbackTest.value(row, "总需求数量") == 1000
                && WoPickRollbackTest.value(row, "请领上限") == limit
                && WoPickRollbackTest.value(row, "剩余数量") == left, "第 " + line + " 行 " + basis + row);
        return data;
    }

    private void submit(Map<String,Object> data, int qty) {
        pick.generateBatch(Map.of("woNo", no, "line", 1, "申请版本", data.get("申请版本"), "打印", false,
                "行", List.of(Map.of("物料编码", no, "数量", qty))));
    }

    private void exercise() {
        WoPickRollbackTest.check(residue() == 0 && db.queryForObject("SELECT @@TRANCOUNT", Integer.class) > 0,
                "须在测试事务内使用全新工单号");
        double percent = ProductionSettingsService.overPercent(db);
        db.execute("SAVE TRANSACTION beforeUpstreamPick");
        try {
            seed();
            submit(sheet(1, 0, 1100, 1100), 1100);
            report(2, "切炭", 1030, "A", "Y");
            report(1, "成型", 515, "B", "Y");
            report(1, "切炭", 960, "C", "Y");
            report(1, "切炭", 60, "D", null);
            sheet(2, 1030, 1133, 1133);
            sheet(1, 960, 1100, 0);
            db.update("UPDATE dbo.scjl SET wgzt='Y' WHERE gldh=? AND sc_no=?", no, no + "D");
            var earned = sheet(1, 1020, 1122, 22);
            WoPickRollbackTest.reject(() -> submit(earned, 23), "超出可请领");
            // 复现手机撤回后的报工状态，已打开的超额申请必须在锁内再核算。
            db.update("UPDATE dbo.scjl SET wgzt=NULL,asp_cancel='Y' WHERE gldh=? AND sc_no=?", no, no + "D");
            sheet(1, 960, 1100, 0);
            WoPickRollbackTest.reject(() -> submit(earned, 22), "进度已变化");
            report(1, "切炭", 60, "E", "Y");
            submit(sheet(1, 1020, 1122, 22), 22);
            sheet(1, 1020, 1122, 0);
            // 比例收紧不作废原申请，新的上限仍按已审实绩放宽。
            ProductionSettingsService.save(db, Map.of("允许超产比例", 0), "admin");
            sheet(1, 1020, 1020, 0);
            sheet(2, 1030, 1030, 1030);
        } finally {
            db.execute("ROLLBACK TRANSACTION beforeUpstreamPick");
            WoPickRollbackTest.check(residue() == 0 && ProductionSettingsService.overPercent(db) == percent,
                    "请领测试未清理或比例未恢复");
        }
        System.out.println("PASS 组装请领关联前道已审折成品，跨行、待审、撤回、比例、分批及旧版本，残留 0");
    }
}
