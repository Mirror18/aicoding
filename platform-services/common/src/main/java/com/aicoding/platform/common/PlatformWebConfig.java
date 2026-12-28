package com.aicoding.platform.common;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.CommonsRequestLoggingFilter;

/** 公共 Web 配置：请求日志与 Jackson snake_case 策略由各服务按需开启。 */
@Configuration
public class PlatformWebConfig {
    @Bean
    @ConditionalOnProperty(name = "aicoding.platform.request-log", havingValue = "true")
    public CommonsRequestLoggingFilter requestLoggingFilter() {
        CommonsRequestLoggingFilter filter = new CommonsRequestLoggingFilter();
        filter.setIncludeQueryString(true);
        filter.setIncludeClientInfo(true);
        filter.setIncludeHeaders(false);
        filter.setMaxPayloadLength(1024);
        return filter;
    }
}
