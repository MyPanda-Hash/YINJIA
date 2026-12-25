import com.yinjia.mes.MesApplication;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/** 本地并行验收入口，与现用实例共存。保留真实的登录、权限、数据源及接口，避免重复执行启动对账及定时任务。 */
public class TracePreview {
    public static void main(String[] args) {
        System.setProperty("kingdee.push.warmup", "false");
        SpringApplication app = new SpringApplication(MesApplication.class);
        app.addInitializers(ctx -> ctx.addBeanFactoryPostProcessor(factory -> {
            var registry = (BeanDefinitionRegistry) factory;
            registry.removeBeanDefinition("adminSeeder");
            registry.removeBeanDefinition("invCostReconciler");
            registry.removeBeanDefinition(TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME);
        }));
        app.run("--server.address=127.0.0.1", "--server.port=8098");
    }
}
