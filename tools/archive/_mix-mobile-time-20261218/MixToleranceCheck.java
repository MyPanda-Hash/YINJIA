import com.yinjia.mes.service.MixBomService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.Map;

/** 复用本地四单验证连接与分次投料夹具，全程只进测试库，逐例回滚。 */
class MixToleranceCheck extends MixReweighCheck {
    int pot = 1;
    double limit = 20;

    MixToleranceCheck(JdbcTemplate db) { super(db); }
    @Override Map<String,Object> order() {
        var request = super.order();
        request.put("本次锅次",pot);
        request.put("最大混料重量",limit);
        request.put("已确认偏差",true); // 旧客户端不允许越过范围
        request.put("允许误差百分比",100);
        return request;
    }

    void verify(String test) {
        fixture();
        db.update("UPDATE dbo.bs_mix_bom SET 单支含量g='200',添加比例='50.00%',超额数量='3' WHERE 单据编号='MB-R1218'");
        var task = mix.taskOf(WO,LINE,limit);
        expect(task.get("整单应投合计"),"40");
        var first = rows(task,"明细").getFirst();
        expect(first.get("称量目标"),"10");
        expect(first.get("允许下限"),"9.7");
        expect(first.get("允许上限"),"10.3");
        check("50.00%".equals(first.get("配方比例")),"工艺比例");
        var second = mix.scanMaterial(WO,LINE,G,limit,"LOT");
        expect(second.get("允许下限"),"9700");
        expect(second.get("允许上限"),"10300");
        if (test.equals("工单净量")) {
            db.update("UPDATE dbo.bs_mix_bom SET 单支含量g='25.58',添加比例='12.05%' WHERE 单据编号='MB-R1218' AND 行序=2");
            var hp = rows(mix.taskOf(WO,LINE,0),"明细").getLast();
            expect(hp.get("整单应投"),"2558");
            expect(hp.get("称量目标"),"2560");
            expect(MixBomService.netRequirement(25.58,20015),"511983.7");
            db.update("UPDATE dbo.bs_mix_bom SET 超额数量='0' WHERE 单据编号='MB-R1218'");
            hp = rows(mix.taskOf(WO,LINE,0),"明细").getLast();
            expect(hp.get("允许下限"),"2558");
            expect(hp.get("允许上限"),"2558");
            return;
        }
        feed(KG,"kg",5,0,"a");
        feed(G,"g",test.equals("超上限")?10300.1:10300,0,"b");
        reject("超出允许范围",()->mix.saveDoc(order(),USER));
        feed(KG,"kg",4.6999,5,"c");
        reject("超出允许范围",()->mix.saveDoc(order(),USER));
        feed(KG,"kg",0.0001,9.6999,"d");
        if (test.equals("超上限")) {
            reject("超出允许范围",()->mix.saveDoc(order(),USER));
            return;
        }
        var saved = mix.saveDoc(order(),USER);
        expect(saved.get("剩余应投合计"),"20");
        var lines = rows(mix.taskOf(WO,LINE,0),"明细");
        expect(lines.getFirst().get("本批应投"),"10.3");
        expect(lines.getLast().get("本批应投"),"9700");
        pot = 2;
        limit = 0;
        feed(KG,"kg",10,0,"e");
        feed(G,"g",9500,0,"f");
        saved = mix.saveDoc(order(),USER);
        check(Boolean.TRUE.equals(saved.get("是否混完")),"末锅合格不留尾差锅");
        var finished = mix.taskOf(WO,LINE,0);
        expect(finished.get("已投合计"),"39.5");
        expect(finished.get("剩余应投合计"),"0");
    }

    public static void main(String[] args) {
        try (var conn = FourDocAudit.conn("HSDZ_MES_TEST")) {
            var ds = new SingleConnectionDataSource(conn,true);
            var db = new JdbcTemplate(ds);
            var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
            for (var test : new String[]{"工单净量","超上限","闭区间、分次累计、净额扣减、尾锅"}) {
                tx.executeWithoutResult(status -> {
                    status.setRollbackOnly();
                    new MixToleranceCheck(db).verify(test);
                });
                for (String table : new String[]{"bs_mix_bom","wo_mix_job_head","wo_mix_job_detail","wo_mixing_list",
                        "wo_mix_weigh","wo_semi_print","wo_semi_weigh"})
                    check(db.queryForObject("SELECT COUNT(*) FROM dbo."+table+" WHERE asp_user1=?",Integer.class,USER)==0,table);
                System.out.println("PASS "+test+"，事务回滚后七张表样本残留 0");
            }
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
