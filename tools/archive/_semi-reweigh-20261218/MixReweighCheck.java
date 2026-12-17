import com.yinjia.mes.service.MixBomService;
import com.yinjia.mes.service.MixScanService;
import com.yinjia.mes.service.SemiPrintService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.*;

/** JDK 25，类路径含 backend/target/classes、Spring JDBC/事务、SLF4J 和 SQL Server JDBC。
 *  仅本机测试账套，测试配方和所有操作在同一回滚事务内，最后复查各表。 */
class MixReweighCheck {
    static final String USER = "mixWeigh1218", KG = "A-58-01", G = "HP-08";
    static final String WO = "GD-2026-09-0060", PRODUCT = "C-95-43";
    static final int LINE = 4;
    final JdbcTemplate db;
    final MixScanService mix;
    final SemiPrintService semi;

    MixReweighCheck(JdbcTemplate db) {
        this.db = db;
        mix = new MixScanService(db,new MixBomService(db));
        semi = new SemiPrintService(db);
    }

    static void check(boolean ok,String msg) { if (!ok) throw new AssertionError(msg); }
    static void expect(Object actual,String qty) {
        check(new BigDecimal(actual.toString()).compareTo(new BigDecimal(qty))==0,actual+" != "+qty);
    }
    static void reject(String text,Runnable action) {
        try { action.run(); throw new AssertionError("未拦截 "+text); }
        catch (IllegalStateException | IllegalArgumentException ex) { check(ex.getMessage().contains(text),ex.getMessage()); }
    }
    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> rows(Map<String,Object> data,String key) {
        return (List<Map<String,Object>>)data.get(key);
    }
    static long last(Map<String,Object> data) {
        return ((Number)rows(data,"复称明细").getLast().get("行id")).longValue();
    }

    void fixture() {
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)),"仅限测试账套");
        var order = mix.workOrderLines(WO, LINE).getFirst();
        check(PRODUCT.equals(order.get("产品编码")),"工单产品已变动");
        expect(order.get("排产数量"),"100");
        check(db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM dbo.bs_mix_bom WHERE 产品编号=? OR 单据编号='MB-R1218')
                    +(SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 工单号=? AND 工单行号=?)
                    +(SELECT COUNT(*) FROM dbo.wo_mix_job_head WHERE 工单号=? AND 工单行号=?)
                """,Integer.class,PRODUCT,WO,LINE,WO,LINE)==0,"测试工单已占用");
        db.update("""
                INSERT dbo.bs_mix_bom(单据编号,产品编号,版本号,行序,物料编号,物料名称,单支含量g,超额数量,asp_user1,asp_cancel)
                VALUES('MB-R1218',?,'V-test',1,?,N'主料','348.428','0',?,'N'),
                      ('MB-R1218',?,'V-test',2,?,N'辅料','120.491444','0',?,'N')
                """,PRODUCT,KG,USER,PRODUCT,G,USER);
    }

    Map<String,Object> order() {
        return new HashMap<>(Map.of("工单号",WO,"工单行号",LINE,"本次锅次",1));
    }

    Map<String,Object> feed(String code,String unit,double weight,double previous,String key) {
        var req = order();
        req.putAll(Map.of("物料编号",code,"物料批次","LOT","单位",unit,
                "实际用量",weight,"前次实投",previous,"请求号","rw18-"+key));
        return mix.saveScan(req,USER);
    }

    String runMix() {
        db.update("UPDATE dbo.bs_mix_bom SET 物料编号='NO-UOM-R1218' WHERE 单据编号='MB-R1218' AND 行序=2");
        reject("NO-UOM-R1218 缺少计量单位",()->mix.taskOf(WO,LINE,0));
        db.update("UPDATE dbo.bs_mix_bom SET 物料编号=? WHERE 单据编号='MB-R1218' AND 行序=2",G);
        var task = mix.taskOf(WO,LINE,0);
        var lines = rows(task,"明细");
        expect(lines.getFirst().get("本批应投"),"34.8428");
        expect(lines.getLast().get("本批应投"),"12049.1444");
        expect(task.get("应投合计"),"46.8919");
        feed(KG,"kg",12,0,"a");
        expect(feed(KG,"kg",12,0,"a").get("实际用量"),"12");
        reject("累计实投",()->feed(KG,"kg",12,0,"stale"));
        reject("单位",()->feed(G,"kg",12,0,"unit"));
        reject("批次",()->mix.scanMaterial(WO,LINE,KG,0,"other"));
        reject("尚未确认",()->mix.saveDoc(order(),USER));
        feed(G,"g",12049.2,0,"g");
        feed(KG,"kg",12,12,"b");
        reject("未投足",()->mix.saveDoc(order(),USER));
        var split = rows(mix.taskOf(WO,LINE,0),"明细").getFirst();
        expect(split.get("待投"),"10.8428");
        check(Boolean.FALSE.equals(split.get("已确认")),"部分投料不算达量");
        expect(feed(KG,"kg",10.8428,24,"c").get("实际用量"),"34.8428");
        expect(mix.openDocs(WO).getFirst().get("实投合计"),"46.892");
        var saved = mix.saveDoc(order(),USER);
        String no = saved.get("单据编号").toString();
        expect(saved.get("实际用量合计"),"46.892");
        expect(mix.docsOf(WO,LINE,no).getFirst().get("实际用量合计"),"46.892");
        expect(semi.docOf(no).get("投料合计"),"46.892");
        expect(semi.openDocs(no,30).getFirst().get("投料合计"),"46.892");
        check(rows(rows(saved,"明细").getFirst(),"称量明细").size()==3,"原料三秤");
        System.out.println(no+" · 12 + 12 + 10.8428 kg，辅料 12049.2 g，整锅 46.892 kg");
        return no;
    }

    Map<String,Object> append(String no,long last,double weight,String key) {
        return semi.append(Map.of("混料单号",no,"最后行id",last,"重量",weight,"请求号","rw18-"+key),USER);
    }
    void runReweigh(String no) {
        reject("至少一秤",()->semi.weigh(Map.of("混料单号",no,"最后行id",0),USER));
        reject("稳定读数",()->append(no,0,0,"invalid"));
        long a = last(append(no,0,15,"1"));
        expect(append(no,0,15,"1").get("复称合计"),"15");
        reject("已经处理",()->append(no,0,16,"1"));
        reject("已变动",()->append(no,0,15,"stale"));
        reject("复称",()->mix.confirmDoc(no,USER));
        reject("已有复称",()->semi.weigh(Map.of("混料单号",no,"重量",17,"物料水分","8%"),USER));
        long b = last(append(no,a,15,"2"));
        var wrong = append(no,b,3,"wrong");
        var undo = Map.<String,Object>of("混料单号",no,"行id",last(wrong));
        reject("已变动",()->semi.undoLast(Map.of("混料单号",no,"行id",a),USER));
        reject("本人",()->semi.undoLast(undo,"tester"));
        expect(semi.undoLast(undo,USER).get("复称合计"),"30");
        reject("已经处理",()->append(no,b,3,"wrong"));
        long c = last(append(no,b,16.8428,"3"));
        var reopened = new SemiPrintService(db).docOf(no);
        check(rows(reopened,"复称明细").size()==3 && rows(reopened,"明细").isEmpty(),"刷新续称不成件");
        expect(reopened.get("复称合计"),"46.8428");
        var pending = mix.unconfirmedDocs(no,10).getFirst();
        expect(pending.get("投料合计"),"46.892");
        expect(pending.get("复称合计"),"46.8428");
        expect(pending.get("复称次数"),"3");
        reject("已变动",()->semi.weigh(Map.of("混料单号",no,"最后行id",b,"物料水分","8%"),USER));
        reject("物料水分",()->semi.weigh(Map.of("混料单号",no,"最后行id",c),USER));
        var submit = Map.<String,Object>of("混料单号",no,"最后行id",c,"物料水分","8%","来源","MIX","重量",999);
        var piece = semi.weigh(submit,USER);
        expect(piece.get("重量"),"46.8428");
        check(piece.get("二维码内容").toString().endsWith("|46.8428"),"二维码应为整锅复称合计");
        check("8%".equals(mix.docRows(no).get("物料水分")),"水分回写");
        reject("只有一件",()->semi.weigh(submit,USER));
        reject("已完成复称",()->append(no,c,1,"after"));
        reject("已完成复称",()->semi.undoLast(Map.of("混料单号",no,"行id",c),USER));
        long id = ((Number)piece.get("行id")).longValue();
        check(semi.markPrinted(id)==1,"只印一次");
        check(semi.undoPiece(id,USER)==1,"整锅重称");
        var cleared = semi.docOf(no);
        check(rows(cleared,"复称明细").isEmpty() && rows(cleared,"明细").isEmpty(),"撤回后件和秤次清空");
        var legacy = semi.weigh(Map.of("混料单号",no,"重量",46.8,"来源","MIX","物料水分","7%"),USER);
        expect(legacy.get("重量"),"46.8");
        check(rows(semi.docOf(no),"明细").size()==1,"旧版单秤提交");
        mix.confirmDoc(no,USER);
        check(mix.unconfirmedDocs(no,10).isEmpty(),"签名后移出待确认");
        System.out.println(no+" · 15 + 15 + 16.8428 kg，合计 46.8428 kg，复称一次成件及重称通过");
    }

    public static void main(String[] args) {
        var ds = new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=true;trustServerCertificate=true",
                System.getenv().getOrDefault("YINJIA_SQL_USER","yinjia"),Objects.requireNonNull(System.getenv("YINJIA_SQL_PASS")));
        var db = new JdbcTemplate(ds);
        try {
            new TransactionTemplate(new DataSourceTransactionManager(ds)).executeWithoutResult(tx -> {
                tx.setRollbackOnly();
                var test = new MixReweighCheck(db);
                test.fixture();
                test.runReweigh(test.runMix());
            });
        } finally {
            for (String table : List.of("bs_mix_bom","wo_mix_job_head","wo_mix_job_detail","wo_mixing_list",
                    "wo_mix_weigh","wo_semi_print","wo_semi_weigh")) {
                int count = db.queryForObject("SELECT COUNT(*) FROM dbo."+table+" WHERE asp_user1=?",Integer.class,USER);
                check(count==0,"回滚失败 "+table);
            }
            System.out.println("回滚后七张表样本残留 0 行");
        }
        System.out.println("RESULT: PASS");
    }
}
