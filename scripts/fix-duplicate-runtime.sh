#!/bin/bash

# 修复重复的Edge Runtime配置
# 这个脚本会帮助解决编译错误

echo "🔧 开始修复重复的Edge Runtime配置..."

# 需要检查的文件列表
FILES=(
  "app/[locale]/(admin)/admin/feedbacks/page.tsx"
  "app/[locale]/(admin)/admin/paid-orders/page.tsx"
  "app/[locale]/(admin)/admin/posts/[uuid]/edit/page.tsx"
  "app/[locale]/(admin)/admin/posts/add/page.tsx"
  "app/[locale]/(admin)/admin/posts/page.tsx"
  "app/[locale]/(admin)/admin/users/page.tsx"
  "app/[locale]/(default)/(console)/my-credits/page.tsx"
  "app/[locale]/(default)/(console)/my-images/page.tsx"
  "app/[locale]/(default)/(console)/my-orders/page.tsx"
  "app/[locale]/(default)/blog/best-ai-garden-design-tools-2025/page.tsx"
  "app/[locale]/(default)/blog/page.tsx"
  "app/[locale]/(default)/i/[code]/page.tsx"
  "app/[locale]/(default)/posts/[slug]/page.tsx"
  "app/[locale]/(default)/posts/page.tsx"
  "app/[locale]/auth/signin/page.tsx"
  "app/[locale]/error.tsx"
  "app/[locale]/not-found.tsx"
  "app/[locale]/pay-success/[session_id]/page.tsx"
  "app/api/add-feedback/route.ts"
  "app/api/admin/fix-credits/route.ts"
  "app/api/auth/[...nextauth]/route.ts"
  "app/api/checkout/route.ts"
  "app/api/demo/gen-image/route.ts"
  "app/api/demo/gen-text/route.ts"
  "app/api/demo/gen-stream-text/route.ts"
  "app/api/download-image/route.ts"
  "app/api/generate/route.ts"
  "app/api/get-user-credits/route.ts"
  "app/api/get-user-info/route.ts"
  "app/api/ping/route.ts"
  "app/api/replicate-webhook/route.ts"
  "app/api/stripe-notify/route.ts"
  "app/api/update-invite-code/route.ts"
  "app/api/update-invite/route.ts"
)

# 修复每个文件
for file in "${FILES[@]}"; do
  if [ -f "$file" ]; then
    echo "📄 检查文件: $file"
    
    # 检查是否有重复的runtime声明
    runtime_count=$(grep -c "export const runtime" "$file")
    if [ "$runtime_count" -gt 1 ]; then
      echo "⚠️  发现重复的runtime声明，正在修复..."
      
      # 保留第一个runtime声明，删除其他的
      awk '/export const runtime/{if(++count==1) print; next} {print}' "$file" > "${file}.tmp"
      mv "${file}.tmp" "$file"
      
      echo "✅ 已修复重复的runtime声明"
    else
      echo "ℹ️  文件正常"
    fi
    
    # 检查use client指令的位置
    if grep -q "'use client'" "$file"; then
      echo "🔍 检查use client指令位置..."
      
      # 如果use client不在第一行，需要修复
      first_line=$(head -n 1 "$file")
      if [[ "$first_line" != "'use client'" && "$first_line" != '"use client"' ]]; then
        echo "⚠️  use client指令位置不正确，正在修复..."
        
        # 创建临时文件
        temp_file=$(mktemp)
        
        # 先写入use client
        echo "'use client'" > "$temp_file"
        echo "" >> "$temp_file"
        
        # 然后写入其他内容（除了已有的use client）
        grep -v "'use client'" "$file" | grep -v '"use client"' >> "$temp_file"
        
        # 替换原文件
        mv "$temp_file" "$file"
        
        echo "✅ 已修复use client指令位置"
      else
        echo "ℹ️  use client指令位置正确"
      fi
    fi
  else
    echo "⚠️  文件不存在: $file"
  fi
done

echo "🎉 重复的Edge Runtime配置修复完成！"
echo "💡 现在您可以重新部署到Cloudflare Pages了"
