import java.sql.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/**
 * 复现:把 2026-12-09 13:32 被重放的 16 条脚本按原顺序跑在 12-08 快照副本上,
 * 前后各导一份快照,用来精确列清"这一轮到底改了什么"。
 * 用法: java Repro.java before | java Repro.java after
 */
public class Repro {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";
    static final String DIR = "D:\\workspace\\yinjia\\_scratch\\repro\\";

    public static void main(String[] a) throws Exception {
        String tag = a.length > 0 ? a[0] : "before";
        new File(DIR).mkdirs();
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026")) {
            dump(c, DIR + tag + "-panel.tsv",
                "SELECT panel_code, panel_name, category, mode, detail_key, ISNULL(module_group,'') AS module_group FROM dbo.yj_panel ORDER BY panel_code");
            dump(c, DIR + tag + "-field.tsv",
                "SELECT panel_code, col_name, label, place, CAST(seq AS varchar(10)) AS seq, CAST(editable AS varchar(2)) AS editable, " +
                "CAST(hidden AS varchar(2)) AS hidden, ISNULL(CAST(visible AS varchar(2)),'NULL') AS visible FROM dbo.yj_field ORDER BY panel_code, col_name");
            dump(c, DIR + tag + "-translation.tsv",
                "SELECT scope, ref_key, locale, text, ISNULL(source,'') AS source FROM dbo.yj_translation ORDER BY scope, ref_key, locale");
            dump(c, DIR + tag + "-rolepanel.tsv",
                "SELECT CAST(role_id AS varchar(10)) AS role_id, panel_code, can_approve, ISNULL(perms,'') AS perms FROM dbo.yj_role_panel ORDER BY role_id, panel_code");
            dump(c, DIR + tag + "-user.tsv",
                "SELECT username, ISNULL(real_name,'') AS real_name, is_admin, ISNULL(CAST(role_id AS varchar(10)),'') AS role_id, " +
                "ISNULL(CAST(dept_id AS varchar(10)),'') AS dept_id, enabled FROM dbo.yj_user ORDER BY username");
            dump(c, DIR + tag + "-docstatus.tsv",
                "SELECT ISNULL(pending,'NULL') AS pending, CAST(COUNT(*) AS varchar(12)) AS n FROM dbo.yj_doc_status GROUP BY pending ORDER BY 1");
            System.out.println("导出完成: " + tag);
        }
    }

    static void dump(Connection c, String path, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql);
             BufferedWriter w = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(path), StandardCharsets.UTF_8))) {
            ResultSetMetaData m = rs.getMetaData();
            int n = 0;
            while (rs.next()) {
                StringBuilder sb = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) {
                    Object v = rs.getObject(i);
                    sb.append(v == null ? "" : String.valueOf(v).replace("\t", " ").replace("\r", " ").replace("\n", " "));
                    if (i < m.getColumnCount()) sb.append('\t');
                }
                w.write(sb.append('\n').toString());
                n++;
            }
            w.flush();
            System.out.println("  " + path.substring(path.lastIndexOf('\\') + 1) + " : " + n);
        }
    }
}
