# Cloudflare Pages 部署指南

## 概述

本项目已优化用于部署到 Cloudflare Pages，支持服务端渲染(SSR)、移动端适配和Google SEO优化。

## 部署前准备

### 1. 安装依赖

```bash
# 安装项目依赖
pnpm install

# 安装 Cloudflare CLI
npm install -g wrangler
```

### 2. 配置 Cloudflare

```bash
# 登录 Cloudflare
wrangler login

# 创建项目
wrangler pages project create ai-image-editor
```

## 部署步骤

### 方法1: 使用脚本部署（推荐）

```bash
# 部署到生产环境
pnpm run deploy

# 部署到测试环境
pnpm run deploy staging
```

### 方法2: 手动部署

```bash
# 构建项目
pnpm run cf:build

# 部署到生产环境
pnpm run cf:deploy:prod

# 部署到测试环境
pnpm run cf:deploy:staging
```

## 环境变量配置

在 Cloudflare Pages 控制台中设置以下环境变量：

- `NEXT_PUBLIC_BASE_URL`: https://www.aiimgeditor.org
- `NODE_ENV`: production
- `NEXT_PUBLIC_SSR`: true

## 性能优化特性

✅ **服务端渲染 (SSR)** - 提升首屏加载速度和SEO
✅ **图片优化** - WebP/AVIF格式支持，响应式图片
✅ **移动端适配** - 响应式设计，触摸友好
✅ **SEO优化** - 完整的meta标签、sitemap、robots.txt
✅ **安全头** - XSS保护、内容类型保护等
✅ **缓存策略** - 静态资源长期缓存，API无缓存

## 监控和维护

### 性能监控
- 使用 Cloudflare Analytics 监控性能
- 检查 Core Web Vitals 指标
- 监控移动端用户体验

### SEO监控
- 定期检查 Google Search Console
- 监控关键词排名
- 检查页面加载速度

## 故障排除

### 常见问题

1. **构建失败**
   - 检查 Node.js 版本 (推荐 18+)
   - 确认所有依赖已安装

2. **部署失败**
   - 检查 wrangler 配置
   - 确认 Cloudflare 账户权限

3. **性能问题**
   - 检查图片优化设置
   - 确认缓存策略配置

## 联系支持

如有问题，请联系开发团队或查看 Cloudflare 官方文档。
