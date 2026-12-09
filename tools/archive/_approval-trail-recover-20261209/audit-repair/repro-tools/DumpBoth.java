import java.sql.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** 从指定库导出 面板/字段 全列快照(源库 vs 目标库多集比较用)。用法: java DumpBoth.java <db> <tag> */
public class DumpBoth {
    static final String BASE = "jdbc:sqlserver://127.0.0.1:1433;databaseName=";
    static final String DIR = "D:\\workspace\\yinjia\\_scratch\\both\\";

    public static void main(String[] a) throws Exception {
        String db = a[0], tag = a[1];
        new File(DIR).mkdirs();
        try (Connection c = DriverManager.getConnection(BASE + db + ";encrypt=false;trustServerCertificate=true", "sa", "Yinjia@2026")) {
            dump(c, DIR + tag + "-panel.tsv",
                "SELECT panel_code, panel_name, ISNULL(panel_name_en,''), category, mode, detail_key, ISNULL(module_group,'') FROM dbo.yj_panel ORDER BY panel_code");
            dump(c, DIR + tag + "-field.tsv",
                "SELECT panel_code, col_name, label, place, CAST(seq AS varchar(10)), CAST(editable AS varchar(2)), CAST(hidden AS varchar(2)), " +
                "ISNULL(CAST(visible AS varchar(2)),'NULL'), ISNULL(alias,''), data_type, ISNULL(ref_panel,''), ISNULL(ref_field,''), ISNULL(dict_sql,'') " +
                "FROM dbo.yj_field ORDER BY panel_code, col_name, label, place, seq");
            System.out.println("导出 " + db + " -> " + tag);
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
