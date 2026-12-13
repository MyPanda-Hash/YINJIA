import com.yinjia.mes.MesApplication;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.scheduling.config.TaskManagementConfigUtils;

/** 本地查看源码时跳过数据初始化和定时业务，保留正常登录与双账套权限。仅可绑定本机。 */
public class PickLocalPreview {
    public static void main(String[] args) {
        var app = new SpringApplication(MesApplication.class);
        app.addInitializers(context -> context.addBeanFactoryPostProcessor(factory -> {
            var registry = (BeanDefinitionRegistry) factory;
            for (String name : new String[]{"adminSeeder","invCostReconciler",
                    TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME}) {
                if (registry.containsBeanDefinition(name)) registry.removeBeanDefinition(name);
            }
        }));
        app.run("--kingdee.push.warmup=false","--server.address=127.0.0.1","--server.port=8090");
    }
}
