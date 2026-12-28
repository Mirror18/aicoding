package com.aicoding.platform.common;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.ComponentScan;

/**
 * 平台公共组件自动配置。
 *
 * 仅在 Servlet Web 应用中生效（auth/trace/storage/audit 服务）；api-gateway 为 WebFlux，不加载
 * 依赖 Servlet API 的 Filter / ControllerAdvice，避免无 Servlet 运行时类冲突。
 * 之前各服务只扫描自身的 `com.aicoding.<svc>` 包，导致本模块的 TraceIdFilter / RequestContextFilter /
 * GlobalExceptionHandler / PlatformTraceSpanFilter 全部未注册（指标 404、trace_id 不进 MDC）。
 */
@AutoConfiguration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ComponentScan(basePackageClasses = PlatformCommonAutoConfiguration.class)
public class PlatformCommonAutoConfiguration {
}
