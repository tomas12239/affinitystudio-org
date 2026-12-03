# Cloudflare 构建错误修复指南

## 问题描述

在 Cloudflare Pages 构建时遇到内部错误，通常是因为项目已从 Cloudflare Pages 迁移到 Cloudflare Workers，但仍有旧的配置文件导致冲突。

## 已修复的问题

✅ **已删除旧的 Pages 配置文件**
- 删除了 `.cloudflare/pages.json` 文件（这是旧的 Pages 配置）

## 部署方式

### 方式 1：使用 Cloudflare Workers（推荐）

项目已配置为使用 **Cloudflare Workers**，而不是 Cloudflare Pages。

#### 使用命令行部署（推荐）

```bash
# 1. 登录 Cloudflare（只需一次）
wrangler login

# 2. 构建并部署
pnpm cf:deploy

# 或分步执行
pnpm cf:build
opennextjs-cloudflare deploy
```

#### 使用 Cloudflare Dashboard 部署 Workers

1. 进入 Cloudflare Dashboard → **Workers & Pages**
2. 选择 **Create** → **Create Worker**
3. 使用 **Upload** 方式上传构建后的文件
4. 构建命令：`pnpm cf:build`
5. 上传目录：`.open-next/` 目录中的文件

### 方式 2：如果必须使用 Cloudflare Pages

如果您确实需要使用 Cloudflare Pages（不推荐，因为项目已迁移到 Workers），需要：

1. **修改构建配置**
   - 在 Cloudflare Pages 设置中，构建命令设置为：`pnpm run cf:build`
   - 输出目录设置为：`.open-next/assets`（但这不是标准的 Pages 输出）

2. **注意**：Cloudflare Pages 可能无法正确处理 OpenNext 构建输出，因为：
   - OpenNext 生成的是 Workers 格式，不是 Pages 格式
   - 需要 `main = ".open-next/worker.js"` 入口文件
   - 需要 R2 绑定配置

## 当前项目配置

项目当前配置为 **Cloudflare Workers**：

- ✅ `wrangler.toml` 配置了 Workers 模式
- ✅ `package.json` 使用 `opennextjs-cloudflare` 构建
- ✅ `open-next.config.ts` 配置了 R2 缓存
- ✅ 输出目录：`.open-next/`

## 验证构建

在本地测试构建：

```bash
# 构建
pnpm cf:build

# 检查输出
ls -la .open-next/

# 应该看到：
# - worker.js (Workers 入口文件)
# - assets/ (静态资源目录)
```

## 常见问题

### 1. 构建失败：找不到模块

```bash
# 确保依赖已安装
pnpm install
```

### 2. R2 存储桶不存在

```bash
# 创建 R2 存储桶
wrangler r2 bucket create seedimagine
```

### 3. 环境变量未设置

在 `wrangler.toml` 中已配置了大部分环境变量，敏感变量需要使用：

```bash
wrangler secret put STRIPE_PRIVATE_KEY
wrangler secret put AUTH_SECRET
```

## 推荐操作

1. **使用命令行部署 Workers**（最简单）
   ```bash
   wrangler login
   pnpm cf:deploy
   ```

2. **如果使用 CI/CD**，配置 GitHub Actions 或其他 CI 工具使用 `pnpm cf:deploy`

3. **避免使用 Cloudflare Pages Web UI**，因为项目已迁移到 Workers

## 相关文档

- [Cloudflare Workers 迁移指南](./docs/CLOUDFLARE_PAGES_TO_WORKERS_MIGRATION.md)
- [Cloudflare 部署文档](./CLOUDFLARE_DEPLOYMENT.md)
