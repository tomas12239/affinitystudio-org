"use client";

import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAppContext } from "@/contexts/app";
import { GUEST_TRIAL_CREDITS } from "@/lib/new-user-trial";

// Free guest starter allowance shown before session hydration (matches GUEST_TRIAL_CREDITS)
const FREE_CREDITS = GUEST_TRIAL_CREDITS;

export default function CreditsDisplay() {
  const { user, setShowSignModal } = useAppContext();
  const t = useTranslations('header');
  const [credits, setCredits] = useState<number>(
    typeof user?.credits?.left_credits === "number"
      ? user.credits.left_credits
      : FREE_CREDITS,
  );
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
      if (typeof user.credits?.left_credits === "number") {
        setCredits(user.credits.left_credits);
      }
      fetchCredits();
    } else {
      setCredits(FREE_CREDITS);
    }
  }, [user, user?.credits?.left_credits]);

  const handleClick = (e: React.MouseEvent) => {
    // Allow direct pricing visit when clicking credits pill
    if (!user) {
      return;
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
