import java.sql.*;
class MobileAudit {
    public static void main(String[] args) throws SQLException {
        try (var db = DriverManager.getConnection(DbSync.URL, DbSync.USER, DbSync.PASS);
             var stmt = db.createStatement();
             var rs = stmt.executeQuery("""
                 SELECT panel_code, perms, COUNT(*) roles FROM yj_role_panel
                 WHERE panel_code LIKE 'MOBILE[_]%' OR panel_code IN
                  ('QC_FIRST_INSP','QC_LINE_PATROL','OTHER_OUT','MATERIAL_RET','RD_SPIKE_WATER','RD_EQUIP_USE','RD_INSTR_USE',
                   'MIX_SCAN','SEMI_PRINT','WO_BOM_SHEET','RD_SELFMADE')
                 GROUP BY panel_code, perms ORDER BY panel_code, perms
                 """)) {
            System.out.println(DbSync.DB);
            while (rs.next()) System.out.printf("%s %s %d%n",rs.getString(1),rs.getString(2),rs.getInt(3));
            // 迁移交付时比对，后续手动修改角色后不再要求一致。
            try (var diff = stmt.executeQuery("""
                WITH mapping(src,dest) AS (SELECT * FROM (VALUES
                    ('OTHER_OUT','MOBILE_OTHER_PICK'),
                    ('MATERIAL_RET','MOBILE_OTHER_RET'),
                    ('MIX_SCAN','MOBILE_MIX_CONFIRM'),
                    ('MIX_SCAN','MOBILE_MIX_QUERY'),
                    ('SEMI_PRINT','MOBILE_FRAME_LABEL'),
                    ('WO_BOM_SHEET','MOBILE_WO_BOM_SHEET'),
                    ('RD_SPIKE_WATER','MOBILE_LAB_SPIKE_WATER'),
                    ('RD_EQUIP_USE','MOBILE_LAB_EQUIP_USE'),
                    ('RD_INSTR_USE','MOBILE_LAB_INSTR_USE'),
                    ('QC_FIRST_INSP','MOBILE_FIRST_INSP'),
                    ('QC_LINE_PATROL','MOBILE_LINE_PATROL')
                ) m(src,dest)),
                old_grants AS (SELECT role_id,dest FROM yj_role_panel JOIN mapping ON panel_code=src
                               WHERE ','+perms+',' LIKE '%,view,%'),
                new_grants AS (SELECT role_id,dest FROM yj_role_panel JOIN mapping ON panel_code=dest
                               WHERE ','+perms+',' LIKE '%,view,%')
                SELECT count(*),count(o.role_id),count(n.role_id)
                FROM old_grants o FULL JOIN new_grants n ON o.dest=n.dest AND o.role_id=n.role_id
                """)) {
                diff.next();
                if (diff.getInt(1)!=diff.getInt(2) || diff.getInt(1)!=diff.getInt(3))
                    throw new IllegalStateException("角色范围不一致");
                System.out.println("[PASS] matched roles/pages: "+diff.getInt(1));
            }
        }
    }
}
