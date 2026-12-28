package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionRollbackTest.blocked;
import static com.yinjia.mes.service.MoldInspectionRollbackTest.check;

/** 与 MoldInspectionRollbackTest 一起编译。只连本机测试账套，所有用例共用一个回滚事务。 */
public class QcReportQuantityRollbackTest {
    public static void main(String[] args) {
        if (args.length != 1 || !"--rollback-test-db".equals(args[0]))
            throw new IllegalArgumentException("--rollback-test-db");
        var source = new MoldInspectionRollbackTest().dataSource();
        var db = new JdbcTemplate(source);
        check("HSDZ_MES_TEST".equals(db.queryForObject("SELECT DB_NAME()", String.class)), "本机测试账套");
        String key = UUID.randomUUID().toString().substring(0, 8);
        String no = "IJ-" + key;
        var service = new QcCatalogService(db, new FormNoService(db, null) {
            private int serial;
            @Override public String next(String prefix, String user) { return prefix + "-" + key + ++serial; }
        });
        new TransactionTemplate(new DataSourceTransactionManager(source)).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            db.update("INSERT INTO qc_insp (单据编号,供应商代码) VALUES (?,?),(?,?)", no, SelfPurchase.CODE, no+"E", "EXT");
            db.update("""
                    INSERT INTO qc_insp_detail (单据编号,物料编码,批次号,送检数量,计量单位)
                    VALUES (?,N'A','01',135,'kg'),(?,N'B','02',48,'kg'),(?,N'A','01',9,'kg')
                    """, no, no, no+"E");
            check(service.syncFromInspection(no,"test")==2, "自制两行建报告");
            db.update("UPDATE qc_self_insp_rec SET 检验结论=N'不合格',不合格品处理单号=? WHERE 来源单号=?", "BHZ-"+key,no);
            db.update("""
                    UPDATE s SET shr='signed' FROM yj_doc_status s JOIN qc_self_insp_rec r ON s.doc_no=r.单据编号
                    WHERE r.来源单号=? AND s.panel_code='QC_SELF_INSP_REC'
                    """, no);
            var snapshot = """
                    SELECT 单据编号,送检数量,合格数量,不合格数量,检验结论,不合格品处理单号
                    FROM qc_self_insp_rec WHERE 来源单号=? ORDER BY id
                    """;
            var signed = db.queryForList(snapshot, no);
            check(signed.size()==2, "两份报告均存在");
            db.update("UPDATE qc_insp_detail SET 合格数量=送检数量 WHERE 单据编号=?",no);
            check(service.syncFromInspection(no,"test")==2 && signed.equals(db.queryForList(snapshot,no)),
                    "报告先审核，检验单后填135和48，保存保留报告和处理单号");
            String pi = "PI-"+key;
            // 部分本机测试账套没有采购入库表头的默认值。
            db.update("""
                    INSERT INTO bd_purchase_in (单据编号,单据日期,业务类型,币种,汇率,供应商)
                    VALUES (?,CONVERT(date,GETDATE()),N'采购入库',N'人民币',1,?)
                    """, pi, SelfPurchase.CODE);
            db.update("UPDATE qc_insp_detail SET 入库单号=? WHERE 单据编号=?",pi,no);
            service.syncPurchaseIn(no,"test");
            check(signed.equals(db.queryForList(snapshot,no)) && db.queryForObject(
                    "SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号=? AND 入库单号=?",Integer.class,no,pi)==2,
                    "审核同步只关联入库单号");
            db.update("UPDATE qc_insp_detail SET 入库单号=NULL WHERE 单据编号=?",no);
            service.syncPurchaseIn(no,"test");
            check(signed.equals(db.queryForList(snapshot,no)) && db.queryForObject(
                    "SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号=? AND 入库单号 IS NULL",Integer.class,no)==2,
                    "弃审同步解除入库关联，报告数量和结论不变");
            String second = signed.get(1).get("单据编号").toString();
            db.update("UPDATE yj_doc_status SET shr=NULL,pending='Y' WHERE doc_no=?",second);
            service.syncFromInspection(no,"test");
            check(signed.equals(db.queryForList(snapshot,no)), "审批中也不回写数量");
            db.update("UPDATE yj_doc_status SET pending='N' WHERE doc_no=?",second);
            db.update("UPDATE qc_insp_detail SET 合格数量=46,不合格数量=2 WHERE 单据编号=? AND 物料编码='B'",no);
            db.update("""
                    INSERT INTO qc_insp_detail (单据编号,物料编码,批次号,送检数量,计量单位,合格数量,不合格数量)
                    VALUES (?,'B','02',3,'kg',2,1)
                    """,no);
            service.syncFromInspection(no,"test");
            check(signed.getFirst().equals(db.queryForList(snapshot,no).getFirst()) && db.queryForObject(
                    "SELECT COUNT(*) FROM qc_self_insp_rec WHERE 单据编号=? AND 送检数量=51 AND 合格数量=48 AND 不合格数量=3",
                    Integer.class,second)==1, "同单已审核报告不变，草稿按同料同批汇总");
            db.update("UPDATE qc_insp_detail SET 批次号='03' WHERE 单据编号=? AND 物料编码='A'",no);
            blocked(IllegalStateException.class, () -> service.syncFromInspection(no,"test"), "仍禁止换批遗留孤立报告");
            service.syncFromInspection(no+"E","test");
            db.update("UPDATE yj_doc_status SET shr='signed' WHERE doc_no IN (SELECT 单据编号 FROM qc_insp_rec WHERE 来料检验单号=?)",no+"E");
            db.update("UPDATE qc_insp_detail SET 送检数量=10,合格数量=10 WHERE 单据编号=?",no+"E");
            service.syncFromInspection(no+"E","test");
            check("9kg".equals(db.queryForObject("SELECT 来料数量 FROM qc_insp_rec WHERE 来料检验单号=?",String.class,no+"E")),
                    "外购已审核报告仍保留原值");
        });
        check(db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM qc_insp WHERE 单据编号 LIKE ?)
                     + (SELECT COUNT(*) FROM qc_insp_detail WHERE 单据编号 LIKE ?)
                     + (SELECT COUNT(*) FROM qc_self_insp_rec WHERE 来源单号=?)
                     + (SELECT COUNT(*) FROM qc_insp_rec WHERE 来料检验单号=?)
                     + (SELECT COUNT(*) FROM qc_catalog_detail WHERE 检验单号 LIKE ?)
                     + (SELECT COUNT(*) FROM bd_purchase_in WHERE 单据编号=?)
                     + (SELECT COUNT(*) FROM yj_doc_status WHERE doc_no LIKE ?)
                """, Integer.class,no+"%",no+"%",no,no+"E",no+"%","PI-"+key,"%"+key+"%")==0, "回滚后零残留");
    }
}
