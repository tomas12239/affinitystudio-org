#!/bin/bash

# Cloudflare Pages 部署脚本
# 使用方法: ./scripts/deploy-cloudflare.sh [environment]

set -e

ENVIRONMENT=${1:-production}
PROJECT_NAME="ai-image-editor"

echo "🚀 开始部署到 Cloudflare Pages..."
echo "环境: $ENVIRONMENT"
echo "项目: $PROJECT_NAME"

# 检查依赖
if ! command -v pnpm &> /dev/null; then
    echo "❌ pnpm 未安装，请先安装 pnpm"
    exit 1
fi

if ! command -v wrangler &> /dev/null; then
    echo "❌ wrangler 未安装，请先安装 wrangler"
    exit 1
fi

# 安装依赖
echo "📦 安装依赖..."
pnpm install

# 构建项目
echo "🔨 构建项目..."
pnpm build

# 构建 Cloudflare Pages 版本
echo "☁️ 构建 Cloudflare Pages 版本..."
pnpm cf:build

# 部署到 Cloudflare Pages
echo "🚀 部署到 Cloudflare Pages..."
if [ "$ENVIRONMENT" = "staging" ]; then
    wrangler pages deploy .vercel/output/static --project-name="$PROJECT_NAME-staging" --branch=staging
else
    wrangler pages deploy .vercel/output/static --project-name="$PROJECT_NAME" --branch=main
fi

echo "✅ 部署完成！"
echo "🌐 访问地址: https://$PROJECT_NAME.pages.dev"
