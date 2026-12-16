import com.yinjia.mes.controller.ShellController;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.security.access.AccessDeniedException;

/** 无数据库。模拟当前角色没有桌面查看权限，六个读取入口均应在调用查询前终止。 */
public class DesktopPermissionTest {
    public static void main(String[] args) {
        var denied = new PanelPermissionService(null, null) {
            @Override
            public boolean hasAnyPerm(String panel, String... actions) {
                if (!"DASHBOARD".equals(panel) || actions.length != 1 || !"view".equals(actions[0]))
                    throw new AssertionError("桌面权限码不符");
                return false;
            }
        };
        var shell = new ShellController(null, null, null, null, null, denied, "", "", true);
        Runnable[] calls = {
            () -> shell.rdBoard(null, null), () -> shell.moduleDocs("rd", 7, null),
            () -> shell.prodOrders(7), () -> shell.dashboard(null, null),
            () -> shell.dashboardCapacity("day"), shell::dashboardFlow
        };
        for (Runnable call : calls) {
            try {
                call.run();
                throw new AssertionError("未拦截桌面读取");
            } catch (AccessDeniedException expected) {
                // 仅此异常表示按权限拒绝了查询。
            }
        }
        System.out.println("PASS " + calls.length + " dashboard checks");
    }
}
