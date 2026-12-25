import com.yinjia.mes.controller.MobilePickController;
import com.yinjia.mes.service.*;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;

/**
 * 与 WoPickRollbackTest 一起编译。仅本机测试账套，复用真实控制器、审核与强制回滚。
 * 选用尚无出库/领料申请的工单行，直接建立两种申请快照，不改配方或商品。
 */
@SuppressWarnings("unchecked")
public class WoPickSubstituteRollbackTest extends WoPickRollbackTest {
    public static void main(String[] args) {
        run(WoPickSubstituteRollbackTest::substitute);
    }

    static List<Map<String,Object>> list(Map<String,Object> data, String key) {
        return (List<Map<String,Object>>) data.get(key);
    }

    static Map<String,Object> line(Map<String,Object> data, String material) {
        return list(data,"领料明细").stream().filter(r -> material.equals(r.get("编码"))).findFirst().orElseThrow();
    }

    static Map<String,Object> part(Map<String,Object> wh, String lot, double qty) {
        var row = new LinkedHashMap<>(wh);
        row.put("批号",lot);
        row.put("数量",qty);
        return row;
    }

    static Map<String,Object> save(MobilePickController controller, long id, String from, String to,
                                    List<Map<String,Object>> batches) {
        double total = batches.stream().mapToDouble(row -> value(row,"数量")).sum();
        return controller.setQty(Map.of("id",id,"code",to,"原物料编号",from,"qty",total,"batches",batches,
                "revision",controller.doc(id).getData().get("revision"))).getData();
    }

    static Map<String,Object> request(MobilePickController controller, long id) {
        return Map.of("id",id,"roundToken",UUID.randomUUID().toString(),
                "revision",controller.doc(id).getData().get("revision"));
    }

    static void substitute(AnnotationConfigApplicationContext ctx, JdbcTemplate db) {
        var c = ctx.getBean(MobilePickController.class);
        var docs = ctx.getBean(WoPickDocService.class);
        var buttons = ctx.getBean(ButtonService.class);
        var wo = db.queryForMap("""
                SELECT TOP 1 pl_no wo,pl_xc line,dm product FROM dbo.plang p
                WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND (生产限制)=N''
                  AND p.pl_sl>0 AND ISNULL(p.dm,'')<>'' AND p.pl_xc>0
                  AND NOT EXISTS(SELECT 1 FROM dbo.wo_pick_doc d WHERE d.工单号=p.pl_no)
                  AND NOT EXISTS(SELECT 1 FROM dbo.bd_material_out h WHERE h.加工单号=p.pl_no)
                ORDER BY p.id DESC
                """.replace("生产限制",ProductionOrderGuard.restrictionSql()));
        var materials = db.queryForList("""
                SELECT TOP 4 存货编码 FROM dbo.bs_inv i
                WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(停用,0)=0 AND 状态=N'启用' AND 计量单位='kg'
                  AND LEN(存货编码) BETWEEN 3 AND 50 AND 存货编码 NOT LIKE '%**TB%' AND LEN(存货名称) BETWEEN 1 AND 60
                  AND NOT EXISTS(SELECT 1 FROM dbo.bs_mix_substitute s WHERE s.原物料编号=i.存货编码)
                  AND (SELECT COUNT(*) FROM dbo.bs_inv b WHERE b.存货编码=i.存货编码)=1
                ORDER BY i.id
                """,String.class);
        var wh = db.queryForMap("""
                SELECT TOP 1 仓库编码,仓库名称 AS 仓库 FROM dbo.bs_wh
                WHERE ISNULL(状态,N'启用')=N'启用' AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY 仓库编码
                """);
        String a = materials.get(0), b = materials.get(1), e = materials.get(2), f = materials.get(3);
        String no = wo.get("wo").toString(), product = wo.get("product").toString().trim();
        int xc = (int)value(wo,"line");
        for (var pair : List.of(List.of(a,e),List.of(a,f),List.of(b,f))) {
            db.update("""
                    INSERT INTO dbo.bs_mix_substitute(原物料编号,原物料名,替代物料编号,替代物料名,可替代产品,是否启用替代规则)
                    VALUES (?,N'回滚测试原料',?,N'回滚测试替代料',?,1)
                    """,pair.get(0),pair.get(1),product);
        }
        long id = 0;
        for (String kind : List.of("组装","混料")) {
            id = docs.insert(no, xc, product+"**TB", "替代测试", null, null, 2, "admin", kind, 1, null, null, null);
            int i=0;
            for (var code : List.of(a,b)) {
                db.update("""
                        INSERT INTO dbo.wo_pick_line(单头id,行号,物料编码,物料名称,计量单位,需求数量,实领数量,仓库,仓库编码,asp_cancel)
                        VALUES (?,?,?,N'配方原料',N'kg',4,0,?,?,'N')
                        """,id,++i,code,wh.get("仓库"),wh.get("仓库编码"));
            }
            if ("组装".equals(kind)) {
                final long assembly=id;
                check(!line(c.doc(id).getData(),a).containsKey("可替代料"),"组装串候选");
                reject(()->c.scanMaterial(Map.of("id",assembly,"code",f)),"不在本单");
                reject(()->save(c,assembly,a,e,List.of(part(wh,"P",1))),"原物料");
            }
        }
        final long mix = id;
        var start = c.doc(id).getData();
        check(list(line(start,a),"可替代料").size()==2,"未按工单产品放行两项候选");
        check(list(line(start,b),"可替代料").size()==1,"另一原料候选错误");
        reject(()->c.scanMaterial(Map.of("id",mix,"code",f)),"多项");
        reject(()->c.scanMaterial(Map.of("id",mix,"code",b,"原物料编号",a)),"原物料");
        var scanned=c.scanMaterial(Map.of("id",mix,"code","0@"+f+"@P","原物料编号",a)).getData();
        check(f.equals(scanned.get("编码")) && a.equals(scanned.get("原物料编号"))
                && "P".equals(scanned.get("扫到批次")) && value(scanned,"待领数量")==4,"扫码实物或需求错误");
        db.update("UPDATE dbo.bs_mix_substitute SET 不可替代产品=? WHERE 原物料编号=? AND 替代物料编号=?",product,a,e);
        check(list(line(c.doc(id).getData(),a),"可替代料").size()==1,"禁用产品候选仍显示");
        reject(()->c.scanMaterial(Map.of("id",mix,"code",e)),"不允许");
        reject(()->save(c,mix,a,e,List.of(part(wh,"P",1))),"不允许");
        db.update("UPDATE dbo.bs_mix_substitute SET 不可替代产品=NULL WHERE 原物料编号=? AND 替代物料编号=?",a,e);
        var draft=save(c,id,a,e,List.of(part(wh,"P",1)));
        check(e.equals(line(draft,a).get("实际物料编号")),"暂存未保留实际料");
        reject(()->save(c,mix,a,f,List.of(part(wh,"P",1))),"清零");
        reject(()->c.scanMaterial(Map.of("id",mix,"code",a)),"清零");
        var disabled=request(c,id);
        db.update("UPDATE dbo.bs_mix_substitute SET 是否启用替代规则=0 WHERE 原物料编号=? AND 替代物料编号=?",a,e);
        reject(()->c.submit(disabled),"不允许");
        var clear=save(c,id,a,a,List.of());
        check(value(line(clear,a),"数量")==0 && line(clear,a).get("实际物料编号")==null,"失效规则不能撤销");
        db.update("UPDATE dbo.bs_mix_substitute SET 是否启用替代规则=1 WHERE 原物料编号=? AND 替代物料编号=?",a,e);
        save(c,id,a,f,List.of(part(wh,"P",1.5),part(wh,"Q",.5)));
        save(c,id,b,f,List.of(part(wh,"P",1.5)));
        var submit=request(c,id);
        var first=c.submit(submit).getData();
        String out=first.get("领料单号").toString();
        check(Boolean.TRUE.equals(c.submit(submit).getData().get("幂等")),"重复提交");
        check(value(first,"已领合计")==3.5 && value(first,"出库行数")==3,"实发累计或拆批错误");
        check(db.queryForObject("""
                SELECT COUNT(*) FROM dbo.bl_material_out
                WHERE 单据编号=? AND 材料编码=? AND 原物料编号 IN (?,?) AND 替代规则ID>0 AND 批号 IN ('P','Q')
                """,Integer.class,out,f,a,b)==3,"实际出库来源或批号丢失");
        var actuals=list((Map<String,Object>)first.get("打印"),"明细");
        check(actuals.size()==3 && actuals.stream().allMatch(r -> f.equals(r.get("物料编码"))
                && r.get("备注").toString().contains("替代")),"打印缺少实际料和替代来源");
        var partial=c.doc(id).getData();
        verifyTrace(db,no,xc,"组装",a,4,0,0,0,0,4);
        verifyTrace(db,no,xc,"混料",a,4,2,2,0,0,2);
        verifyTrace(db,no,xc,"混料",b,4,1.5,1.5,0,0,2.5);
        check(value(line(partial,a),"已提交数量")==2 && value(line(partial,b),"已提交数量")==1.5,"同一实物串抵两项需求");
        check(list(line(partial,a),"替代领料记录").size()==2 && list(line(partial,b),"替代领料记录").size()==1,
                "轮次记录未正确匹配需求");
        var reprinted = (Map<String,Object>) c.reprint(Map.of("id",mix)).getData().get("打印");
        check(list(reprinted, "明细").stream().allMatch(r->r.get("备注").toString().contains(f)),"重打丢失替代料");
        check(value(line(partial,a),"数量")==0 && line(partial,a).get("实际物料编号")==null,"提交后未清理暂存");
        save(c,id,a,e,List.of(part(wh,"R",2)));
        save(c,id,b,b,List.of(part(wh,"S",2.5)));
        var second=c.submit(request(c,id)).getData();
        check(Boolean.TRUE.equals(second.get("完成")) && value(second,"已领合计")==8,"第二轮未按需求领满");
        buttons.callButton("MATERIAL_OUT","删除",new HashMap<>(Map.of("编号",second.get("领料单号"))),null);
        var reverted=c.doc(id).getData();
        check(value(reverted,"已领数量合计")==3.5 && list(line(reverted,a),"替代领料记录").size()==2,
                "作废未回退分轮替代记录");
        check(value(c.scanMaterial(Map.of("id",id,"code",e)).getData(),"待领数量")==2,"作废后待领错误");
        check(db.queryForObject("SELECT SUM(已提交数量) FROM dbo.wo_pick_line WHERE 单头id=?",Double.class,id)==3.5,
                "台账持久化累计未回退");
        buttons.callButton("MATERIAL_OUT","审核",new HashMap<>(Map.of("编号",out)),null);
        check(db.queryForObject("SELECT SUM(数量) FROM dbo.outh WHERE 单据编号=? AND 物料编码=? AND 批号='P'",
                Double.class,out,f)==3 && db.queryForObject("SELECT SUM(数量) FROM dbo.outh WHERE 单据编号=? AND 物料编码=? AND 批号='Q'",
                Double.class,out,f)==.5, "出库流水未按替代实物分批");
        reject(()->c.returnScan(Map.of("id",mix,"code",a)),"已审核领料");
        var approved=c.returnScan(Map.of("id",mix,"code",f)).getData();
        check(value(approved,"可退数量")==3.5,"未按实际出库物料计算可退数量");
        var source=list(approved,"批次明细").stream().filter(l->b.equals(l.get("原物料编号"))).findFirst().orElseThrow();
        check(list(c.returnDoc(id,null,null).getData(),"领料明细").stream().anyMatch(l->b.equals(l.get("原物料编号"))),
                "退料单缺少原物料信息");
        var back=c.submitReturn(Map.of("id",id,"items",List.of(Map.of("code",f,"qty",1,
                "来源领料单号",out,"来源行id",source.get("来源行id"))))).getData();
        var remaining=c.doc(id).getData();
        verifyTrace(db,no,xc,"混料",a,4,2,0,0,0,2);
        verifyTrace(db,no,xc,"混料",b,4,1.5,0,0,1,2.5);
        check(value(line(remaining,a),"已退数量")==0 && value(line(remaining,b),"已退数量")==1,"同批次退料冲错原需求");
        buttons.callButton("MATERIAL_RET","审核",new HashMap<>(Map.of("编号",back.get("退料单号"))),null);
        verifyTrace(db,no,xc,"混料",a,4,2,0,0,0,2);
        verifyTrace(db,no,xc,"混料",b,4,1.5,0,1,0,2.5);
        check(db.queryForObject("SELECT SUM(数量) FROM dbo.inh WHERE 单据编号=? AND 物料编码=? AND 批号='P'",
                Double.class,back.get("退料单号"),f)==1,"退料流水未使用实际批号和编码");
        System.out.println("SUBSTITUTE PICK OK. Transactional sample: " + out + ", "
                + second.get("领料单号") + ", " + back.get("退料单号"));
    }
}
