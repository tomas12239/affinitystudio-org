#!/bin/bash
# scripts/update-legal.sh

COMPANY_NAME=$1
DOMAIN=$2
CONTACT_EMAIL="support@$DOMAIN"
CURRENT_DATE=$(date +"%Y年%m月%d日")

echo " 更新法律文件..."

# 更新隐私政策
if [ -f "app/(legal)/privacy-policy/page.mdx" ]; then
    sed -i '' "s/Seed Imagine/$COMPANY_NAME/g" app/\(legal\)/privacy-policy/page.mdx
    sed -i '' "s/seedimagine\.com/$DOMAIN/g" app/\(legal\)/privacy-policy/page.mdx
    sed -i '' "s/support@seedimagine\.com/$CONTACT_EMAIL/g" app/\(legal\)/privacy-policy/page.mdx
    sed -i '' "s/2025年9月20日/$CURRENT_DATE/g" app/\(legal\)/privacy-policy/page.mdx
    echo "  ✅ 隐私政策已更新"
fi

# 更新服务条款
if [ -f "app/(legal)/terms-of-service/page.mdx" ]; then
    sed -i '' "s/Seed Imagine/$COMPANY_NAME/g" app/\(legal\)/terms-of-service/page.mdx
    sed -i '' "s/seedimagine\.com/$DOMAIN/g" app/\(legal\)/terms-of-service/page.mdx
    sed -i '' "s/support@seedimagine\.com/$CONTACT_EMAIL/g" app/\(legal\)/terms-of-service/page.mdx
    sed -i '' "s/2025年9月20日/$CURRENT_DATE/g" app/\(legal\)/terms-of-service/page.mdx
    echo "  ✅ 服务条款已更新"
fi

echo "✅ 法律文件更新完成！"
