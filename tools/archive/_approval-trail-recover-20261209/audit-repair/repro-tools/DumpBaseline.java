import java.sql.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** 从 12-08 快照导出元数据基线(面板/字段/角色面板/翻译计数/全库行数)到 _scratch。 */
public class DumpBaseline {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";
    static final String DIR = "D:\\workspace\\yinjia\\_scratch\\";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "sa", "Yinjia@2026")) {
            dump(c, DIR + "snap-panel.tsv",
                "SELECT panel_code, panel_name, category, mode, line_table, head_table, group_col, pk_col, code_col, prefix, date_col, " +
                "page_size, detail_key, module_group, " +
                "CONVERT(varchar(19), config_at, 120) FROM dbo.yj_panel ORDER BY panel_code");
            dump(c, DIR + "snap-field.tsv",
                "SELECT CONVERT(varchar(10), id) + '\t' + panel_code + '\t' + col_name + '\t' + label + '\t' + data_type + '\t' + " +
                "ISNULL(dict_sql,'') + '\t' + ISNULL(ref_panel,'') + '\t' + ISNULL(ref_field,'') + '\t' + ISNULL(display_field,'') + '\t' + " +
                "place + '\t' + CAST(seq AS varchar(10)) + '\t' + ISNULL(CAST(width AS varchar(10)),'') + '\t' + " +
                "CAST(editable AS varchar(2)) + '\t' + CAST(required AS varchar(2)) + '\t' + CAST(hidden AS varchar(2)) + '\t' + " +
                "ISNULL(CAST(visible AS varchar(2)),'NULL') + '\t' + ISNULL(alias,'') " +
                "FROM dbo.yj_field ORDER BY panel_code, seq, id");
            dump(c, DIR + "snap-translation.tsv",
                "SELECT scope + '\t' + ref_key + '\t' + locale + '\t' + text + '\t' + ISNULL(source,'') FROM dbo.yj_translation ORDER BY scope, ref_key, locale");
            dump(c, DIR + "snap-rolepanel.tsv",
                "SELECT CAST(role_id AS varchar(10)) + '\t' + panel_code + '\t' + can_approve + '\t' + ISNULL(perms,'') FROM dbo.yj_role_panel ORDER BY role_id, panel_code");
            // 全库行数
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT t.name FROM sys.tables t ORDER BY t.name");
                 BufferedWriter w = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(DIR + "snap-rowcount.tsv"), StandardCharsets.UTF_8))) {
                java.util.List<String> names = new java.util.ArrayList<>();
                while (rs.next()) names.add(rs.getString(1));
                for (String n : names) {
                    try (Statement s2 = c.createStatement(); ResultSet r2 = s2.executeQuery("SELECT COUNT_BIG(*) FROM dbo.[" + n + "]")) {
                        r2.next();
                        w.write(n + "\t" + r2.getLong(1) + "\n");
                    } catch (Exception e) { w.write(n + "\tERR\n"); }
                }
                w.flush();
                System.out.println("行数表 " + names.size() + " 张");
            }
            System.out.println("基线导出完成(面板/字段/翻译/角色面板/行数)");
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
                    sb.append(v == null ? "" : String.valueOf(v));
                    if (i < m.getColumnCount()) sb.append('\t');
                }
                w.write(sb.append('\n').toString());
                n++;
            }
            w.flush();
            System.out.println("  " + path.substring(path.lastIndexOf('\\') + 1) + " : " + n + " 行");
        }
    }
}
