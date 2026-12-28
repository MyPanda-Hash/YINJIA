package com.yinjia.mes.service;

import java.util.*;
import static com.yinjia.mes.service.PurchasePrintBalance.*;

/** 无数据库回归。主订单第二行、部分核销、重送、隔离行和普通行。 */
public class PurchasePrintBalanceTest {
    static int checks;
    static void eq(double expected,double actual) {
        if (Math.abs(expected-actual)>1e-6) throw new AssertionError(expected+" != "+actual);
        checks++;
    }
    static void check(double sent, double pending, double occ, double executed,
                      double returned, double expectedOcc, double expectedAvailable) {
        var row = new HashMap<String,Object>();
        var guard = new HashMap<String,Object>();
        guard.put("金蝶未入库数量",3500-executed);
        guard.put("在途占用数量",occ);
        var balance = new Line(sent, Map.of("MP",pending));
        decorate(row,guard,balance,3500,returned,executed);
        eq(expectedOcc, (double) guard.get("在途占用数量"));
        eq(expectedAvailable, Math.max(0,(double) guard.get("可用数量")-(double) row.get("已打印待收货")));
    }
    public static void main(String[] args) {
        check(0,0,0,0,0,0,3500);
        check(0,1650,0,0,0,0,1850);
        check(600,1050,600,0,0,600,1850);
        check(1650,0,1650,0,0,1650,1850);
        check(1650,0,0,0,0,1650,1850);
        check(1650,0,0,1650,0,0,1850);
        check(1650,0,0,1150,500,0,2350);
        check(1650,2350,0,1150,500,0,0);
        check(4000,0,2350,1150,500,2350,0);
        check(4000,0,0,3500,500,0,0);
        check(1650,0,0,0,1650,0,3500);
        var tickets = List.of(new Ticket("MP1",1,1650),new Ticket("MP2",5,200));
        eq(400, outstanding(tickets,List.of(new Receipt("MP1",2,1250))).get("MP1"));
        eq(200, outstanding(tickets,List.of(new Receipt("MP1",2,1650))).get("MP2"));
        eq(200, outstanding(tickets,List.of(new Receipt(null,3,2100))).get("MP2"));
        eq(1650, outstanding(tickets,List.of(new Receipt(null,0,500))).get("MP1"));
        eq(1650, outstanding(tickets,List.of()).get("MP1"));
        eq(200, outstanding(tickets,List.of(new Receipt("other",6,600))).get("MP2"));
        eq(1850, totals(Map.of("PO#11751@342",1650d,"PO#11751",200d,"PO#1175",500d)).get("PO#11751"));
        System.out.println("PurchasePrintBalance PASS "+checks);
    }
}
