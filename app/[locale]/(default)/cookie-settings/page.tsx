"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useCookieConsent } from "@/hooks/useCookieConsent";
import { Shield, BarChart3, Target } from "lucide-react";
import { useTranslations } from "next-intl";

export default function CookieSettingsPage() {
  const t = useTranslations('cookie');
  const { preferences, updatePreferences, resetConsent } = useCookieConsent();
  const [localPreferences, setLocalPreferences] = useState(preferences);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setLocalPreferences(preferences);
  }, [preferences]);

  const handleSave = () => {
    updatePreferences(localPreferences);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const handleReset = () => {
    resetConsent();
    setLocalPreferences({
      necessary: true,
      analytics: false,
      marketing: false,
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-white py-20">
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">{t('settings.title')}</h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            {t('settings.description')}
          </p>
        </div>

        <div className="space-y-6">
          {/* Necessary Cookies */}
          <Card className="border-2">
            <CardHeader>
              <div className="flex items-center gap-3">
                <Shield className="h-6 w-6 text-green-600" />
                <div>
                  <CardTitle className="text-xl">必要 Cookie</CardTitle>
                  <CardDescription>
                    这些 Cookie 对于网站的基本功能是必需的，无法禁用。
                  </CardDescription>
                </div>
                <div className="ml-auto">
                  <span className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium">
                    始终启用
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="text-sm text-gray-600">
                  <p className="mb-2"><strong>用途：</strong></p>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li>用户身份验证和会话管理</li>
                    <li>网站安全和防护</li>
                    <li>基本功能和页面导航</li>
                    <li>记住您的偏好设置</li>
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Analytics Cookies */}
          <Card className="border-2">
            <CardHeader>
              <div className="flex items-center gap-3">
                <BarChart3 className="h-6 w-6 text-blue-600" />
                <div className="flex-1">
                  <CardTitle className="text-xl">分析 Cookie</CardTitle>
                  <CardDescription>
                    帮助我们了解网站的使用情况，以改善用户体验。
                  </CardDescription>
                </div>
                <Switch
                  checked={localPreferences.analytics}
                  onCheckedChange={(checked) =>
                    setLocalPreferences({ ...localPreferences, analytics: checked })
                  }
                />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="text-sm text-gray-600">
                  <p className="mb-2"><strong>我们使用的服务：</strong></p>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li><strong>Google Analytics：</strong>网站流量和用户行为分析</li>
                    <li><strong>Microsoft Clarity：</strong>用户体验和页面热图分析</li>
                    <li><strong>Plausible Analytics：</strong>隐私友好的流量统计</li>
                  </ul>
                  <p className="mt-3 text-gray-600">
                    <strong>收集的数据：</strong>页面访问量、停留时间、点击热图、设备信息（匿名化）
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Marketing Cookies */}
          <Card className="border-2">
            <CardHeader>
              <div className="flex items-center gap-3">
                <Target className="h-6 w-6 text-purple-600" />
                <div className="flex-1">
                  <CardTitle className="text-xl">营销 Cookie</CardTitle>
                  <CardDescription>
                    用于显示相关广告和营销内容。
                  </CardDescription>
                </div>
                <Switch
                  checked={localPreferences.marketing}
                  onCheckedChange={(checked) =>
                    setLocalPreferences({ ...localPreferences, marketing: checked })
                  }
                />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="text-sm text-gray-600">
                  <p className="mb-2"><strong>用途：</strong></p>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li>Google Ads 和 Facebook 广告投放</li>
                    <li>重定向广告和个性化推荐</li>
                    <li>广告效果测量和优化</li>
                    <li>社交媒体整合功能</li>
                  </ul>
                  <p className="mt-3 text-gray-600">
                    <strong>数据保留：</strong>最长 365 天，用户可随时撤回同意
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 mt-8">
          <Button 
            onClick={handleSave}
            className="flex-1 bg-green-600 hover:bg-green-700"
            size="lg"
          >
            <span>{isSaved ? "✓ 设置已保存" : "保存设置"}</span>
          </Button>
          <Button 
            variant="outline" 
            onClick={handleReset}
            className="flex-1"
            size="lg"
          >
            <span>重置所有 Cookie</span>
          </Button>
        </div>

        {/* Additional Info */}
        <div className="mt-12 p-6 bg-blue-50 rounded-lg">
          <h3 className="text-lg font-semibold text-blue-900 mb-3">了解更多</h3>
          <div className="space-y-2 text-sm text-blue-800">
            <p>
              • 您的 Cookie 偏好设置会保存在您的浏览器中，有效期为 365 天
            </p>
            <p>
              • 您可以随时更改这些设置，或者通过浏览器设置清除所有 Cookie
            </p>
            <p>
              • 禁用某些 Cookie 可能会影响网站的部分功能
            </p>
            <p>
              • 如有疑问，请查看我们的{" "}
              <a href="/privacy-policy" className="underline hover:text-blue-600">
                <span>隐私政策</span>
              </a>{" "}
              或联系我们的支持团队
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
