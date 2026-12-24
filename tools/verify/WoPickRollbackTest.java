import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.service.*;
import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import javax.sql.DataSource;
import java.util.*;

/** 仅连接本机测试账套。直接运行真实服务，不启定时任务、ERP、Web 或种子程序。整次试运行回滚。 */
@Configuration
@EnableTransactionManagement
@ComponentScan(basePackages={"com.yinjia.mes.service","com.yinjia.mes.panel"},lazyInit=true)
@Import(MobilePickController.class)
@SuppressWarnings("unchecked")
public class WoPickRollbackTest {
    @Bean DataSource dataSource() {
        var yaml=new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var cfg=yaml.getObject();
        String url=cfg.getProperty("yinjia.test-datasource.url");
        if (!url.startsWith("jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;"))
            throw new IllegalStateException("仅允许本机测试账套");
        return new DriverManagerDataSource(url,cfg.getProperty("yinjia.test-datasource.username"),
                cfg.getProperty("yinjia.test-datasource.password"));
    }
    @Bean JdbcTemplate jdbc(DataSource ds) { return new JdbcTemplate(ds); }
    @Bean DataSourceTransactionManager transactionManager(DataSource ds) {return new DataSourceTransactionManager(ds);}
    @Bean com.fasterxml.jackson.databind.ObjectMapper json(){return new com.fasterxml.jackson.databind.ObjectMapper();}

    static int checks;
    static void check(boolean ok,String msg){ if(!ok)throw new AssertionError(msg); checks++; }
    static void reject(Runnable action,String expected) {
        try { action.run(); throw new AssertionError("未拦截 "+expected); }
        catch (IllegalArgumentException|IllegalStateException ex){check(ex.getMessage().contains(expected),ex.getMessage());}
    }
    static Map<String,Object> counts(JdbcTemplate jdbc) {
        return jdbc.queryForMap("""
              SELECT (SELECT COUNT(*) FROM dbo.kucun) stock_rows,(SELECT COUNT(*) FROM dbo.outh) out_flows,
                (SELECT COUNT(*) FROM dbo.inh) in_flows, (SELECT COUNT(*) FROM dbo.wo_pick_doc) docs,(SELECT COUNT(*) FROM dbo.wo_pick_line) lines,
                (SELECT COUNT(*) FROM dbo.wo_pick_round) rounds,(SELECT COUNT(*) FROM dbo.wo_pick_batch) batches,
                (SELECT COUNT(*) FROM dbo.wo_pick_return) returns_count,(SELECT COUNT(*) FROM dbo.bd_material_out) outs,
                (SELECT COUNT(*) FROM dbo.bl_material_out) out_lines,(SELECT COUNT(*) FROM dbo.bd_material_ret) returns_head,
                (SELECT COUNT(*) FROM dbo.bl_material_ret) return_lines,(SELECT COUNT(*) FROM dbo.yj_doc_status) statuses,
                (SELECT COUNT(*) FROM dbo.s_allno) numbers,(SELECT COUNT(*) FROM dbo.yj_form_approval) approvals,
                (SELECT COUNT(*) FROM dbo.bs_mix_substitute) substitutes,
                (SELECT COUNT(*) FROM dbo.wo_pick_request_log) request_log
                """);
    }
    public static void main(String[] args) {
        run(WoPickRollbackTest::exercise);
    }

    static void run(java.util.function.BiConsumer<AnnotationConfigApplicationContext, JdbcTemplate> test) {
        System.setProperty("kingdee.push.warmup","false");
        DataSourceRouter.use(DataSourceRouter.TEST);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("admin",null,List.of()));
        try (var ctx=new AnnotationConfigApplicationContext(WoPickRollbackTest.class)) {
            var jdbc=ctx.getBean(JdbcTemplate.class);
            check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()",String.class)),"禁止非测试账套");
            var before=counts(jdbc);
            var tx=new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class));
            try {
                tx.executeWithoutResult(status->{
                    status.setRollbackOnly();
                    check("HSDZ_MES_TEST".equals(jdbc.queryForObject("SELECT DB_NAME()",String.class)),"错误账套");
                    test.accept(ctx,jdbc);
                });
            } finally {
                var after=counts(jdbc);
                check(before.equals(after),"回滚前后不一致 "+before+" "+after);
                System.out.println("ROLLBACK OK, unchanged counts: "+after);
            }
            System.out.println("PASS "+checks);
        } finally { DataSourceRouter.clear();SecurityContextHolder.clearContext(); }
    }

    static Map<String,Object> row(Map<String,Object> sheet,String code){
        return ((List<Map<String,Object>>)sheet.get("行")).stream().filter(r->code.equals(r.get("物料编码"))).findFirst().orElseThrow();
    }
    static double value(Map<String,Object> r,String key){return ((Number)r.get(key)).doubleValue();}
    static Map<String,Object> verifyTrace(JdbcTemplate db, String no, int line, String kind, String code,
             double requested, double issued, double draft, double returned, double pendingReturn, double due) {
        var hits=WoPickTraceService.load(db,no,line).stream()
                .filter(r->kind.equals(r.get("领料类型")) && code.equals(r.get("物料编码"))).toList();
        check(hits.size()==1,"同一工单行同一物料应汇总成一行 "+hits);
        var r=hits.getFirst();
        check(value(r,"工单行号")==line && value(r,"申请数量")==requested && value(r,"实发数量")==issued
                && value(r,"待审发料数量")==draft && value(r,"已退数量")==returned
                && value(r,"待审退料数量")==pendingReturn && value(r,"待发数量")==due,
                "领料进度与单据不符 "+r);
        return r;
    }
    static Map<String,Object> state(MobilePickController c,String no,int line) {
        return (Map<String,Object>)c.pickSheet(no,line).getData().get("工单");
    }
    static void setDone(JdbcTemplate db,String no,int line,String state) {
        check(db.update("UPDATE dbo.plang SET 完工状态=? WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'",
                state,no,line)==1,"完工行不唯一");
    }
    static void verifyIssue(MobilePickController c,long id,double approved,double pending,double due) {
        var doc=c.doc(id).getData();
        var item=((List<Map<String,Object>>)doc.get("领料明细")).getFirst();
        check(value(item,"已审核发料数量")==approved && value(item,"待审核数量")==pending
                && value(item,"已提交数量")==approved+pending && value(doc,"可领数量合计")==due,
                "发料审核与提交数量不一致 "+item);
        System.out.println("APPROVED "+approved+" PENDING "+pending+" DUE "+due);
    }

    // 在同一测试事务模拟已达入库量的结案行，校验真实按钮入口。返回后还原原行以继续原流程。
    static void rejectClosed(JdbcTemplate db, String no, int line, Runnable operation) {
        var old=db.queryForMap("SELECT id,ja,rk_sl FROM dbo.plang WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'",no,line);
        db.update("UPDATE dbo.plang SET ja='Y',rk_sl=pl_sl WHERE id=?",old.get("id"));
        try { reject(operation,"请先取消工单结案"); }
        finally { db.update("UPDATE dbo.plang SET ja=?,rk_sl=? WHERE id=?",old.get("ja"),old.get("rk_sl"),old.get("id")); }
    }

    static void multiLine(MobilePickController c, JdbcTemplate db, WoPickDocService docs) {
        var candidate=db.queryForList("""
            WITH active AS (SELECT p.pl_no,p.pl_xc, (生产限制) AS 限制 FROM dbo.plang p
            WHERE ISNULL(p.asp_cancel,'N')<>'Y'
            AND NOT EXISTS(SELECT 1 FROM dbo.wo_pick_doc d WHERE d.工单号=p.pl_no)
            AND NOT EXISTS(SELECT 1 FROM dbo.bd_material_out h WHERE h.加工单号=p.pl_no)
            AND NOT EXISTS(SELECT 1 FROM dbo.bd_material_ret h WHERE h.加工单号=p.pl_no)
            AND NOT EXISTS(SELECT 1 FROM dbo.wo_pick_request_log l WHERE l.工单号=p.pl_no))
            SELECT TOP 1 pl_no FROM active GROUP BY pl_no HAVING COUNT(*)>1 AND COUNT(*)=COUNT(DISTINCT pl_xc)
            AND MIN(pl_xc)>0 AND MAX(限制)=N'' ORDER BY pl_no DESC
            """.replace("生产限制",ProductionOrderGuard.requestRestrictionSql()),String.class);
        if(candidate.isEmpty()){System.out.println("SKIP no untouched multi-line scheduled work order");return;}
        String no=candidate.getFirst();
        var lines=((List<Map<String,Object>>)c.createWoStatus(no).getData().get("list")).stream()
                .filter(r->no.equals(r.get("工单号"))).toList();
        var first=lines.getFirst();
        int size=lines.size(), line=((Number)first.get("工单行号")).intValue();
        check(size>1 && value(first,"整单总行数")==size,"整单行数");
        setDone(db,no,line,"已完工");
        check("领料完成".equals(state(c,no,line).get("请领状态")),"零申请完工未停请");
        var remaining=(List<Map<String,Object>>)c.createWoStatus(no).getData().get("list");
        check(remaining.stream().noneMatch(r->no.equals(r.get("工单号")) && value(r,"工单行号")==line),"完工行仍在待请领列表");
        var other=state(c,no,((Number)lines.getLast().get("工单行号")).intValue());
        check("请领中".equals(other.get("请领状态")) && value(other,"整单已完成行数")==1,"单行完工误关其他行");
        setDone(db,no,line,"");
        check("请领中".equals(state(c,no,line).get("请领状态")),"撤回完工未恢复");
        db.update("UPDATE dbo.plang SET rk_sl=pl_sl,ja='N' WHERE pl_no=? AND pl_xc=?",no,line);
        check("领料完成".equals(state(c,no,line).get("请领状态")),"入库达标未停请");
        long id=docs.insert(no,line,"TRACE","追溯验证",null,null,2,"admin");
        db.update("""
            INSERT INTO dbo.wo_pick_line(单头id,行号,物料编码,物料名称,计量单位,需求数量,实领数量,asp_cancel)
            VALUES (?,1,'TRACE',N'追溯验证','PCS',7,4,'N'),(?,2,'TRACE**TB',N'免领','PCS',7,0,'N')
            """,id,id);
        verifyTrace(db,no,line,"组装","TRACE",7,0,0,0,0,7);
        check(WoPickTraceService.load(db,no,((Number)lines.getLast().get("工单行号")).intValue()).isEmpty(),"串入其他工单行");
        check(WoPickTraceService.load(db,no,null).size()==1,"整单追溯重复或计入了免领物料");
        System.out.println("MULTI-LINE OK "+size);
    }
    static void exercise(AnnotationConfigApplicationContext ctx,JdbcTemplate jdbc) {
        var c=ctx.getBean(MobilePickController.class);
        var buttons=ctx.getBean(ButtonService.class);
        var wo=jdbc.queryForMap("""
            SELECT TOP 1 p.pl_no wo,p.pl_xc line FROM dbo.plang p
            WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND (生产限制)=N'' AND p.pl_sl>=100
              AND EXISTS(SELECT 1 FROM dbo.bs_asm_bom b WHERE b.产品编码=p.dm AND b.工序=N'组装'
                AND ISNULL(b.asp_cancel,'N')<>'Y' AND b.标准用量>=1 AND ISNULL(b.计量单位,N'')<>N'' AND b.子件编码 NOT LIKE '%**TB%')
              AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc WHERE 工单号=p.pl_no)
              AND NOT EXISTS (SELECT 1 FROM dbo.bd_material_out WHERE 加工单号=p.pl_no)
            ORDER BY p.pl_no DESC,p.pl_xc
            """.replace("生产限制",ProductionOrderGuard.requestRestrictionSql()));
        String no=wo.get("wo").toString();
        int line=((Number)wo.get("line")).intValue();
        var sheet=c.pickSheet(no,line).getData();
        var bom=(Map<String,Object>)sheet.get("BOM");
        var material=((List<Map<String,Object>>)sheet.get("行")).stream().filter(r->value(r,"剩余数量")>=100
                && !r.get("计量单位").toString().isBlank()).findFirst().orElseThrow();
        String code=material.get("物料编码").toString();
        double orig=value(material,"剩余数量");
        System.out.println("BOM rows OK, available "+orig);
        Map<String,Object> req=new LinkedHashMap<>(Map.of("woNo",no,"line",line,"BOM单据编号",bom.get("单据编号"),
              "BOM版本号",bom.get("版本号"),"申请版本",sheet.get("申请版本"),"打印",true));
        var item=Map.of("物料编码",code,"数量",45);
        req.put("行",List.of(Map.of("物料编码",code,"数量",orig+1)));
        reject(()->c.generateBatch(req),"超出可请领");
        req.put("行",List.of(item,item));
        reject(()->c.generateBatch(req),"重复");
        req.put("行",List.of(item));
        var made=c.generateBatch(req).getData();
        long id=((Number)made.get("id")).longValue();
        String first=(String)made.get("领料单号");
        check(((Map<?,?>)made.get("打印")).get("二维码内容").toString().endsWith("@A@"+first),"纸面单号");
        check(value(c.locate(no,line,"A",first).getData(),"id")==id,"二维码定位");
        reject(()->c.generateBatch(req),"进度已变化");
        var after=row(c.pickSheet(no,line).getData(),code);
        verifyTrace(jdbc,no,line,"组装",code,45,0,0,0,0,45);
        var board=ctx.getBean(ScheduleBoardService.class);
        long rowId=jdbc.queryForObject("SELECT id FROM dbo.plang WHERE pl_no=? AND pl_xc=? AND ISNULL(asp_cancel,'N')<>'Y'",
                Long.class,no,line);
        var trace=board.workOrderTrace(no,rowId);
        check(((List<?>)trace.get("领料进度")).size()==1 && ((List<?>)trace.get("领料数据")).isEmpty(),
                "申请应进入进度，未发料不能虚构出库明细");
        check("按工单行".equals(((Map<?,?>)trace.get("分段口径")).get("领料进度")),"追溯范围错误");
        reject(()->board.workOrderTrace(no,-1L),"未找到有效工单行");
        check(value(after,"待发数量")==45 && value(after,"剩余数量")==orig-45,"待发占用");
        check(jdbc.queryForObject("SELECT COUNT(*) FROM dbo.bd_material_out WHERE 单据编号=?",Integer.class,first)==0,"申请不产生出库单");
        setDone(jdbc,no,line,"生产完工");
        var stopped=state(c,no,line);
        check("待仓库处理".equals(stopped.get("请领状态")) && "请领单未结单".equals(stopped.get("请领待办")),"漏掉待发申请");
        reject(()->c.generateBatch(req),"生产完工");
        reject(()->c.generate(Map.of("woNo",no,"line",line,"kind","混料")),"生产完工");
        var wh=jdbc.queryForMap("SELECT TOP 1 仓库编码,仓库名称 AS 仓库 FROM dbo.bs_wh WHERE ISNULL(状态,N'启用')=N'启用' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 仓库编码");
        List<String> outs=new ArrayList<>();
        for(int qty : List.of(30,20)){
            Object rev=c.doc(id).getData().get("revision");
            check(value(c.scanMaterial(Map.of("id",id,"code",code)).getData(),"待领数量")== (qty==30?45:15),"待发量");
            // 请领 45，分两轮发 30 和 20。第二轮允许超发 5，按 50 审核和退料。
            var lot=new LinkedHashMap<String,Object>(wh);
            lot.put("批号","TEST-LOT");lot.put("数量",qty);
            Map<String,Object> set=Map.of("id",id,"code",code,"revision",rev,"qty",qty,"batches",List.of(lot));
            reject(()->c.setQty(Map.of("id",id,"side","back","code",code,"qty",1)),"生产退料");
            Object newRev=c.setQty(set).getData().get("revision");
            if(qty==30) verifyTrace(jdbc,no,line,"组装",code,45,0,0,0,0,45);
            reject(()->c.setQty(set),"发料明细已变化");
            check(newRev.equals(c.doc(id).getData().get("revision")),"暂存版本不一致");
            Map<String,Object> issue=Map.of("id",id,"revision",newRev,"roundToken",UUID.randomUUID().toString());
            var out=c.submit(issue).getData();
            check(Boolean.TRUE.equals(c.submit(issue).getData().get("幂等")),"重复发料");
            check(Boolean.valueOf(qty==20).equals(out.get("完成")),"分轮结单");
            check(value(out,"已领合计")== (qty==30?30:50) && value(out,"需求合计")==45,"累计实发或申请快照错误");
            outs.add(out.get("领料单号").toString());
            verifyTrace(jdbc,no,line,"组装",code,45,qty==30?30:50,qty==30?30:50,0,0,qty==30?15:0);
            var balance=row(c.pickSheet(no,line).getData(),code);
            check(value(balance,"待审核数量")== (qty==30?30:50) && value(balance,"净已领数量")==0
                    && value(balance,"待发数量")== (qty==30?15:0) && value(balance,"剩余数量")==orig-(qty==30?45:50),"错计草稿 "+balance);
            System.out.println("ISSUE "+qty+" OK "+outs);
        }
        check(!outs.get(0).equals(outs.get(1))&&first.equals(outs.get(0)),"轮次单号重复");
        check("领料出库待审核".equals(state(c,no,line).get("请领待办")),"仅提交出库就完成");
        verifyIssue(c,id,0,50,0);
        for (String out:outs) buttons.callButton("MATERIAL_OUT","审核",new HashMap<>(Map.of("编号",out)),null);
        verifyIssue(c,id,50,0,0);
        check("领料完成".equals(state(c,no,line).get("请领状态")),"BOM 剩余量阻塞完成");
        var secondOut=new HashMap<String,Object>(Map.of("编号",outs.get(1)));
        rejectClosed(jdbc,no,line,()->buttons.callButton("MATERIAL_OUT","弃审",secondOut,null));
        verifyIssue(c,id,50,0,0);
        buttons.callButton("MATERIAL_OUT","弃审",secondOut,null);
        verifyIssue(c,id,30,20,0);
        verifyTrace(jdbc,no,line,"组装",code,45,50,20,0,0,0);
        var held=row(c.pickSheet(no,line).getData(),code);
        check(value(held,"净已领数量")==30 && value(held,"待审核数量")==20 && value(held,"剩余数量")==orig-50,"弃审数量错误");
        check(c.recalls(id).getData().isEmpty() && "已完成".equals(c.doc(id).getData().get("状态")),"弃审不应要求重发");
        check("待仓库处理".equals(state(c,no,line).get("请领状态")),"弃审未回到待审核");
        rejectClosed(jdbc,no,line,()->buttons.callButton("MATERIAL_OUT","删除",secondOut,null));
        verifyIssue(c,id,30,20,0);
        buttons.callButton("MATERIAL_OUT","删除",secondOut,null);
        verifyIssue(c,id,30,0,15);
        verifyTrace(jdbc,no,line,"组装",code,45,30,0,0,0,15);
        var returnedRound=c.recalls(id).getData();
        check(returnedRound.size()==1 && outs.get(1).equals(returnedRound.getFirst().get("领料单号")),"删除影响其他轮次");
        var batch=new LinkedHashMap<String,Object>(wh);
        batch.put("批号","TEST-LOT");batch.put("数量",20);
        var newDraft=c.setQty(Map.of("id",id,"code",code,"revision",c.doc(id).getData().get("revision"),
                "qty",20,"batches",List.of(batch))).getData();
        var replacement=c.submit(Map.of("id",id,"revision",newDraft.get("revision"),
                "roundToken",UUID.randomUUID().toString())).getData();
        var replaced=outs.set(1,replacement.get("领料单号").toString());
        check(!outs.get(1).equals(replaced) && c.recalls(id).getData().isEmpty(),"重发后未切换新轮次");
        buttons.callButton("MATERIAL_OUT","审核",new HashMap<>(Map.of("编号",outs.get(1))),null);
        verifyIssue(c,id,50,0,0);
        var approved=row(c.pickSheet(no,line).getData(),code);
        check(value(approved,"净已领数量")==50 && value(approved,"待审核数量")==0,"审核后净已领 "+approved);
        System.out.println("OUT AUDIT OK");
        var back=c.submitReturn(Map.of("id",id,"items",List.of(Map.of("code",code,"qty",5,"来源领料单号",first)))).getData();
        String ret=back.get("退料单号").toString();
        verifyTrace(jdbc,no,line,"组装",code,45,50,0,0,5,0);
        check("生产退料待审核".equals(state(c,no,line).get("请领待办")),"漏掉待审退料");
        check(value(c.returnScan(Map.of("id",id,"code",code)).getData(),"可退数量")==45,"同批多轮退料重复核销");
        check(value(row(c.pickSheet(no,line).getData(),code),"剩余数量")==orig-50,"退料草稿提前释放额度");
        buttons.callButton("MATERIAL_RET","审核",new HashMap<>(Map.of("编号",ret)),null);
        var audited=verifyTrace(jdbc,no,line,"组装",code,45,50,0,5,0,0);
        var history=(List<Map<String,Object>>)audited.get("过程明细");
        check(history.stream().anyMatch(e->ret.equals(e.get("单据编号")) && value(e,"数量")==5)
                && history.stream().anyMatch(e->outs.get(1).equals(e.get("单据编号")) && value(e,"数量")==20),
                "缺少重发或退料单 "+history);
        var net=row(c.pickSheet(no,line).getData(),code);
        check(value(net,"净已领数量")==45 && value(net,"剩余数量")==orig-45,"已审退料未释放额度 "+net);
        System.out.println("RETURN "+ret+" OK (30+20-5=45)");
        check("领料完成".equals(state(c,no,line).get("请领状态")),"已审退料不应强迫补领");
        setDone(jdbc,no,line,"");
        check(value(c.returnScan(Map.of("id",id,"code",code)).getData(),"可退数量")==45,"退料审核后重复扣减");
        var list=c.returnables(outs.get(1)).getData();
        check(value(list,"total")==1,"退料列表漏掉第二轮");
        req.put("申请版本",c.pickSheet(no,line).getData().get("申请版本"));
        req.put("行",List.of(Map.of("物料编码",code,"数量",5)));
        long next=((Number)c.generateBatch(req).getData().get("id")).longValue();
        check(next!=id,"二次请领未生成独立申请");
        // 前一批超发的 5 不能抵新申请，退回的 5 也不增加原申请的待发。
        verifyTrace(jdbc,no,line,"组装",code,50,50,0,5,0,5);
        var second=row(c.pickSheet(no,line).getData(),code);
        check(value(second,"待发数量")==5 && value(second,"剩余数量")==orig-50,"退后补领失败");
        c.close(Map.of("id",next,"revision",c.doc(next).getData().get("revision")));
        check(value(row(c.pickSheet(no,line).getData(),code),"剩余数量")==orig-45,"手工结单未释放占用");
        check(value(verifyTrace(jdbc,no,line,"组装",code,50,50,0,5,0,0),"已结未发数量")==5,"结单未发差额被前批超发抵扣");
        c.reopen(Map.of("id",next,"revision",c.doc(next).getData().get("revision")));
        check(value(row(c.pickSheet(no,line).getData(),code),"剩余数量")==orig-50,"重开未恢复占用");
        check(value(verifyTrace(jdbc,no,line,"组装",code,50,50,0,5,0,5),"已结未发数量")==0,"重开后已结未发仍有差额");
        c.close(Map.of("id",next,"revision",c.doc(next).getData().get("revision")));
        req.put("申请版本",c.pickSheet(no,line).getData().get("申请版本"));
        req.put("行",List.of(Map.of("物料编码",code,"数量",orig-45)));
        long last=((Number)c.generateBatch(req).getData().get("id")).longValue();
        reject(()->c.reopen(Map.of("id",next,"revision",c.doc(next).getData().get("revision"))),"超出工单");
        check(value(row(c.pickSheet(no,line).getData(),code),"剩余数量")==0,"重复占用");
        System.out.println("REAPPLY / CLOSE / REOPEN OK");
        var guard=ctx.getBean(WoPickDraftGuard.class);
        for (String panel:List.of("MATERIAL_OUT","MATERIAL_RET")){
            boolean out=panel.equals("MATERIAL_OUT");
            String number=out?first:ret;
            var verify=guard.beforeSave(panel,number,List.of());
            verify.run();
            var table=out?"bl_material_out":"bl_material_ret";
            jdbc.update("UPDATE dbo."+table+" SET 数量=数量+1 WHERE 单据编号=?",number);
            reject(verify,"不可修改");
            jdbc.update("UPDATE dbo."+table+" SET 数量=数量-1 WHERE 单据编号=?",number);
        }
        System.out.println("DRAFT GUARDS OK");

        // 最后一张申请已占满工单额度，首轮多发 5 后作废，恢复原待发量。
        double actual=orig-40;
        var lot=new LinkedHashMap<String,Object>(wh);
        lot.put("批号","TEST-LOT");lot.put("数量",actual);
        var saved=c.setQty(Map.of("id",last,"code",code,"revision",c.doc(last).getData().get("revision"),
                "qty",actual,"batches",List.of(lot))).getData();
        var extra=c.submit(Map.of("id",last,"revision",saved.get("revision"),"roundToken",UUID.randomUUID().toString())).getData();
        check(value(row(c.pickSheet(no,line).getData(),code),"超额数量")==5,"工单超发未按实计入");
        setDone(jdbc,no,line,"生产完工");
        var form=new HashMap<String,Object>(Map.of("编号",extra.get("领料单号")));
        buttons.callButton("MATERIAL_OUT","审核",form,null);
        verifyIssue(c,last,actual,0,0);
        buttons.callButton("MATERIAL_OUT","弃审",form,null);
        verifyIssue(c,last,0,actual,0);
        check(c.recalls(last).getData().isEmpty(),"弃审产生错误提醒");
        buttons.callButton("MATERIAL_OUT","删除",new HashMap<>(Map.of("编号",extra.get("领料单号"))),null);
        verifyIssue(c,last,0,0,orig-45);
        var notices=c.recalls(last).getData();
        check(notices.size()==1 && extra.get("领料单号").equals(notices.getFirst().get("领料单号")),"未提示删除轮次");
        check("待仓库处理".equals(state(c,no,line).get("请领状态")),"删除后完工行仍应停请");
        var reverted=row(c.pickSheet(no,line).getData(),code);
        check(value(reverted,"待审核数量")==0 && value(reverted,"待发数量")==orig-45
                && value(reverted,"超额数量")==0,"超发作废回退失败 "+reverted);
        check(value(c.scanMaterial(Map.of("id",last,"code",code)).getData(),"待领数量")==orig-45,"作废未恢复待发数量");
        System.out.println("VOID OVERISSUE OK");
        // 第一轮只有 1 个，第二轮已覆盖全部需求。删除第一轮，不能再提示发料。
        lot.put("数量",1);
        var redo=c.setQty(Map.of("id",last,"code",code,"revision",c.doc(last).getData().get("revision"),
                "qty",1,"batches",List.of(lot))).getData();
        var resent=c.submit(Map.of("id",last,"revision",redo.get("revision"),"roundToken",UUID.randomUUID().toString())).getData();
        check(!extra.get("领料单号").equals(resent.get("领料单号")) && c.recalls(last).getData().isEmpty(),"重新发料沿用旧单号或仍提示");
        lot.put("数量",orig-45);
        var rest=c.setQty(Map.of("id",last,"code",code,"revision",c.doc(last).getData().get("revision"),
                "qty",orig-45,"batches",List.of(lot))).getData();
        c.submit(Map.of("id",last,"revision",rest.get("revision"),"roundToken",UUID.randomUUID().toString()));
        buttons.callButton("MATERIAL_OUT","删除",new HashMap<>(Map.of("编号",resent.get("领料单号"))),null);
        verifyIssue(c,last,0,orig-45,0);
        check("已完成".equals(c.doc(last).getData().get("状态")) && c.recalls(last).getData().isEmpty(),"剩余轮次已发足却误重开");
        multiLine(c,jdbc,ctx.getBean(WoPickDocService.class));

        // 只改变本事务刚创建的退料。旧单失去来源时应保留实际退料，不能重复冲减申请物料。
        jdbc.update("UPDATE dbo.wo_pick_return SET 领料单号='TRACE-OLD' WHERE 退料单号=?",ret);
        var unmatched=WoPickTraceService.load(jdbc,no,line);
        var old=unmatched.stream().filter(r->"未分类".equals(r.get("领料类型"))).findFirst().orElseThrow();
        check(old.get("申请数量")==null && old.get("待发数量")==null && value(old,"已退数量")==5
                && unmatched.stream().mapToDouble(r->value(r,"已退数量")).sum()==5,"旧退料遗漏或重复");
        jdbc.update("UPDATE dbo.yj_doc_status SET canceled='Y' WHERE panel_code='MATERIAL_RET' AND doc_no=?",ret);
        check(WoPickTraceService.load(jdbc,no,line).stream().allMatch(r->value(r,"已退数量")==0),"作废退料仍在统计");
    }
}
