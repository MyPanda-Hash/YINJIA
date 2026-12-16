import java.sql.*;
import java.nio.file.*;
import java.util.*;

/** 只对本机测试账套本次新增的一张单取证。清理必须显式指定编号、立项编号和 before 文件。 */
class ApprovalCheck {
    static void check(boolean ok, String why) {
        if (!ok) throw new IllegalStateException(why);
    }
    static int count(Connection c, String query, String... keys) throws SQLException {
        try(var s=c.prepareStatement(query)){
            for (int i=0;i<keys.length;i++) s.setString(i+1,keys[i]);
            try(var r=s.executeQuery()){r.next();return r.getInt(1);}
        }
    }
    public static void main(String[] args) throws Exception {
        String mode=args[0], no=args[1];
        boolean draft="draft".equals(mode);
        boolean clean="clean".equals(mode);
        check(no.matches("LXA-\\d{4}-\\d{2}-\\d{4}") && (draft || clean || mode.equals("verify")), "参数错误");
        var before=Files.readAllLines(Path.of(args[2]));
        check(!before.isEmpty() && before.stream().noneMatch(l->l.contains(" "+no+" ")), "基线中已有此单");
        try (Connection c=ApprovalBaseline.connect()) {
            c.setAutoCommit(false);
            try {
                String key="panel_code='RD_APPROVAL' AND doc_no=?";
                String trail="panel_code='RD_APPROVAL' AND form_no=?";
                String head="单据编号=?";
                String number="";
                try(var s=c.prepareStatement("""
                     SELECT a.单据编号,a.文档编号,a.客户编号,a.客户名,a.项目名称,a.立项背景,a.asp_user1,
                            a.asp_time1,b.saved,b.pending,b.pending_by
                     FROM dbo.rd_approval a WITH (UPDLOCK,HOLDLOCK)
                     JOIN dbo.yj_doc_status b WITH (UPDLOCK,HOLDLOCK)
                       ON b.panel_code='RD_APPROVAL' AND b.doc_no=a.单据编号
                     WHERE a.单据编号=?
                     """)) {
                    s.setString(1,no);
                    try (var r=s.executeQuery()) {
                        check(r.next(),"未找到测试单");
                        for(int i=1;i<=11;i++)System.out.println(r.getMetaData().getColumnLabel(i)+"="+r.getString(i));
                        number=Objects.toString(r.getString(2),"").trim();
                        check("admin".equals(r.getString(7)), "创建账号不符");
                        if(draft) check(number.isEmpty() && "N".equals(r.getString(9)) && !"Y".equals(r.getString(10)), "占位草稿状态错误");
                        else {
                            check("KH00019".equals(r.getString(3)) && "自由度".equals(r.getString(4)), "客户不符");
                            check("取号验证-本机-20261216-2135".equals(r.getString(5))
                                && "本机测试账套验证，选客户后保存并重新打开。".equals(r.getString(6)), "测试标记不符");
                            check(number.matches("KH00019[0-9]{10}") && number.equals(args[3]), "立项编号不符");
                            check("Y".equals(r.getString(9)) && "Y".equals(r.getString(10)) && "admin".equals(r.getString(11)), "保存状态不符");
                        }
                        check(!r.next(),"主表或状态重复");
                    }
                }
                check(count(c,"SELECT COUNT(*) FROM dbo.rd_approval_detail WHERE "+head,no)==0,"不应有明细");
                check(count(c,"SELECT COUNT(*) FROM dbo.yj_form_approval WITH (UPDLOCK,HOLDLOCK) WHERE "+trail,no)==(draft?0:1),"留痕数不符");
                if (!draft) {
                    check(count(c,"SELECT COUNT(*) FROM dbo.yj_form_approval WHERE "+trail+" AND action='SUBMIT' AND result='PENDING' AND operator='admin'",no)==1,"审批动作不符");
                    check(count(c,"SELECT COUNT(*) FROM dbo.rd_approval WHERE 文档编号=?",number)==1, "编号不唯一");
                    for (String table:List.of("yj_attachment","yj_doc_annotation","yj_doc_modify_log"))
                        check(count(c,"SELECT COUNT(*) FROM dbo."+table+" WHERE "+key,no)==0,table+" 发现关联");
                    check(count(c,"SELECT COUNT(*) FROM dbo.yj_message WHERE 面板编码='RD_APPROVAL' AND 单据编号=?",no)==0,"发现消息");
                    check(count(c,"SELECT COUNT(*) FROM dbo.rd_plan WHERE 文档编号 IN (?,?)",no,number)==0,"发现实施计划");
                    check(count(c,"SELECT COUNT(*) FROM dbo.form_flow_link WHERE (source_panel_code='RD_APPROVAL' AND source_form_no=?) OR (target_panel_code='RD_APPROVAL' AND target_form_no=?)",no,no)==0,"发现单据关联");
                    System.out.println("PASS attachments, annotations, modifications, messages, plans, links all zero");
                }
                var now=ApprovalBaseline.snapshot(c);
                check(now.containsAll(before),"既有记录变化");
                now.removeAll(before);
                check(now.size()==(draft?2:3) && now.stream().allMatch(l->l.contains(" "+no+" ")), "超出测试范围");
                System.out.println("PASS "+mode+" "+no);
                if (clean) {
                    check(ApprovalBaseline.DB.equals(c.getCatalog()),"禁止清理其他账套");
                    for(String table:List.of("yj_form_approval","yj_doc_status","rd_approval_detail","rd_approval")) {
                        String where=table.equals("yj_form_approval")?trail:table.equals("yj_doc_status")?key:head;
                        try(var s=c.prepareStatement("DELETE FROM dbo."+table+" WHERE DB_NAME()='HSDZ_MES_TEST' AND "+where)){
                            s.setString(1,no);
                            int n=s.executeUpdate();
                            check(n==(table.equals("rd_approval_detail")?0:1),table+" 行数错误");
                            System.out.println(table+" deleted="+n);
                        }
                    }
                    check(before.equals(ApprovalBaseline.snapshot(c)), "与新增前不一致");
                    c.commit();
                    System.out.println("COMMIT clean, original rows exact match");
                } else c.rollback();
            } catch(Exception ex) {c.rollback();throw ex;}
        }
    }
}
