package com.aicoding.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 首次运行初始化数据（幂等）：
 * - 仅当 auth.users 为空（首次运行）时创建初始管理员账号（Nacos auth.yaml initial-admin.* 配置）
 * - 同时补齐 default 租户、钱包、管理员角色与 tenant_members 归属
 * - 已有任意用户后不再执行，永不覆盖后续在管理后台修改的账号/密码
 */
@Component
public class InitialDataInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(InitialDataInitializer.class);

    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder encoder;
    private final TransactionTemplate tx;

    @Value("${aicoding.auth.initial-admin.username:${AICODING_INIT_ADMIN_USER:admin}}")
    private String initialUsername;
    @Value("${aicoding.auth.initial-admin.password:${AICODING_INIT_ADMIN_PASSWORD:admin123456}}")
    private String initialPassword;
    @Value("${aicoding.auth.initial-admin.tenant-id:${AICODING_INIT_ADMIN_TENANT:default}}")
    private String initialTenant;

    public InitialDataInitializer(JdbcTemplate jdbc, BCryptPasswordEncoder encoder,
                                  PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.tx = new TransactionTemplate(transactionManager);
    }

    @Override
    public void run(ApplicationArguments args) {
        tx.executeWithoutResult(status -> initialize());
    }

    private void initialize() {
        // 锁表串行化多实例同时启动时的首次初始化
        jdbc.execute("LOCK TABLE auth.users IN EXCLUSIVE MODE");
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM auth.users", Integer.class);
        if (count != null && count > 0) {
            return;
        }
        String username = initialUsername == null ? "" : initialUsername.trim();
        String password = initialPassword == null ? "" : initialPassword;
        String tenant = initialTenant == null || initialTenant.isBlank() ? "default" : initialTenant.trim();
        if (!username.matches("^[a-zA-Z0-9_.-]{2,64}$")) {
            throw new IllegalStateException("初始管理员用户名非法（需 2-64 位字母数字或 _.-）: " + username);
        }
        if (password.length() < 6) {
            throw new IllegalStateException("初始管理员密码长度必须 >= 6");
        }
        jdbc.update("""
                INSERT INTO auth.tenants(id, name, plan_tier, status)
                VALUES (?, ?, 'enterprise', 'active')
                ON CONFLICT (id) DO NOTHING
                """, tenant, tenant.equals("default") ? "Default Organization" : tenant);
        jdbc.update("""
                INSERT INTO billing.tenant_wallets(tenant_id, balance_usd)
                VALUES (?, 1000.0)
                ON CONFLICT (tenant_id) DO NOTHING
                """, tenant);
        Long userId = jdbc.queryForObject("""
                INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled)
                VALUES (?, ?, ?, ?, TRUE)
                RETURNING id
                """, Long.class, username, encoder.encode(password), "Initial Administrator", tenant);
        jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, 'admin') ON CONFLICT DO NOTHING",
                username);
        jdbc.update("""
                INSERT INTO auth.tenant_members(tenant_id, user_id, member_role)
                VALUES (?, ?, 'owner')
                ON CONFLICT DO NOTHING
                """, tenant, userId);
        log.info("event=init_data component=auth action=create_initial_admin username={} tenant={} first_run=true",
                username, tenant);
    }
}
