package com.yinjia.mes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.nio.file.*;
import java.util.*;
import static com.yinjia.mes.service.MoldInspectionRollbackTest.*;

/** 在临时工作目录执行。仅本机测试账套，模拟旧客户端保存，整笔回滚。 */
public class ProductRecoveryTest {
    public static void main(String[] args) throws Exception {
        System.setProperty("kingdee.push.warmup","false");
        DataSourceRouter.use("YJ_TEST");
        actor("admin");
        String panel="RD_PROD_INFO", src="SIM-"+UUID.randomUUID().toString().substring(0,10);
        String product="P-"+src;
        Path permit=Path.of("backup","product-draft-recovery.json");
        Files.createDirectories(permit.getParent());
        Files.createFile(permit);
        try (var ctx = new AnnotationConfigApplicationContext(MoldInspectionRollbackTest.class)) {
            var db=ctx.getBean(JdbcTemplate.class);
            var files=ctx.getBean(AttachmentService.class);
            var buttons=ctx.getBean(ButtonService.class);
            check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()",String.class)), "测试库");
            Path attachment=files.resolveStored(src+".txt");
            Files.createDirectories(attachment.getParent());
            Files.writeString(attachment,"abc",StandardOpenOption.CREATE_NEW);
            try {
                new TransactionTemplate(ctx.getBean(DataSourceTransactionManager.class)).executeWithoutResult(tx -> {
                    tx.setRollbackOnly();
                    db.update("INSERT rd_prod_info_head(单据编号,产品编号,asp_user1) VALUES (?,?,'admin')",src,src);
                    db.update("INSERT yj_doc_status(panel_code,doc_no,pending,pending_by) VALUES (?,?,'Y','other')",panel,src);
                    db.update("INSERT yj_form_approval(panel_code,form_no,action,result,operator,node_no,create_time)"
                            + " VALUES (?,?,'SUBMIT','PENDING','other',1,GETDATE())",panel,src);
                    if (List.of(args).contains("--withdrawn")) {
                        db.update("UPDATE yj_doc_status SET pending='N',pending_by=NULL,canceled='Y' WHERE panel_code=? AND doc_no=?",panel,src);
                        db.update("INSERT yj_form_approval(panel_code,form_no,action,result,operator,node_no,create_time)"
                                + " VALUES (?,?,'WITHDRAW','WITHDRAWN','other',1,GETDATE())",panel,src);
                    }
                    long id=files.register(panel,src,"客户图纸或规格书",new AttachmentService.StoredFile(product+".txt",
                            src+".txt",3,"text/plain"),"admin");
                    var config=new ProductDraftRecovery.Permit("YJ_TEST","admin",src,src,product,id,
                            java.time.Instant.now().getEpochSecond()+300);
                    try { new ObjectMapper().writeValue(permit.toFile(),config); }
                    catch (Exception ex) { throw new RuntimeException(ex); }
                    Map<String,Object> form=Map.of("编号",src,"单据编号",src,"产品编号",product,"产品名称","测试",
                        "detail",Map.of("items",List.of(Map.of("单据编号",src,"id",123,"物料编号","TEST-MAT","数量",3))));
                    check(!config.matches("other",form) && !config.matches("admin",Map.of("编号",src,"产品编号","other")), "授权范围");
                    var saved=buttons.callButton(panel,"保存为草稿",form,Map.of());
                    String no=saved.get("编号").toString();
                    check(!src.equals(no) && "草稿".equals(saved.get("单据状态")), "返回新草稿号");
                    check(db.queryForObject("select count(*) from rd_prod_info_detail where 单据编号=? and 物料编号='TEST-MAT' and 数量=3",
                            Integer.class,no)==1,"BOM数量和归属");
                    check(db.queryForObject("select count(*) from rd_prod_info_head where 单据编号=? and 产品编号=?",
                            Integer.class,src,src)==1,"原单未改");
                    if (List.of(args).contains("--withdrawn"))
                        check(db.queryForObject("select count(*) from yj_doc_status where panel_code=? and doc_no=? and canceled='Y' and pending='N'",
                            Integer.class,panel,src)==1,"原单仍然作废");
                    check(db.queryForObject("select count(distinct stored_name) from yj_attachment where panel_code=? and doc_no in (?,?)",
                            Integer.class,panel,src,no)==2,"附件独立");
                    blocked(IllegalStateException.class,()->buttons.callButton(panel,"保存为草稿",form,Map.of()),"重复请求拒绝");
                });
            } finally { Files.deleteIfExists(attachment); }
            check(db.queryForObject("select count(*) from rd_prod_info_head where 产品编号 in (?,?)",Integer.class,src,product)==0,
                "回滚无残留");
        } finally { Files.deleteIfExists(permit); DataSourceRouter.clear(); }
    }
}
