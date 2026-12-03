-- 简单添加国家字段到用户表
-- 基于Cloudflare CF-IPCountry 头的方案

ALTER TABLE users ADD COLUMN country_code VARCHAR(2);
ALTER TABLE users ADD COLUMN country_name VARCHAR(100);

-- 添加索引
CREATE INDEX idx_users_country_code ON users(country_code);
