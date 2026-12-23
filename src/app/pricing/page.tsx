import type { Metadata } from "next";
import { CtaBand } from "@/components/cta-band";
import { FaqSection } from "@/components/faq-section";
import { PricingSection } from "@/components/pricing-section";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { FAQ } from "@/lib/faq";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "ShipFast AI pricing: one-time payment. EARLY $49, STARTER $99, PRO $199. Every plan includes the full source and lifetime v1 updates.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <PricingSection id="pricing" eyebrow="Pricing — one-time" />
        <FaqSection items={FAQ} eyebrow="Billing questions" />
        <CtaBand />
      </main>
      <SiteFooter />
    </>
  );
}
