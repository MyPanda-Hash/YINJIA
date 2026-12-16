import java.sql.*;
import java.util.*;
import java.nio.file.*;
import java.security.MessageDigest;

/** 用 FourDocAudit 的本机连接做前后比对。基线仅保存单号和摘要，绝不覆盖现有基线。 */
class ApprovalBaseline {
    static final String DB = "HSDZ_MES_TEST";
    static final String[] FROM = {
        "rd_approval", "rd_approval_detail",
        "yj_doc_status WHERE panel_code='RD_APPROVAL'",
        "yj_form_approval WHERE panel_code='RD_APPROVAL'"
    };
    static List<String> snapshot(Connection c) throws Exception {
        List<String> result = new ArrayList<>();
        try (Statement s = c.createStatement()) {
            for (String tab: FROM) {
                int count = 0;
                try (var rs = s.executeQuery("SELECT * FROM dbo." + tab)) {
                    int n = rs.getMetaData().getColumnCount();
                    while (rs.next()) {
                        var digest = MessageDigest.getInstance("SHA-256");
                        String key = rs.getString(tab.startsWith("yj_doc") ? "doc_no" :
                            tab.startsWith("yj_form") ? "form_no" : "单据编号");
                        for (int i=1; i<=n; i++) {
                            String val = rs.getString(i);
                            if (val != null) digest.update((val.length()+":"+val).getBytes(java.nio.charset.StandardCharsets.UTF_8));
                            digest.update((byte)0);
                        }
                        result.add(tab.split(" ")[0]+" "+key+" "+HexFormat.of().formatHex(digest.digest()));
                        count++;
                    }
                }
                System.out.println(tab.split(" ")[0]+"="+count);
            }
        }
        Collections.sort(result);
        return result;
    }
    static Connection connect() throws Exception {
        Connection c = FourDocAudit.conn(DB);
        try (var s=c.createStatement(); var r=s.executeQuery("SELECT DB_NAME(), compatibility_level FROM sys.databases WHERE name=DB_NAME()")) {
            if (!r.next() || !DB.equals(r.getString(1))) throw new SQLException("非本机测试账套");
            System.out.println(DB+" compatibility="+r.getInt(2));
        }
        return c;
    }
    public static void main(String[] args) throws Exception {
        try(var c=connect(); var s=c.createStatement()) {
            var rows = snapshot(c);
            var file = Path.of(args[1]);
            if ("before".equals(args[0])) Files.write(file, rows, StandardOpenOption.CREATE_NEW);
            else {
                List<String> base = Files.readAllLines(file);
                if (!rows.containsAll(base)) throw new AssertionError("既有单据发生变化");
                rows.removeAll(base);
                for(String row:rows) System.out.println("new "+row.split(" ")[0]+" "+row.split(" ")[1]);
                if ("after".equals(args[0]) && !rows.isEmpty()) throw new AssertionError("仍有新增数据");
                System.out.println("PASS existing rows unchanged, extra="+rows.size());
            }
            try(var r=s.executeQuery("SELECT label,col_name FROM yj_field WHERE panel_code='RD_APPROVAL' AND label IN(N'客户名',N'客户编号',N'文档编号',N'立项背景',N'项目名称',N'备注',N'申请立项人')")) {
                while(r.next()) System.out.println(r.getString(1)+" -> "+r.getString(2));
            }
            for (String db:List.of("HSDZ_MES",DB)) {
                try(var r=s.executeQuery("SELECT TOP 5 script_name,applied_at FROM ["+db+"].dbo.yj_schema_log ORDER BY applied_at DESC")) {
                    while(r.next()) System.out.println(db+" "+r.getString(1)+" "+r.getString(2));
                }
            }
        }
    }
}
