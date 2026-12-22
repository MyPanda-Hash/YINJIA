import com.yinjia.mes.MesApplication;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.context.annotation.*;

/** 开发机已有 8090 实例时，只在回环地址预览新版本。复用应用认证与账套路由，不重复跑定时任务和启动写库。 */
@Configuration
@EnableAutoConfiguration
@ComponentScan(basePackages = "com.yinjia.mes", excludeFilters =
        @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = MesApplication.class))
public class ReportPreview {
    @Bean
    org.springframework.security.crypto.password.PasswordEncoder passwordEncoder() {
        return new MesApplication().passwordEncoder();
    }

    public static void main(String[] args) {
        SpringApplication.run(ReportPreview.class, "--server.address=127.0.0.1", "--server.port=8091",
                "--kingdee.push.warmup=false");
    }
}
