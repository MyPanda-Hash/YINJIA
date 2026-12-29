package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/** 本机测试账套。所有业务操作在同一回滚事务内，不调用打印队列。 */
public class SemiBagFlowTest {
    private final String key = UUID.randomUUID().toString().substring(0, 10);
    private final String user = "bag-" + key, no = "PL-" + key, batch = "LOT-" + key;
    private final JdbcTemplate db;
    private final TransactionTemplate nested;
    private final SemiPrintService semi;
    private final SemiPickService pick;
    private final FrameLabelService frame;
    private String wo, code;
    private int line;

    SemiBagFlowTest(JdbcTemplate db, DataSourceTransactionManager tx) {
        this.db = db;
        this.nested = new TransactionTemplate(tx);
        nested.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        semi = new SemiPrintService(db);
        pick = new SemiPickService(db);
        frame = new FrameLabelService(db);
    }

    static void require(boolean value, String reason) {
        if (!value) throw new AssertionError(reason);
    }

    void reject(String reason, Runnable operation) {
        try {
            nested.executeWithoutResult(status -> operation.run());
            throw new AssertionError("应拒绝 " + reason);
        } catch (IllegalArgumentException | IllegalStateException ex) {
            require(ex.getMessage().contains(reason), ex.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> list(Map<String,Object> result, String field) {
        return (List<Map<String,Object>>) result.get(field);
    }

    void fixture() {
        require("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "仅限本机测试账套");
        var order = db.queryForMap("""
                SELECT TOP 1 p.id,p.pl_no,p.pl_xc,p.dm FROM dbo.plang p
                WHERE ISNULL(p.ja,'N')='N' AND p.pl_sl>0 AND ISNULL(p.asp_cancel,'N')<>'Y'
                    AND p.scx<>'' AND p.dm<>'' AND p.pl_xc>0
                    AND EXISTS(SELECT 1 FROM dbo.plang_pc pc WHERE pc.plang_id=p.id AND pc.pl_no=p.pl_no
                       AND pc.scx<>'' AND ISNULL(pc.asp_cancel,'N')<>'Y') ORDER BY p.id DESC
                """);
        wo = order.get("pl_no").toString().trim();
        code = order.get("dm").toString().trim();
        line = ((Number) order.get("pl_xc")).intValue();
        db.update("""
                INSERT dbo.wo_mixing_list(工单号,工单行号,工单行id,单据编号,配料批次号,物料编号,实际用量,
                    标记,asp_cancel,asp_user1,asp_time1) VALUES(?,?,?,?,?,?,46.8428,'Y','N',?,GETDATE())
                """,wo,line,order.get("id"),no,batch,code,user);
        System.out.println("测试混料单 " + no);
    }

    long append(long previous, double kg, String request) {
        var data = semi.append(Map.of("混料单号",no,"重量",kg,"最后行id",previous,"请求号",key+request),user);
        return (long) list(data,"复称明细").getLast().get("行id");
    }

    FrameLabelService.Scan scan(String qr, long id) {
        return new FrameLabelService.Scan(wo,line,qr,id,"2",UUID.randomUUID().toString());
    }

    void run() {
        fixture();
        var old = semi.weigh(Map.of("混料单号",no,"重量",15,"物料水分","7%"),user);
        String legacy = code+"|"+batch+"|15";
        require(legacy.equals(old.get("二维码内容")), "旧件原码");
        require(pick.scan(code,batch,15,legacy).get("打印记录id").equals(old.get("行id")), "旧件领料");
        require(list(frame.scan(scan(legacy,0)), "候选").size()==1, "旧件灌料");
        semi.undoPiece((long)old.get("行id"),user);
        long a = append(0,15,"1");
        require(append(0,15,"1")==a,"重试重复记秤");
        long b = append(a,15,"2"), wrong = append(b,1,"error");
        var undo = Map.<String,Object>of("混料单号",no,"行id",wrong);
        reject("本人",()->semi.undoLast(undo,"other"));
        semi.undoLast(undo,user);
        long c = append(b,16.8428,"3");
        reject("请更新",()->semi.weigh(Map.of("混料单号",no,"最后行id",c),user));
        reject("已变动",()->semi.weigh(Map.of("混料单号",no,"最后行id",b,"按袋打印",true),user));
        var confirm = Map.<String,Object>of("混料单号",no,"最后行id",c,"物料水分","8%","按袋打印",true,"重量",999);
        var result = semi.weigh(confirm,user);
        reject("已完成复称",()->semi.weigh(confirm,user));
        var bags = list(result,"明细");
        require(bags.size()==3 && result.get("重量").equals(46.8428), "整锅合计");
        long first = (long) bags.getFirst().get("行id"), second = (long) bags.get(1).get("行id");
        var qr1 = code+"|"+batch+"|15|B"+a;
        var qr2 = code+"|"+batch+"|15|B"+b;
        var qr3 = code+"|"+batch+"|16.8428|B"+c;
        var mix = new MixScanService(db,new MixBomService(db));
        var trace = mix.semiLookup(code,batch,qr2);
        require(trace.get("袋号").equals(2) && list(trace,"件").size()==3
                && Boolean.TRUE.equals(list(trace,"件").get(1).get("当前袋")), "混料扫码定位所属锅和当前袋");
        require(list(mix.semiLookup(code,batch,qr2+"|extra"),"件").isEmpty(),"错码不回退同批");
        require(bags.stream().map(r -> r.get("二维码内容")).toList().equals(List.of(qr1,qr2,qr3)),"逐袋二维码");
        require(db.queryForObject("""
                SELECT COUNT(*) FROM dbo.wo_semi_weigh w JOIN dbo.wo_semi_print s ON w.半成品件id=s.id
                WHERE w.混料单号=? AND w.asp_cancel='N' AND w.重量=s.重量
                AND RIGHT(s.二维码内容,LEN(CONCAT('|B',w.id)))=CONCAT('|B',w.id)
                """,Integer.class,no)==3,"对应秤次");
        for (var p : bags) require(semi.markPrinted((long)p.get("行id"))==1,"登记首打");
        require(semi.markPrinted(second)==2,"单袋补打");
        var doc = semi.docOf(no);
        require(doc.get("物料水分").equals("8%") && doc.get("件重合计").equals(46.8428),"水分与合计");
        var reread = list(doc,"明细");
        for (int i=0;i<3;i++) {
            for (String field : List.of("行id","批次号","序号","重量","生产日期","二维码内容"))
                require(reread.get(i).get(field).equals(bags.get(i).get(field)), "补打保持"+field);
            require(reread.get(i).get("打印次数").equals(i==1?2:1),"补打不影响其他袋");
        }
        reject("不存在",()->semi.undoPiece((long)old.get("行id"),user));
        reject("该件",()->pick.scan(code,batch,15,legacy));
        reject("该件",()->pick.scan(code,batch,16,qr1));
        var r = pick.scan(code,batch,15,qr2);
        var l = pick.scan(code,batch,15,qr1);
        require(r.get("袋号").equals(2) && l.get("袋号").equals(1), "显示袋号与纸面相同");
        require(r.get("打印记录id").equals(second) && l.get("打印记录id").equals(first),"同重反序领料");
        var swapped = new HashMap<>(r);
        swapped.put("打印记录id",first);
        reject("该件",()->pick.submit(List.of(swapped),user));
        reject("同一件",()->pick.submit(List.of(r,r),user));
        nested.executeWithoutResult(save -> {
            save.setRollbackOnly();
            var record = pick.submit(List.of(r,l),user);
            require(record.get("件重合计").equals(30d), "同重两袋同时领走");
            reject("该件",()->pick.scan(code,batch,15,qr2));
            reject("已领走",()->semi.undoPiece(first,user));
            var matched = list(frame.scan(scan(qr2,0)), "候选");
            require(matched.getFirst().get("袋号").equals(2),"灌料显示袋号");
            require(matched.size()==1 && matched.getFirst().get("半成品件id").equals(second), "领后灌料定位");
        });
        nested.executeWithoutResult(save -> {
            save.setRollbackOnly();
            reject("标识卡与工单行不符",()->frame.print(scan(qr2,first),user));
            var record = frame.print(scan(qr2,second),user);
            require(Boolean.TRUE.equals(list(semi.docOf(no),"明细").get(1).get("已灌料")),"回显第二袋已灌料");
            require(record.get("张数").equals(2) && no.equals(record.get("混料单号")),"框标关联");
            reject("已灌料",()->semi.undoPiece(first,user));
            require(list(semi.docOf(no),"明细").size()==3,"第二袋已灌料，第一袋也须回滚");
        });
        require(semi.undoPiece(second,user)==3,"整锅三袋撤回");
        var cleared = semi.docOf(no);
        require(list(cleared,"明细").isEmpty() && list(cleared,"复称明细").isEmpty(),"整锅重称清空");
        var remade = semi.weigh(Map.of("混料单号",no,"最后行id",append(0,15,"again"),"按袋打印",true),user);
        require(!qr1.equals(remade.get("二维码内容")) && remade.get("件数").equals(1),"重称同重换码");
        reject("该件",()->pick.submit(List.of(l),user));
        reject("该件",()->pick.scan(code,batch,15,qr1));
        require(list(mix.semiLookup(code,batch,qr1),"件").isEmpty(),"已撤回旧码不能命中新袋");
        reject("标识卡与工单行不符",()->frame.scan(scan(qr2,0)));
        System.out.println("[PASS] 15 + 15 + 16.8428 = 46.8428 kg，撤回、补打、旧码、新码、领料、灌料");
    }

    public static void main(String[] args) {
        var source = new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true",
                System.getenv("YINJIA_SQL_USER"), Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS")));
        var tx = new DataSourceTransactionManager(source);
        var db = new JdbcTemplate(source);
        var test = new SemiBagFlowTest(db,tx);
        try {
            new TransactionTemplate(tx).executeWithoutResult(status -> {
                status.setRollbackOnly();
                test.run();
            });
        } finally {
            for (String table : List.of("wo_mixing_list","wo_semi_weigh","wo_semi_print","wo_semi_pick","wo_carb_batch","wo_frame_label"))
                require(db.queryForObject("SELECT COUNT(*) FROM dbo."+table+" WHERE asp_user1=?",Integer.class,test.user)==0,table);
            System.out.println("测试账套已回滚，六张表残留 0 行");
        }
    }
}
