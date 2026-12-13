import com.yinjia.mes.service.MixBomService;
import com.yinjia.mes.service.MixScanService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;
import java.nio.file.*;
import java.time.*;
import java.time.format.*;

// 从仓库根目录执行，只使用本机测试账套。所有样本都放在同一笔回滚事务中。
class MixJobCheck {
    static final String WO = "GD-2026-11-0026", USER="mixJobCheck", A="A-32-26", B="AGC-2040", C="A-57-01";
    static final String BOM="MB-J1214";
    static final String TODAY=LocalDate.now(ZoneId.of("Asia/Shanghai")).format(DateTimeFormatter.BASIC_ISO_DATE);
    static final DriverManagerDataSource ds = new DriverManagerDataSource(
            "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true",
            "yinjia",Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS")));
    static final JdbcTemplate db=new JdbcTemplate(ds);
    static final MixScanService mix=new MixScanService(db,new MixBomService(db));
    static int pot=1;
    static String main;
    static Set<String> records=new HashSet<>();
    static void check(boolean ok,String msg) { if(!ok) throw new AssertionError(msg); }
    static void reject(Runnable action, String piece) {
        try { action.run(); throw new AssertionError("未拦截 "+piece); }
        catch(IllegalStateException|IllegalArgumentException ex) { check(ex.getMessage().contains(piece),ex.getMessage()); }
    }
    static double num(Object x) {return Double.parseDouble(x.toString());}
    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> rows(Map<String,Object> x, String key) {return (List<Map<String,Object>>)x.get(key);}
    static Map<String,Object> item(Map<String,Object> x,String mat) {
        return rows(x,"明细").stream().filter(l->mat.equals(l.get("物料编号"))).findFirst().orElseThrow();
    }
    static Map<String,Object> order() {
        return new HashMap<>(Map.of("工单号",WO,"工单行号",1,"本次锅次",pot,"最大混料重量",6,
                "开始时间","2026-12-14 08:00","结束时间","2026-12-14 08:40","转速","60"));
    }
    static Map<String,Object> add(String mat,String lot,double amount,String key) {
        var b=order();
        b.putAll(Map.of("物料编号",mat,"物料批次",lot,"实际用量",amount,"请求号",key));
        return mix.saveScan(b,USER);
    }
    static Map<String,Object> add(String mat,String lot,double amount) {return add(mat,lot,amount,UUID.randomUUID().toString());}
    static Map<String,Object> submit() {
        var out=mix.saveDoc(order(),USER);
        if (main==null) main=out.get("混料主单号").toString();
        var no=out.get("单据编号").toString();
        var doc=mix.docRows(no);
        check(main.startsWith("HL") && main.equals(doc.get("混料主单号")) && records.add(no),"主单与记录号");
        check(num(doc.get("序号"))==pot && rows(doc,"同单锅次").size()==pot,"序号");
        check(doc.get("单据日期").toString().startsWith(LocalDate.now(ZoneId.of("Asia/Shanghai")).toString()),"工厂日期");
        check(doc.get("配料批次号").toString().matches(TODAY+"[0-9]{2,}"),"日期格式");
        System.out.println(main+" #"+pot+" "+no+" batch="+doc.get("配料批次号")+" remain="+out.get("剩余应投合计"));
        pot++; return doc;
    }
    static void exercise(String sql) {
        check(db.queryForObject("SELECT DB_NAME()",String.class).equals("HSDZ_MES_TEST"),"仅测试库");
        check(db.queryForObject("SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE (产品编号='S112' AND asp_cancel='N') OR 单据编号=?",Integer.class,BOM)==0,"已有配方");
        check(db.queryForObject("SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号=? AND asp_cancel='N'",Integer.class,WO)==0,"工单已用");
        db.update(sql);
        check(num(mix.taskOf(WO,1,6).get("剩余应投合计"))==20.6,"计划重量");
        add(A,"L1",1,"retry-1");
        add(A,"L1",1,"retry-1");
        var a=add(A,"L1",2);
        check(num(a.get("实际用量"))==3,"同批累加/重试");
        reject(()->add(A,"L2",1),"批次");
        reject(()->mix.scanMaterial(WO,1,A,6,"L2"),"批次");
        reject(()->mix.saveDoc(order(),USER),"尚未确认");
        add(A,"L1",0.2);
        var task=mix.taskOf(WO,1,6);
        check(mix.openDocs(task.get("混料主单号").toString()).size()==1,"未完成主单");
        var h=rows(item(task,A),"称量明细");
        long id=((Number)a.get("行id")).longValue(),last=((Number)h.getLast().get("称量id")).longValue();
        check(h.size()==3 && mix.undoScan(id,last,"other")==0 && mix.undoScan(id,last,USER)==1 && mix.undoScan(id,last,USER)==0,"撤回");
        add(B,"L-B",1.8);add(C,"L-C",1.2);
        var first=submit();
        check(rows(item(first,A),"称量明细").size()==2 && num(item(first,A).get("实投重量"))==3,"提交后保留称量");
        var stale=order();stale.put("本次锅次",1);stale.putAll(Map.of("物料编号",A,"物料批次","L1","实际用量",1));
        reject(()->mix.saveScan(stale,USER),"变动");
        add(C,"L-C",1.2);add(A,"L1",3.1);add(B,"L-B",1.8);
        var second=submit();
        check(second.get("配料批次号").equals(first.get("配料批次号")),"同批异序/异重");
        var ra=item(second,A);
        System.out.println("ratios="+ra.get("配方比例")+" / "+ra.get("本锅应投比例")+" / "+ra.get("实际投料比例"));
        check(ra.get("配方比例").toString().startsWith("50") && !ra.get("本锅应投比例").equals(ra.get("实际投料比例")),"配方和实投比例");
        add(A,"L2",3);add(B,"L-B",1.8);add(C,"L-C",1.2);
        var third=submit();
        check(!second.get("配料批次号").equals(third.get("配料批次号")),"换批");
        add(A,"L1",1.2);add(B,"L-B",.78);add(C,"L-C",.50);
        var fourth=submit();
        check(!third.get("配料批次号").equals(fourth.get("配料批次号")) && !first.get("配料批次号").equals(fourth.get("配料批次号")),"A-B-A");
        check(num(item(mix.taskOf(WO,1,6),A).get("本批应投"))==0,"尾锅已投足");
        add(C,"L-C",.01);
        var tail=submit();
        check(rows(tail,"明细").size()==1 && num(mix.taskOf(WO,1,6).get("剩余应投合计"))==.01,"尾锅只补缺料");
        check(mix.docsOf(WO,1,main).size()==5 && rows(mix.recordDocs(main,"","",1,20),"list").size()==5,"主单筛选");
        check(mix.docsOf(WO,1,first.get("配料批次号").toString()).size()==2,"批次筛选");
        check(mix.unconfirmedDocs(main,20).size()==5,"待确认");
        check(mix.unconfirmedDocs(first.get("配料批次号").toString(),20).size()==2,"待确认批次筛选");
        // 回滚事务中模拟跨日和当天流水已到 99。最后一锅配方仅 C，再补同批 C 仍应取新号。
        db.update("UPDATE dbo.wo_mixing_list SET 配料批次号=? WHERE 单据编号=? AND asp_user1=?",TODAY+"99",first.get("单据编号"),USER);
        db.update("UPDATE dbo.wo_mixing_list SET 配料批次号=? WHERE 单据编号=? AND asp_user1=?",
                LocalDate.now(ZoneId.of("Asia/Shanghai")).minusDays(1).format(DateTimeFormatter.BASIC_ISO_DATE)+"01",tail.get("单据编号"),USER);
        add(C,"L-C",.01);
        var nextDay=submit();
        check(num(mix.taskOf(WO,1,6).get("剩余应投合计"))==0,"全部混完");
        check(nextDay.get("配料批次号").equals(TODAY+"100"),"跨日同批换号与三位流水");
        check(rows(mix.docRows("PL2610210002"),"明细").size()==5,"历史空行过滤");
        System.out.println("PASS mix job");
    }
    public static void main(String[] args) throws Exception {
        var src=Files.readString(Path.of("tools/archive/_mix-batch-20261209/seed-test-bom.sql"));
        String sql=src.substring(src.indexOf("INSERT INTO"),src.lastIndexOf("SELECT 单据编号")).replace("MB-T2901",BOM)
                .replace("A-32-32","S112").replace("PP复合阻垢抑菌炭棒/滤芯","验收样本");
        try {
            new TransactionTemplate(new DataSourceTransactionManager(ds)).executeWithoutResult(status->{
                status.setRollbackOnly(); exercise(sql);
            });
        } finally {
            int count=db.queryForObject("SELECT (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 单据编号=?)+(SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE asp_user1=?)+(SELECT COUNT(*) FROM dbo.wo_mix_job_head WHERE asp_user1=?)+(SELECT COUNT(*) FROM dbo.wo_mix_job_detail WHERE asp_user1=?)+(SELECT COUNT(*) FROM dbo.wo_mix_weigh WHERE asp_user1=?)", Integer.class,BOM,USER,USER,USER,USER);
            System.out.println("after rollback rows="+count);
            check(count==0,"测试残留");
        }
    }
}
