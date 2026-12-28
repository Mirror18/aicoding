-- 在 aicoding 数据库中启用 pgvector（L4 schema 使用）
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;

-- 平台侧 schema（微服务转型 Phase A）
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS audit;
CREATE SCHEMA IF NOT EXISTS traces;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS platform;

-- Nacos 外部 PostgreSQL 存储库（独立 database，避免与业务表混用）
CREATE DATABASE nacos;
