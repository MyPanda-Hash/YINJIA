import com.yinjia.mes.service.MixBomService;
import com.yinjia.mes.service.MixScanService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/**
 * JDK 25，类路径含编译后的 backend/target/classes、Spring JDBC 与事务、SLF4J、SQL Server JDBC。
 * 仅本机测试账套，环境变量 YINJIA_SQL_PASS。整段在单个强制回滚的事务内执行。
 */
class MixSubstituteCheck {
    static final String USER = "mixSubCheck1216", WO = "GD-2026-09-0060", PRODUCT = "C-95-43";
    static final int LINE = 4;
    static final String C = "A-58-01", D = "B-73-01", E = "BK1", F = "BK1-C";
    static final String BLOCKED = "AGC-80250", LIMITED = "BAB-L", WRONG_UNIT = "HP-08";
    final JdbcTemplate db;
    final MixScanService mix;
    int pot = 1;

    MixSubstituteCheck(JdbcTemplate db) {
        this.db = db;
        this.mix = new MixScanService(db, new MixBomService(db));
    }

    static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    static void reject(String scenario, Runnable call) {
        try {
            call.run();
            throw new AssertionError("未拦截 " + scenario);
        } catch (IllegalStateException | IllegalArgumentException expected) {
            System.out.println("拦截 " + scenario + " → " + expected.getMessage());
        }
    }

    static double num(Object value) {
        return Double.parseDouble(value.toString());
    }

    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> list(Map<String,Object> row, String field) {
        return (List<Map<String,Object>>)row.get(field);
    }

    static Map<String,Object> item(Map<String,Object> task, String code) {
        return list(task,"明细").stream().filter(r -> code.equals(r.get("物料编号"))).findFirst().orElseThrow();
    }

    void rule(String from, String to, String allowed, String denied) {
        check(db.update("""
                INSERT dbo.bs_mix_substitute(原物料编号,原物料名,替代物料编号,替代物料名,
                    可替代产品,不可替代产品,是否启用替代规则,asp_user1,asp_time1)
                SELECT a.存货编码,a.存货名称,b.存货编码,b.存货名称,?,?,1,?,GETDATE()
                FROM dbo.bs_inv a CROSS JOIN dbo.bs_inv b WHERE a.存货编码=? AND b.存货编码=?
                    AND a.asp_cancel='N' AND b.asp_cancel='N'
                """,allowed,denied,USER,from,to)==1,"替代规则测试物料不存在");
    }

    void enable(String to, boolean enabled) {
        check(db.update("UPDATE dbo.bs_mix_substitute SET 是否启用替代规则=?"
                + " WHERE asp_user1=? AND 原物料编号=? AND 替代物料编号=?",enabled,USER,C,to)==1,"变更测试规则");
    }

    void fixture() {
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)), "仅限本机测试账套");
        var order = mix.workOrderLines(WO, LINE).getFirst();
        check(PRODUCT.equals(order.get("产品编码")) && num(order.get("排产数量"))==100, "工单已变动");
        check(db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 产品编号=?)
                    +(SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号=? AND 工单行号=?)
                    +(SELECT COUNT(*) FROM dbo.wo_mix_job_head WHERE 工单号=? AND 工单行号=?)
                    +(SELECT COUNT(*) FROM dbo.bs_mix_substitute WHERE 原物料编号 IN (?,?) AND asp_cancel='N')
                """,Integer.class,PRODUCT,WO,LINE,WO,LINE,C,D)==0, "测试对象已有数据，停止");
        db.update("""
                INSERT dbo.bs_mix_bom(单据编号,产品编号,版本号,行序,物料编号,物料名称,单支含量g,添加比例,超额数量,asp_user1,asp_cancel)
                VALUES('MB-SUB1216',?,'V-test',1,?,N'原料C','200','66.67%','0',?,'N'),
                      ('MB-SUB1216',?,'V-test',2,?,N'原料D','100','33.33%','0',?,'N')
                """,PRODUCT,C,USER,PRODUCT,D,USER);
        rule(C,E,"ANY,"+PRODUCT,"");
        rule(C,F,"",PRODUCT+"0");
        rule(D,F,"","");
        rule(C,BLOCKED,PRODUCT,PRODUCT);
        rule(C,LIMITED,PRODUCT+"0","");
        rule(C,WRONG_UNIT,"","");
    }

    Map<String,Object> order() {
        return new HashMap<>(Map.of("工单号",WO,"工单行号",LINE,"本次锅次",pot,"最大混料重量",9));
    }

    Map<String,Object> weigh(String original, String actual, double weight, String key) {
        var req = order();
        req.putAll(Map.of("物料编号",actual,"原物料编号",original,"物料批次","LOT",
                "实际用量",weight,"请求号",key,"产品编码","伪造产品","物料名称","伪造物料","替代规则ID",-1));
        return mix.saveScan(req, USER);
    }

    Map<String,Object> submit(double remain) {
        var out = mix.saveDoc(order(), USER);
        check(num(out.get("剩余应投合计")) == remain,"分锅实投抵扣");
        System.out.println("第 " + pot++ + " 锅 " + out.get("混料主单号") + " / " + out.get("单据编号")
                + " 剩余 " + remain + " kg，配料批次 " + out.get("配料批次号"));
        return mix.docRows(out.get("单据编号").toString());
    }

    void run() {
        fixture();
        var task = mix.taskOf(WO,LINE,9);
        check(num(task.get("整单应投合计"))==30 && list(task,"明细").size()==2,"不得重复计量");
        var options = list(item(task,C),"可替代料");
        check(options.size()==2 && options.stream().map(r->r.get("物料编号")).toList().containsAll(List.of(E,F)),
                "候选、产品范围或单位筛选异常");
        for (String code : List.of(BLOCKED,LIMITED,WRONG_UNIT,F)) {
            reject("禁用、范围、单位或多目标 " + code, () -> mix.scanMaterial(WO,LINE,code,9));
        }
        reject("伪造原料", () -> weigh(D,E,1,"bad-target"));
        reject("禁止替代时直接提交称量", () -> weigh(C,BLOCKED,1,"bad-bypass"));
        var scan = mix.scanMaterial(WO,LINE,E,9,"LOT");
        check(C.equals(scan.get("原物料编号")) && E.equals(scan.get("物料编号"))
                && num(scan.get("本批应投"))==6 && num(scan.get("替代规则ID"))>0, "扫码解锁原料目标");
        enable(E,false);
        reject("扫码后停用", () -> weigh(C,E,3,"disabled"));
        enable(E,true);
        var e = weigh(C,E,3,"s1216-first");
        check(num(weigh(C,E,3,"s1216-first").get("实际用量"))==3,"重试重复累计");
        weigh(C,E,1,"s1216-undo");
        var row = item(mix.taskOf(WO,LINE,9), C);
        long last = ((Number)list(row,"称量明细").getLast().get("称量id")).longValue();
        check(mix.undoScan(((Number)e.get("行id")).longValue(),last,USER)==1, "撤回末秤");
        weigh(C,E,2,"s1216-more");
        row = item(mix.taskOf(WO,LINE,9), C);
        check(E.equals(row.get("实投物料编号")) && num(row.get("实投"))==5,"重开草稿");
        reject("同锅切回原料", () -> weigh(C,C,1,"change"));
        reject("同锅替换实物", () -> weigh(C,F,1,"change2"));
        reject("同锅换批", () -> mix.scanMaterial(WO,LINE,E,9,"OTHER"));
        reject("尚缺D", () -> mix.saveDoc(order(),USER));
        weigh(D,F,3,"s1216-d");
        enable(E,false);
        reject("称量后停用", () -> mix.saveDoc(order(),USER));
        enable(E,true);
        var first = submit(22);
        enable(E,false);
        var doc = mix.docRows(first.get("单据编号").toString());
        var saved = item(doc,E);
        check(C.equals(saved.get("原物料编号")) && "原料C".equals(saved.get("原物料名称"))
                && !"伪造物料".equals(saved.get("物料名")) && scan.get("替代规则ID").equals(saved.get("替代规则ID"))
                && "LOT".equals(saved.get("物料批次")) && "66.67%".equals(saved.get("配方比例"))
                && num(saved.get("实投重量"))==5 && num(saved.get("应投重量"))==6, "历史实物追溯");
        check(num(item(mix.taskOf(WO,LINE,9), C).get("剩余应投"))==15,"原料分锅抵扣");
        // 前后均为 E、F 的相同批号，但 E 和 F 对应的原料互换，必须换配料批次。
        enable(E,true);
        rule(D,E,"","");
        weigh(C,F,6,"s1216-shared");
        reject("重试篡改原物料", () -> weigh(D,F,6,"s1216-shared"));
        reject("同一实物跨行换批", () -> mix.scanMaterial(WO,LINE,F,9,"OTHER",D));
        weigh(D,E,3,"s1216-de");
        var second = submit(13);
        check(!first.get("配料批次号").equals(second.get("配料批次号")), "替代目标对调必须换配料批次号");
        weigh(C,F,6,"s1216-cf3");
        weigh(D,F,3,"s1216-df3");
        var third = submit(4);
        check(!second.get("配料批次号").equals(third.get("配料批次号")), "实物变动必须换配料批次号");
        check(list(third,"明细").size()==2
                && list(third,"明细").stream().allMatch(r->F.equals(r.get("物料编号"))), "同实物不同原料须分行");
        weigh(C,C,2,"s1216-c4");
        weigh(D,D,.5,"s1216-d4");
        var fourth = submit(1.5);
        check(num(item(fourth,C).get("替代规则ID"))==0, "直投不挂替代规则");
        // 仅在本事务新建的直投记录上模拟历史数据，下一锅同料同批仍应沿用配料批次。
        check(db.update("UPDATE dbo.wo_mixing_list SET 原物料编号=NULL,原物料名称=NULL WHERE 单据编号=? AND asp_user1=?",
                fourth.get("单据编号"),USER)==2, "历史直投样本");
        weigh(D,D,.5,"s1216-d5");
        weigh(C,C,1,"s1216-c5");
        var fifth = submit(0);
        check(fourth.get("配料批次号").equals(fifth.get("配料批次号")), "历史直投与当前同批同料");
        var records = list(mix.recordDocs(first.get("混料主单号").toString(),"","",1,20),"list");
        check(records.size()==5 && records.stream().flatMap(r->list(r,"明细").stream())
                .anyMatch(r->E.equals(r.get("物料编号")) && C.equals(r.get("原物料编号"))), "电脑端记录");
    }

    public static void main(String[] args) {
        var source = new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true",
                System.getenv().getOrDefault("YINJIA_SQL_USER","yinjia"), Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS")));
        var db = new JdbcTemplate(source);
        try {
            new TransactionTemplate(new DataSourceTransactionManager(source)).executeWithoutResult(tx -> {
                tx.setRollbackOnly();
                new MixSubstituteCheck(db).run();
            });
        } finally {
            for (String table : List.of("bs_mix_bom","bs_mix_substitute","wo_mix_job_head","wo_mix_job_detail","wo_mixing_list","wo_mix_weigh")) {
                int n = db.queryForObject("SELECT COUNT(*) FROM dbo." + table + " WHERE asp_user1=?",Integer.class,USER);
                check(n==0,"回滚后仍有测试数据 " + table + " " + n);
            }
            System.out.println("回滚后六张表样本行数均为 0");
        }
        System.out.println("RESULT: PASS");
    }
}
