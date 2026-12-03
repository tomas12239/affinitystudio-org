import dynamic from "next/dynamic";

const PricingI18n = dynamic(
  () => import("@/components/blocks/pricing-i18n"),
  {
    loading: () => (
      <div
        className="mx-auto min-h-[620px] max-w-6xl animate-pulse rounded-[2rem] border border-white/10 bg-white/[0.03]"
        aria-hidden="true"
      />
    ),
  }
);

export default function LazyHomePricing() {
  return (
    <section
      id="pricing"
      className="relative overflow-hidden bg-black py-12 md:py-20"
    >
      <div className="relative z-10">
        <PricingI18n sectionId={null} />
      </div>
    </section>
  );
}
