# Nacos 3.3.1 外部 PostgreSQL 覆盖配置模板（容器启动时按环境变量渲染到 /home/nacos/conf/application.properties）
# 表结构见 deploy/nacos/pg-schema.sql（pg-schema.sql 从 v3.1.2 镜像提取，v3.3.1 表结构兼容）
nacos.plugin.datasource-dialect.type=postgresql
nacos.plugin.datasource.db.num=1
nacos.plugin.datasource.db.url.0=jdbc:postgresql://postgres:5432/__NACOS_DB__
nacos.plugin.datasource.db.user.0=__POSTGRES_USER__
nacos.plugin.datasource.db.password.0=__POSTGRES_PASSWORD__
nacos.plugin.datasource.db.pool.config.driver-class-name=org.postgresql.Driver
nacos.core.auth.enabled=true
nacos.core.auth.server.identity.key=__NACOS_AUTH_IDENTITY_KEY__
nacos.core.auth.server.identity.value=__NACOS_AUTH_IDENTITY_VALUE__
nacos.plugin.auth.nacos.token.secret.key=__NACOS_AUTH_TOKEN__
