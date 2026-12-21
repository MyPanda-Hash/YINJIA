package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

/** 只用内存数据执行结案、撤回及切单取号的生产代码，不连账套。 */
public class ProductionClosureTest {
    static final String WO = "GD-101";
    static int assertions;

    static void check(boolean yes, String why) {
        if (!yes) throw new AssertionError(why);
        assertions++;
    }

    static void blocked(String expected, Runnable action) {
        try {
            action.run();
            throw new AssertionError("没有拦截 " + expected);
        } catch (IllegalStateException e) {
            check(e.getMessage().contains(expected),e.getMessage());
        }
    }

    static class Db extends JdbcTemplate {
        int plan, audited, lock, correctionChecks;
        boolean enough = true, missing;
        String state = "N", pending = "", restriction = "";

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            if (sql.contains("rd_mold_proc_head")) return type.cast(0);
            if (sql.contains("rd_insp_plan_detail"))
                return type.cast((plan & ("1PCS".equals(args[1]) ? 1 : 2)) == 0 ? 0 : 1);
            if (sql.contains("sp_getapplock")) return type.cast(lock);
            if (sql.contains("MAX([拆分序号])") && sql.contains("[源工单号]=?") && WO.equals(args[0]))
                return type.cast(2);
            throw new AssertionError(sql);
        }

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            if (sql.contains("rd_insp_plan_head")) return plan == 0 ? List.of() : List.of(type.cast("P1"));
            if (sql.contains("SELECT p.id FROM dbo.plang p WITH"))
                return missing || !enough || state.equals("Y") ? List.of() : List.of(type.cast(101L));
            if (sql.contains("SELECT id FROM dbo.plang WITH")) return missing ? List.of() : List.of(type.cast(101L));
            if (sql.startsWith("SELECT TOP 1 id FROM dbo.plang WHERE pl_no="))
                return (WO+"-3").equals(args[0]) ? List.of(type.cast(9L)) : List.of();
            throw new AssertionError(sql);
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("AS 已结案")) {
                correctionChecks++;
                check(sql.contains("p.pl_no=h.加工单号") && sql.contains("p.pl_xc=h.工单行号")
                        && sql.contains("ISNULL(h.工单行号,0)=0") && sql.contains("UPDLOCK")
                        && sql.contains(PlangClose.closedFlag("p")) && sql.contains("h.单据编号=?"),"领料更正必须锁定对应工单行");
                if (missing) return List.of();
                var open = Map.<String,Object>of("pl_no",WO,"pl_xc",1,"已结案","N");
                var second = Map.<String,Object>of("pl_no",WO,"pl_xc",2,"已结案",state);
                return switch (String.valueOf(args[0])) {
                    case "STK1" -> List.of(open);
                    case "STK2" -> List.of(second);
                    case "LEGACY" -> List.of(open,second);
                    default -> throw new AssertionError("单号错误");
                };
            }
            if (sql.contains("AS 达标")) return missing ? List.of() : List.of(Map.of(
                    "pl_no",WO,"pl_xc",2,"dm","C-87","ja",state,"达标",enough?1:0));
            if (sql.contains("AS 生产限制")) return missing ? List.of() : List.of(Map.of("生产限制",restriction));
            if (sql.contains("FROM dbo.qc_")) {
                if (!WO.equals(args[1]) || !Integer.valueOf(2).equals(args[2])) throw new AssertionError("检验跨行");
                int mask = "QC_PROC_INSP".equals(args[0]) ? 1 : 2;
                return (audited & mask) == 0 ? List.of() : List.of(Map.of("单据编号","QC1"));
            }
            if (sql.contains("FROM dbo.wo_pick_doc"))
                return pending.equals("pick") ? List.of(Map.of("原因","请领单未结单 LL1")) : List.of();
            if (sql.startsWith("SELECT 加工单号")) return List.of(Map.of("加工单号",WO,"工单行号",2));
            if (sql.startsWith("SELECT DISTINCT 工单号")) return List.of(Map.of("工单号",WO,"工单行号",2));
            if (sql.contains("UNION ALL")) return pending.equals("issued") ? List.of(Map.of("单据编号","OUT1")) : List.of();
            if (sql.contains("FROM dbo.wo_mixing_list"))
                return pending.equals("mix") ? List.of(Map.of("单据编号","MX1")) : List.of();
            if (sql.contains("FROM dbo.bd_material_"))
                return pending.equals(args[0]) ? List.of(Map.of("单据编号","STK1")) : List.of();
            throw new AssertionError(sql);
        }

        @Override public int update(String sql, Object... args) {
            if (sql.startsWith("UPDATE dbo.plang SET ja=")) state = (String)args[0];
            else if (!sql.startsWith("UPDATE pc SET ")) throw new AssertionError(sql);
            return 1;
        }
    }

    public static void main(String[] args) {
        var db = new Db();
        for (db.plan=0; db.plan<4; db.plan++) {
            for (db.audited=0; db.audited<4; db.audited++) {
                boolean eligible = (db.plan & db.audited) == db.plan;
                check(ProductionClosure.sync(db,101L,"u").equals(eligible?"Y":"N"),"检验计划组合");
                if (eligible) ProductionClosure.requireReady(db,101L);
                else blocked("尚未审核",()->ProductionClosure.requireReady(db,101L));
            }
        }
        db.plan=0;
        db.enough=false;
        ProductionClosure.sync(db,101L,"u");
        check(db.state.equals("N"),"撤销入库后取消结案");
        blocked("未达排产",()->ProductionClosure.requireReady(db,101L));
        db.enough=true;
        for (var example : Map.of("pick","LL1","mix","MX1","MATERIAL_OUT","领料出库","MATERIAL_RET","退料").entrySet()) {
            db.pending=example.getKey();
            check("N".equals(ProductionClosure.sync(db,101L,"u")), "有待办不能自动结案");
            blocked(example.getValue(),()->ProductionClosure.requireReady(db,101L));
            blocked(example.getValue(),()->ProductionClosure.requireReversible(db,WO,2));
            db.pending="";
            switch (example.getKey()) {
                case "pick" -> ProductionClosure.retry(db,WO,2,"u");
                case "mix" -> ProductionClosure.afterMixConfirmation(db,"MX1","u");
                case "MATERIAL_RET" -> ProductionClosure.afterMaterialVoid(db,"MATERIAL_RET","STK1","u");
                default -> ProductionClosure.afterMaterialAudit(db,"MATERIAL_OUT","STK1","u");
            }
            check(db.state.equals("Y"),"最后一项办完后自动结案，BOM 未申请余量不参与");
        }
        db.pending="issued";
        blocked("OUT1",()->ProductionClosure.requireReversible(db,WO,2));
        for (String reason : List.of("已结案","未排产")) {
            db.restriction=reason;
            blocked(reason,()->ProductionClosure.afterMaterialAudit(db,"MATERIAL_OUT","STK1","u"));
            ProductionClosure.afterMaterialAudit(db,"MATERIAL_RET","STK1","u");
        }
        blocked("请先取消工单结案",()->ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_OUT","STK2"));
        blocked("第 2 行已结案",()->ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_OUT","LEGACY"));
        ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_OUT","STK1");
        ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_RET","STK2");
        check(db.correctionChecks==3 && db.state.equals("Y"),"领料更正不可自动开案或拦截退料");
        db.state="N";
        ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_OUT","STK2");
        db.state="Y";
        db.missing=true;
        ProductionClosure.requireMaterialCorrectionAllowed(db,"MATERIAL_OUT","LEGACY");
        var demand = new WoPickDemandService(db,null,null);
        check(!demand.lockOrderIfPresent(WO,2),"允许清理历史申请");
        blocked("不存在",()->demand.lockOrder(WO,2));
        blocked("不存在",()->ProductionOrderGuard.requireActive(db,WO,2));
        ProductionClosure.retry(db,WO,2,"u");
        check(WorkOrderSplitService.nextSplitSeq(db,WO)==4,"跨行序号和历史占号");
        db.lock=-1;
        blocked("正在切单",()->WorkOrderSplitService.nextSplitSeq(db,WO));
        System.out.println("PASS ProductionClosureTest " + assertions);
    }
}
