package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.util.*;
import java.util.stream.IntStream;

/** 人工构造两个审批轮次，验证批量读取不会复用旧轮次的签核状态。 */
public final class RdDevProductTest {
    static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    static final class Db extends JdbcTemplate {
        int count, size;
        boolean approved;

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("sys.columns"));
            count++;
            return type.cast(1);
        }

        @Override public List<Map<String,Object>> queryForList(String sql) {
            count++;
            if (sql.contains("FROM yj_user")) return List.of(Map.of("username","a","real_name","甲"));
            if (sql.contains("FROM yj_plan_term")) return List.of(Map.of("doc_no","D","state","P2"));
            if (sql.contains("FROM rd_plan")) return List.of(Map.of("no","D","docNo","K"));
            if (sql.contains("FROM rd_prod_info_head")) return IntStream.range(0,size)
                    .mapToObj(i -> Map.<String,Object>of("no","PI"+i,"code","P"+i,"creator","A","duty","乙")).toList();
            if (sql.contains("FROM yj_doc_status")) return List.of(
                    Map.of("panel_code","RD_PLAN","doc_no","D","pending","Y"),
                    Map.of("panel_code","RD_SPEC_DOC","doc_no","S1","archived","Y"),
                    approved ? Map.of("panel_code","RD_PROD_INFO","doc_no","PI0","shr","a","archived","Y")
                        : Map.of("panel_code","RD_PROD_INFO","doc_no","PI0","pending","Y","approve_node",2));
            if (sql.contains("FROM rd_dev_task"))
                return List.of(Map.of("code","P0","panel","RD_ASM_PROC","owner","a"));
            throw new AssertionError(sql);
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            count++;
            check(args.length<2100 && sql.chars().filter(c -> c=='?').count()==args.length);
            if (sql.contains("WITH rods AS")) return List.of();
            check(sql.contains("JOIN rd_"));
            if (args[args.length-1].equals("RD_SPEC_DOC") && args[0].equals(0))
                return List.of(Map.of("idx",0,"id",1,"no","S1"), Map.of("idx",0,"id",2,"no","S2"),
                        Map.of("idx",0,"id",1,"no","S1"));
            return List.of();
        }

        @Override public void query(String sql, RowCallbackHandler handler) {
            count++;
            check(sql.contains("yj_form_approval") && sql.contains("ORDER BY id DESC"));
            if (approved) event(handler,"PI0","APPROVE","a",5);
            event(handler,"PI0","SUBMIT","a",4);
            event(handler,"S2","UNAUDIT","b",3);
            event(handler,"S2","WITHDRAW","b",2);
            event(handler,"S2","SUBMIT","a",1);
        }

        private void event(RowCallbackHandler handler, String no, String action, String user, int minute) {
            Object[] values = {null, no.startsWith("PI") ? "RD_PROD_INFO" : "RD_SPEC_DOC",
                    no, action, user, Timestamp.valueOf("2026-12-29 11:0"+minute+":11")};
            try {
                handler.processRow((ResultSet)Proxy.newProxyInstance(getClass().getClassLoader(),
                        new Class[]{ResultSet.class}, (p,m,a) -> values[(int)a[0]]));
            } catch (SQLException e) { throw new AssertionError(e); }
        }
    }

    public static void main(String[] args) throws Exception {
        var db = new Db();
        var registry = new PanelRegistry(db) {
            @Override public PanelDef panel(String code) {
                return new PanelDef(code,code,null,null,"doc",null,"rd_"+code,"单据编号",
                        null,null,null,null,null,null,null,null,List.of());
            }
        };
        var ctor = ButtonService.class.getConstructors()[0];
        var buttons = (ButtonService)ctor.newInstance(new Object[ctor.getParameterCount()]);
        var bom = new ProductBomApprovalService(db,registry,null) {
            @Override Map<String,Progress> progressByDoc() { return Map.of(); }
        };
        var svc = new RdDevProductService(db,registry,buttons,bom);
        for (int n : new int[]{1,100,601}) {
            db.count=0;
            db.size=n;
            var result=svc.overview();
            check(db.count <= (n<=100 ? 19 : 30));
            check(((Map<?,?>)((Map<?,?>)result.get("plans")).get("K")).get("state").equals("终止审批中（管理员）"));
            var products=(List<?>)result.get("products");
            check(products.size()==n);
            var row=(Map<?,?>)products.getFirst();
            check(row.get("state").equals(db.approved ? "已归档" : "待二级审批"));
            check(row.get("submitBy").equals("甲") && row.get("submitAt").equals("2026-12-29 11:04"));
            check(row.get("approveBy").equals(db.approved ? "甲" : "") && row.get("填写人").equals("甲"));
            var nodes=(List<?>)row.get("nodes");
            var spec=(Map<?,?>)nodes.getFirst();
            check(spec.get("owner").equals("乙") && spec.get("docNo").equals("S2"));
            check(spec.get("reaudited").equals(true) && spec.get("submitBy").equals(""));
            check(spec.get("actor").equals("b") && ((List<?>)spec.get("docs")).size()==2);
            check(((Map<?,?>)nodes.get(2)).get("owner").equals("甲"));
            System.out.printf("PASS products=%d queries=%d%n",n,db.count);
            db.approved=!db.approved;
        }
    }
}
