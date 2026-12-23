import com.yinjia.mes.config.DataSourceConfig;
import com.yinjia.mes.config.DataSourceRouter;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/** 使用应用本身的工厂路由，只读核对新页面的授权、快照和译名。不启动 Web 或定时任务。 */
@EnableConfigurationProperties
@Import(DataSourceConfig.class)
public class OtherPickPageCheck {
    public static void main(String[] args) {
        try (var ctx = new SpringApplicationBuilder(OtherPickPageCheck.class).web(WebApplicationType.NONE).run()) {
            var db = new JdbcTemplate(ctx.getBean(DataSourceRouter.class));
            for (var factory : new String[]{DataSourceRouter.PROD, DataSourceRouter.TEST}) {
                DataSourceRouter.use(factory);
                String ledger = db.queryForObject("SELECT DB_NAME()", String.class);
                String expected = factory.equals(DataSourceRouter.TEST) ? "HSDZ_MES_TEST" : "HSDZ_MES";
                if (!expected.equals(ledger)) throw new AssertionError("工厂路由异常");
                var result = db.queryForMap("""
                    SELECT
                     (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code='MOBILE_OTHER_PICK_CREATE') roles,
                     (SELECT COUNT(*) FROM yj_role_panel r
                      CROSS APPLY (SELECT ','+REPLACE(r.perms,' ','')+',' AS csv) p
                      LEFT JOIN yj_role_panel t ON t.role_id=r.role_id AND t.panel_code='MOBILE_OTHER_PICK_CREATE'
                      WHERE r.panel_code='MOBILE_PICK_CREATE' AND p.csv LIKE '%,view,%'
                      AND (t.role_id IS NULL OR t.can_approve<>'N' OR t.perms<>'view'
                          +CASE WHEN p.csv LIKE '%,query,%' THEN ',query' ELSE '' END
                          +CASE WHEN p.csv LIKE '%,create,%' THEN ',create' ELSE '' END)) differences,
                     (SELECT COUNT(*) FROM yj_menu_node WHERE menu_code='mobileOtherPick' AND parent_code='prodScanReg') oldMenu,
                     (SELECT COUNT(*) FROM yj_menu_node WHERE menu_code='mobileOtherPickCreate'
                       AND parent_code='prodScanReg' AND hidden=0 AND is_new=0) newMenu,
                     (SELECT COUNT(DISTINCT locale) FROM yj_translation WHERE scope='panel' AND ref_key=N'其他领料申请'
                       AND locale IN ('en','ja') AND text<>N'' AND text<>ref_key) translations
                    """);
                System.out.println(ledger + " " + result);
                if (!result.get("differences").equals(0) || !result.get("translations").equals(2)
                        || !result.get("oldMenu").equals(result.get("newMenu")))
                    throw new AssertionError("请检查新页面的初始化结果或后续权限调整");
            }
        } finally {
            DataSourceRouter.clear();
        }
    }
}
