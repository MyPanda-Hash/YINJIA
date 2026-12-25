package com.yinjia.mes.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 纯离线回归，不连接数据库。JDK 25，编译后执行：
 * javac -parameters -encoding UTF-8 -cp "backend/target/classes;backend/target/dependency/*" -d backend/target/test-classes tools/verify/FinishReportDraftRegression.java
 * java -cp "backend/target/test-classes;backend/target/classes;backend/target/dependency/*" com.yinjia.mes.service.FinishReportDraftRegression
 */
public class FinishReportDraftRegression {
    private static final class FakeDb extends JdbcTemplate {
        List<Map<String,Object>> rows = List.of();
        List<String> writes = new ArrayList<>();
        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (!sql.contains("bl_finish_in") && !sql.contains("form_flow_link")) throw new AssertionError(sql);
            return rows;
        }
        @Override public int update(String sql, Object... args) {
            if (sql.contains("仓库") || !sql.contains("bl_finish_in")) throw new AssertionError(sql);
            if (sql.contains("SET 批次号=kept.批号")) writes.add("刷新首批" + args[2]);
            else writes.add(sql.contains("asp_cancel='Y'") ? "移除" + args[1] : args[0] + "/" + args[1] + "/" + args[2]);
            return 1;
        }
    }

    private static final class InspectionDb extends JdbcTemplate {
        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (!sql.contains("h.工单行号=p.pl_xc") || !sql.contains("h.批次号=p.批次号")
                    || !sql.contains("NOT EXISTS") || !sql.contains("NULLIF(LTRIM(RTRIM(h.批次号))")) {
                throw new AssertionError("检验单缺行级归属条件");
            }
            if (args.length==1) return List.of(Map.of("id",123L,"wo","GD","xc",2));
            if (!sql.contains("s.panel_code=?") || !sql.contains("s.stopped") || !sql.contains("s.canceled")
                    || !sql.contains("s.pending") || !sql.contains("s.shr") || !sql.contains("p.pl_xc=?")
                    || !sql.contains("p.pl_no=?") || (args.length==4 && !sql.contains("AND h.单据编号=?")))
                throw new AssertionError("缺少检验单状态或实际单号限制");
            if (!"QC_PROC_INSP".equals(args[0]) || !sql.contains("qc_proc_insp_head")
                    || !"GD".equals(args[1]) || !Integer.valueOf(2).equals(args[2])
                    || (args.length==4 && !"Q2".equals(args[3]))) return List.of();
            return List.of(Map.of("单据编号","Q2"));
        }
    }

    private static int checks;
    private static void require(boolean pass) {
        checks++;
        if (!pass) throw new AssertionError("失败 #" + checks);
    }
    private static void reject(Runnable action) {
        try { action.run(); } catch (IllegalStateException ok) { require(true); return; }
        throw new AssertionError("应当阻止过期入库单");
    }
    private static Map<String,Object> line(int id, String batch, int produced, int qty) {
        return Map.of("id", id, "inv","P","batch",batch,"produced",produced,"qty",qty);
    }
    public static void main(String[] args) {
        var db = new FakeDb();
        var canceled = new ArrayList<String>();
        var twoDays = List.of(line(1,"A",100,100),line(2,"B",80,80));
        db.rows = twoDays;
        FinishReportDraft.check(db,"FI","P",twoDays);
        reject(() -> FinishReportDraft.check(db,"FI","P", List.of()));
        reject(() -> FinishReportDraft.check(db,"FI","Q",twoDays));
        FinishReportDraft.reduce(db,List.of("FI"),List.of(),"u",canceled::add);
        require(canceled.equals(List.of("FI")) && db.writes.isEmpty());
        var reduced = List.of(line(2,"B",60,55));
        FinishReportDraft.reduce(db,List.of("FI"),reduced,"u",canceled::add);
        require(db.writes.equals(List.of("移除1","60/55/5","刷新首批A")) && canceled.size()==1);
        db.rows = List.of(line(3,"B",40,35));
        db.writes.clear();
        FinishReportDraft.reduce(db,List.of("FI"),reduced,"u",canceled::add);
        require(db.writes.isEmpty());
        FinishReportDraft.check(db,"FI","P",reduced);
        db.rows = List.of(line(4,"B",40,40),line(5,"B",30,30));
        reject(() -> FinishReportDraft.check(db,"FI","P",reduced));
        db.rows = List.of(line(4,"B",60,60));
        reject(() -> FinishReportDraft.check(db,"FI","P",reduced));
        db.rows = List.of(Map.of("autoDoc",0));
        require(!FinishReportDraft.isAutomatic(db,"FI","GD",1));
        db.rows = List.of(Map.of("autoDoc",1,"source_line_key","GD#2"));
        require(FinishReportDraft.isAutomatic(db,"FI","GD",2));
        reject(() -> FinishReportDraft.isAutomatic(db,"FI","GD",1));
        List<Map<String,Object>> rows = List.of(Map.of("xc",1,"pl_sl",100),Map.of("xc",2,"pl_sl",100));
        var pair = List.<Map<String,Object>>of(
                Map.of("xc",1,"qty",99,"no","FI-2026-12-0004"),
                Map.of("xc",1,"qty",1,"no","FI-2026-12-0002"));
        var receipt = ManuWritebackService.allocate(rows,pair).get(1);
        require(receipt.qty()==100 && receipt.nos().size()==2);
        for (int work : List.of(60,120)) for (int schedule : List.of(60,120)) {
            var value = ManuWritebackService.receiptNos(receipt,Map.of("workBytes",work,"scheduleBytes",schedule));
            require(value.equals(work==120 && schedule==120
                    ? "FI-2026-12-0004,FI-2026-12-0002" : "FI-2026-12-0004"));
        }
        var reversed = ManuWritebackService.allocate(rows,pair.subList(1,2)).get(1);
        require(reversed.qty()==1 && ManuWritebackService.receiptNos(reversed,Map.of()).equals("FI-2026-12-0002"));
        var docs = new ArrayList<Map<String,Object>>();
        for (int i=51;i>0;i--) docs.add(Map.of("xc",1,"qty",2,"no","F-" + i));
        var allocation = ManuWritebackService.allocate(rows,docs);
        require(allocation.get(1).qty()==102 && allocation.get(1).nos().size()==51);
        require(allocation.get(2).qty()==0 && allocation.get(2).nos().isEmpty());
        var shown = ManuWritebackService.joinNos(allocation.get(1).nos(),60);
        require(shown.length()<=60 && shown.startsWith("F-51,") && shown.endsWith("F-40"));
        docs.clear();
        docs.add(Map.of("xc",0,"qty",new BigDecimal("120"),"no","旧单"));
        allocation = ManuWritebackService.allocate(rows,docs);
        require(allocation.get(1).qty()==100 && allocation.get(2).qty()==20);
        docs.clear();
        docs.add(Map.of("xc",2,"qty",30,"no","B"));
        allocation = ManuWritebackService.allocate(rows,docs);
        require(allocation.get(1).nos().isEmpty() && allocation.get(2).nos().equals(List.of("B")));
        require(ManuWritebackService.targets(1,1) && !ManuWritebackService.targets(1,2));
        require(ManuWritebackService.targets(0,2));
        var qc = new InspectionDb();
        require(ProductionInspection.audited(qc,"QC_PROC_INSP","GD",2,"Q2"));
        require(ProductionInspection.audited(qc,"QC_PROC_INSP","GD",2,null));
        require(!ProductionInspection.audited(qc,"QC_PROC_INSP","GD",1,"Q2"));
        require(!ProductionInspection.audited(qc,"QC_ASM_INSP","GD",2,"Q2"));
        require(!ProductionInspection.audited(qc,"QC_PROC_INSP","GD",2,"OTHER"));
        require(ProductionInspection.affected(qc,"QC_PROC_INSP","Q2").size()==1);
        List<Map<String,Object>> batches = List.of(new HashMap<>(line(1,"A",100,100)),new HashMap<>(line(2,"B",100,100)));
        var balance = FinishReportDraft.assignLoose(batches, BigDecimal.valueOf(150));
        require(balance.intValueExact()==50 && batches.getFirst().get("qty").equals(100));
        require(batches.getLast().get("qty").equals(BigDecimal.ZERO));
        FinishReportDraft.requireAllocated(FinishReportDraft.Mode.GENERATE,balance,"GD",2);
        reject(() -> FinishReportDraft.requireAllocated(FinishReportDraft.Mode.CHECK,balance,"GD",2));
        require(FinishReportDraft.assignLoose(List.of(),BigDecimal.TEN).equals(BigDecimal.TEN));
        System.out.println("[PASS] FinishReportDraftRegression " + checks);
    }
}
