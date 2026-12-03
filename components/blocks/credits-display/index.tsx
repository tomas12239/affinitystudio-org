"use client";

import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAppContext } from "@/contexts/app";
import { NEW_USER_TRIAL_CREDITS } from "@/lib/new-user-trial";

interface UserCredits {
  left_credits: number;
}

// 免费积分配置（与 services/credit.ts 中的 CreditsAmount.NewUserGet 保持一致）
const FREE_CREDITS = NEW_USER_TRIAL_CREDITS;

export default function CreditsDisplay() {
  const { user, setShowSignModal } = useAppContext();
  const t = useTranslations('header');
  const [credits, setCredits] = useState<number>(FREE_CREDITS); // 默认显示免费积分
  const [loading, setLoading] = useState(false);

  const fetchCredits = async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      const response = await fetch('/api/get-user-credits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      if (response.ok) {
        const result = await response.json();
        if (result.code === 0 && result.data) {
          setCredits(result.data.left_credits || 0);
        }
      }
    } catch (error) {
      console.error('Failed to fetch credits:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      // 已登录：获取用户实际积分
      fetchCredits();
    } else {
      // 未登录：显示免费积分
      setCredits(FREE_CREDITS);
    }
  }, [user]);

  const handleClick = (e: React.MouseEvent) => {
    // 未登录时，点击积分显示引导用户登录
    if (!user) {
      e.preventDefault();
      setShowSignModal(true);
    }
  };

  return (
    <div className="flex items-center gap-1">
      <Button 
        variant="outline" 
        size="sm"
        className="h-auto rounded-xl border-white/15 bg-white/[0.06] px-3 py-1.5 text-[#e5e0d8] hover:border-[#a7f175]/50 hover:bg-white/[0.1] hover:text-[#a7f175]"
        asChild
      >
        <Link 
          href="/pricing" 
          className="flex items-center gap-1"
          onClick={handleClick}
        >
          <span className="text-sm font-medium">
            {loading ? '...' : t('credits_remaining', { count: credits })}
          </span>
          <Plus className="h-3 w-3" />
        </Link>
      </Button>
    </div>
  );
}
