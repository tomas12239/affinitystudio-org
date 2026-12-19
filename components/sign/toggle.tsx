"use client";

import SignIn from "./sign_in";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import User from "./user";
import { useAppContext } from "@/contexts/app";
import { isAuthenticatedUser } from "@/lib/auth-user";
import { useTranslations } from "next-intl";

export default function SignToggle() {
  const th = useTranslations('header');
  const { user } = useAppContext();
  const authenticated = isAuthenticatedUser(user);

  return (
    <div className="flex items-center gap-x-2 px-0 sm:px-2">
      {authenticated ? (
        <User user={user} />
      ) : (
        <TooltipProvider>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <div>
                <SignIn />
              </div>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="border border-slate-200 bg-white text-slate-900 shadow-lg">
              <div className="max-w-[260px]">
                <div className="mb-1 text-sm font-bold text-slate-950">
                  <span>{th("get_more_credits_title", { default: "Claim 30 Free AI Credits" })}</span>
                </div>
                <div className="text-xs text-slate-600">
                  <span>{th("get_more_credits_desc", { default: "Sign in with Google to get 30 starter credits for AI photo edits" })}</span>
                </div>
              </div>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
}
