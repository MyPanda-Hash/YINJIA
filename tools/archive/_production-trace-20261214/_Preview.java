import com.yinjia.mes.MesApplication;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/** 仅供本地验收，服务限定回环地址。避免重复执行 8090 实例的启动写入及后台任务。 */
public class _Preview {
    public static void main(String[] args) {
        var app = new SpringApplication(MesApplication.class);
        app.addInitializers(ctx -> ctx.addBeanFactoryPostProcessor(factory -> {
            var registry = (BeanDefinitionRegistry) factory;
            registry.removeBeanDefinition("adminSeeder");
            registry.removeBeanDefinition("invCostReconciler");
            registry.removeBeanDefinition(TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME);
        }));
        app.run("--server.address=127.0.0.1", "--server.port=18147", "--kingdee.push.warmup=false");
    }
}
