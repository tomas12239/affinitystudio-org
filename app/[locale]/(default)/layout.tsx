import { ReactNode } from "react";
import AffinityHeader from "@/components/sites/affinity-studio/header";
import AffinityFooter from "@/components/sites/affinity-studio/footer";

export default async function DefaultLayout({
  children,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <div
      className="flex min-h-svh flex-col bg-[#050505] text-[#f5f2eb]"
      style={{ "--brand-upgrade-notice-height": "0rem" } as React.CSSProperties}
    >
      <AffinityHeader />
      <main className="min-w-0 flex-1">{children}</main>
      <AffinityFooter />
    </div>
  );
}
