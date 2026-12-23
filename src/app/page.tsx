import { CtaBand } from "@/components/cta-band";
import { FaqSection } from "@/components/faq-section";
import { FeatureGrid } from "@/components/feature-grid";
import { HeroShowcase } from "@/components/hero-showcase";
import { LedgerSection } from "@/components/ledger-section";
import { PricingSection } from "@/components/pricing-section";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { StackTicker } from "@/components/stack-ticker";
import { FAQ } from "@/lib/faq";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <HeroShowcase />
        <StackTicker />
        <FeatureGrid />
        <LedgerSection />
        <PricingSection />
        <FaqSection items={FAQ} />
        <CtaBand />
      </main>
      <SiteFooter />
    </>
  );
}
