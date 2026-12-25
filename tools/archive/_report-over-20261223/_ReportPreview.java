import com.yinjia.mes.MesApplication;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/** 本地回归用的独立实例，沿用应用的接口和权限，避免重复运行启动对账、定时作业与预热。 */
public class _ReportPreview {
    public static void main(String[] args) {
        var app = new SpringApplication(MesApplication.class);
        app.addInitializers(ctx -> ctx.addBeanFactoryPostProcessor(factory -> {
            var registry = (BeanDefinitionRegistry) factory;
            for (String name : new String[]{"invCostReconciler", "adminSeeder",
                    TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME}) {
                if (registry.containsBeanDefinition(name)) registry.removeBeanDefinition(name);
            }
        }));
        app.run("--server.address=127.0.0.1", "--server.port=8096", "--kingdee.push.warmup=false");
    }
}
