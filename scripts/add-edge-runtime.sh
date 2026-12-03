#!/bin/bash

# 批量添加Edge Runtime配置到所有需要的文件
# 这个脚本会帮助解决Cloudflare Pages的Edge Runtime错误

echo "🔧 开始添加Edge Runtime配置..."

# 需要添加Edge Runtime的页面文件
PAGE_FILES=(
  "app/[locale]/auth/signin/page.tsx"
  "app/[locale]/not-found.tsx"
  "app/[locale]/error.tsx"
  "app/[locale]/(default)/blog/page.tsx"
  "app/[locale]/(default)/blog/best-ai-garden-design-tools-2025/page.tsx"
  "app/[locale]/(default)/posts/page.tsx"
  "app/[locale]/(default)/posts/[slug]/page.tsx"
  "app/[locale]/(default)/(console)/my-credits/page.tsx"
  "app/[locale]/(default)/(console)/my-images/page.tsx"
  "app/[locale]/(default)/(console)/my-orders/page.tsx"
  "app/[locale]/pay-success/[session_id]/page.tsx"
  "app/[locale]/(admin)/admin/posts/page.tsx"
  "app/[locale]/(admin)/admin/users/page.tsx"
  "app/[locale]/(admin)/admin/feedbacks/page.tsx"
  "app/[locale]/(admin)/admin/paid-orders/page.tsx"
  "app/[locale]/(admin)/admin/posts/add/page.tsx"
  "app/[locale]/(admin)/admin/posts/[uuid]/edit/page.tsx"
  "app/[locale]/(default)/i/[code]/page.tsx"
)

# 需要添加Edge Runtime的API文件
API_FILES=(
  "app/api/auth/[...nextauth]/route.ts"
  "app/api/checkout/route.ts"
  "app/api/demo/gen-image/route.ts"
  "app/api/demo/gen-text/route.ts"
  "app/api/demo/gen-stream-text/route.ts"
  "app/api/download-image/route.ts"
  "app/api/get-user-credits/route.ts"
  "app/api/get-user-info/route.ts"
  "app/api/ping/route.ts"
  "app/api/replicate-webhook/route.ts"
  "app/api/stripe-notify/route.ts"
  "app/api/update-invite/route.ts"
  "app/api/update-invite-code/route.ts"
  "app/api/add-feedback/route.ts"
  "app/api/admin/fix-credits/route.ts"
)

# 添加Edge Runtime到页面文件
for file in "${PAGE_FILES[@]}"; do
  if [ -f "$file" ]; then
    echo "📄 处理页面文件: $file"
    # 检查是否已经有Edge Runtime配置
    if ! grep -q "export const runtime = 'edge';" "$file"; then
      # 在第一个import语句后添加Edge Runtime配置
      sed -i '' '1s/^/export const runtime = '"'"'edge'"'"';\n\n/' "$file"
      echo "✅ 已添加Edge Runtime配置到 $file"
    else
      echo "ℹ️  $file 已有Edge Runtime配置"
    fi
  else
    echo "⚠️  文件不存在: $file"
  fi
done

# 添加Edge Runtime到API文件
for file in "${API_FILES[@]}"; do
  if [ -f "$file" ]; then
    echo "🔌 处理API文件: $file"
    # 检查是否已经有Edge Runtime配置
    if ! grep -q "export const runtime = 'edge';" "$file"; then
      # 在第一个import语句后添加Edge Runtime配置
      sed -i '' '1s/^/export const runtime = '"'"'edge'"'"';\n\n/' "$file"
      echo "✅ 已添加Edge Runtime配置到 $file"
    else
      echo "ℹ️  $file 已有Edge Runtime配置"
    fi
  else
    echo "⚠️  文件不存在: $file"
  fi
done

echo "🎉 Edge Runtime配置添加完成！"
echo "💡 现在您可以重新部署到Cloudflare Pages了"
