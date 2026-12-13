import java.sql.*;
import java.util.*;

/**
 * 把本机临时库 HSDZ_MES_APPROVAL_RECOVER(服务器 2026-12-08 13:17 全备)里的审批留痕
 * 回灌进生产库 yj_form_approval —— 只补缺、不改不删,按「面板+单号+动作+结果+操作人+到秒的时间」防重。
 */
public class ImportApproval {
    static final String LOCAL = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_APPROVAL_RECOVER;encrypt=false;trustServerCertificate=true";
    static final String PROD = "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true";

    static String key(ResultSet rs) throws SQLException {
        Timestamp t = rs.getTimestamp("create_time");
        String sec = t == null ? "" : new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss").format(t);
        return rs.getString("panel_code") + "|" + rs.getString("form_no") + "|" + rs.getString("action") + "|"
             + nz(rs.getString("result")) + "|" + nz(rs.getString("operator")) + "|" + sec;
    }
    static String nz(String s) { return s == null ? "" : s; }

    public static void main(String[] a) throws Exception {
        List<Object[]> rows = new ArrayList<>();
        HashMap<String, Integer> distinct = new HashMap<>();
        int maxPanel = 0, maxForm = 0;
        try (Connection c = DriverManager.getConnection(LOCAL, "sa", "Yinjia@2026");
             Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT panel_code, form_no, action, result, node_no, operator, opinion, create_time, self_audit " +
                                            "FROM dbo.yj_form_approval ORDER BY id")) {
            while (rs.next()) {
                rows.add(new Object[] { rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5),
                                        rs.getString(6), rs.getString(7), rs.getTimestamp(8), rs.getString(9) });
                maxPanel = Math.max(maxPanel, nz(rs.getString(1)).length());
                maxForm = Math.max(maxForm, nz(rs.getString(2)).length());
            }
        }
        System.out.println("备份留痕行数 = " + rows.size() + "（最长 panel_code " + maxPanel + " / form_no " + maxForm + " 字符）");

        try (Connection p = DriverManager.getConnection(PROD, "yinjia", "Yinjia@2026")) {
            int before;
            try (Statement s = p.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo.yj_form_approval")) {
                rs.next(); before = rs.getInt(1);
            }
            HashSet<String> have = new HashSet<>();
            try (Statement s = p.createStatement();
                 ResultSet rs = s.executeQuery("SELECT panel_code, form_no, action, result, operator, create_time FROM dbo.yj_form_approval")) {
                while (rs.next()) have.add(key(rs));
            }
            System.out.println("生产库现有行数 = " + before + "；待插入 = " + (rows.size() - have.size()) + " 左右（会按防重键过滤）");

            p.setAutoCommit(false);
            int inserted = 0, skipped = 0;
            try (PreparedStatement ins = p.prepareStatement(
                    "INSERT INTO dbo.yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time, self_audit) " +
                    "VALUES (?,?,?,?,?,?,?,?,?)")) {
                for (Object[] r : rows) {
                    String k = r[0] + "|" + r[1] + "|" + r[2] + "|" + nz((String) r[3]) + "|" + nz((String) r[5]) + "|"
                             + new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss").format((Timestamp) r[7]);
                    if (have.contains(k)) { skipped++; continue; }
                    ins.setString(1, (String) r[0]);
                    ins.setString(2, (String) r[1]);
                    ins.setString(3, (String) r[2]);
                    ins.setString(4, (String) r[3]);
                    ins.setInt(5, (Integer) r[4]);
                    ins.setString(6, (String) r[5]);
                    ins.setString(7, (String) r[6]);
                    ins.setTimestamp(8, (Timestamp) r[7]);
                    ins.setString(9, (String) r[8]);
                    ins.addBatch();
                    inserted++;
                    if (inserted % 500 == 0) { ins.executeBatch(); System.out.println("  ... 已插入 " + inserted); }
                }
                ins.executeBatch();
            }
            p.commit();
            int after;
            try (Statement s = p.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo.yj_form_approval")) {
                rs.next(); after = rs.getInt(1);
            }
            System.out.println("[OK] 插入 " + inserted + " 行, 跳过(已存在) " + skipped + " 行；生产库 " + before + " -> " + after);
        }
    }
}
