import java.sql.*;

public class Q2 {
    static final String URL = "jdbc:sqlserver://127.0.0.1:1433;databaseName="
            + System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES") + ";encrypt=false;loginTimeout=8";
    public static void main(String[] args) throws Exception {
        try (Connection c = DriverManager.getConnection(URL, "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            System.out.println("== DB " + c.getCatalog() + " ==");
            System.out.println("-- translations for dept sign/date labels --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT ref_key, locale, text FROM yj_translation WHERE scope='field' AND ref_key IN ("
                    + "N'品质部签名',N'品质部日期',N'研发签名',N'研发日期',N'研发部签名',N'研发部日期',"
                    + "N'产品开发部签名',N'产品开发部日期',N'销售部签名',N'销售部日期',"
                    + "N'产品开发部性能签名',N'产品开发部性能日期',N'产品开发部工艺签名',N'产品开发部工艺日期') "
                    + "ORDER BY ref_key, locale")) {
                while (rs.next()) System.out.println(n(rs.getString(1)) + " | " + n(rs.getString(2)) + " | " + n(rs.getString(3)));
            }
            System.out.println("-- physical cols containing 签名/日期 on all quality heads --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT t.name, c.name, ty.name, c.max_length, c.is_nullable FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id"
                    + " JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name IN"
                    + " ('qc_bhg','qc_bhc','qc_bhc_cp','qc_bhz','qc_jjf','qc_scp','qc_lyb','qc_scy','qc_tc_in')"
                    + " AND (c.name LIKE N'%签名%' OR c.name LIKE N'%日期%') ORDER BY t.name, c.column_id")) {
                while (rs.next()) System.out.println(String.join(" | ", n(rs.getString(1)), n(rs.getString(2)), n(rs.getString(3)), String.valueOf(rs.getInt(4)), String.valueOf(rs.getBoolean(5))));
            }
            System.out.println("-- yj_field editable/hidden for all QC panels dept opinion/sign/date --");
            try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(
                    "SELECT panel_code, col_name, label, editable, hidden, place, seq FROM yj_field WHERE panel_code IN"
                    + " ('QC_BHC','QC_BHCP','QC_BHZ','QC_JJF','QC_SCP','QC_TC_IN','QC_SCY','QC_LYB','QC_BHG')"
                    + " AND (label LIKE N'%意见%' OR label LIKE N'%签名%' OR label LIKE N'%日期%' OR label LIKE N'%结论%' OR label LIKE N'%责任人%')"
                    + " ORDER BY panel_code, seq, id")) {
                while (rs.next()) System.out.println(String.join(" | ", n(rs.getString(1)), n(rs.getString(2)), n(rs.getString(3)),
                        n(rs.getString(4)), n(rs.getString(5)), n(rs.getString(6)), n(rs.getString(7))));
            }
        }
    }
    static String n(String s) { return s == null ? "" : s; }
}
