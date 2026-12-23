export const PLAN_IDS = ["early", "starter", "pro"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export type Plan = {
  id: PlanId;
  name: string;
  price: number;
  currency: "USD";
  badge?: string;
  tagline: string;
  audience: string;
  features: string[];
  highlighted?: boolean;
  /** Name of the environment variable that holds the Polar product id. */
  productEnv: string;
};

/**
 * One-time pricing for the kit (SPEC.md §5). Prices are rendered with
 * formatMoney so the thousands separator rule from AGENTS.md holds.
 */
export const PLANS: readonly Plan[] = [
  {
    id: "early",
    name: "EARLY",
    price: 49,
    currency: "USD",
    badge: "First 100 founders",
    tagline: "Get in before the price climbs.",
    audience: "Indie hackers shipping their first paid product.",
    features: [
      "Full source — every module in the box",
      "Lifetime updates for v1",
      "1 developer, unlimited personal projects",
      "Launch checklist and README setup guide",
    ],
    productEnv: "POLAR_PRODUCT_ID_EARLY",
  },
  {
    id: "starter",
    name: "STARTER",
    price: 99,
    currency: "USD",
    tagline: "The standard kit.",
    audience: "Solo developers who ship more than one product a year.",
    features: [
      "Everything in EARLY",
      "Unlimited personal and client projects",
      "Lifetime updates, including new AI modules",
      "AGENTS.md rules for Cursor, Claude Code and Codex",
      "Priority email support",
    ],
    highlighted: true,
    productEnv: "POLAR_PRODUCT_ID_STARTER",
  },
  {
    id: "pro",
    name: "PRO",
    price: 199,
    currency: "USD",
    badge: "Teams & agencies",
    tagline: "For people who ship for other people.",
    audience: "Small teams and agencies building commercially.",
    features: [
      "Everything in STARTER",
      "Team licence — up to 5 seats",
      "Commercial client work and reskinning",
      "MCP module and commercial-use docs",
      "Invoice billing on request",
    ],
    productEnv: "POLAR_PRODUCT_ID_PRO",
  },
];

export function getPlan(id: PlanId): Plan | undefined {
  return PLANS.find((plan) => plan.id === id);
}

export function planByProductEnv(): Record<PlanId, string> {
  return {
    early: "POLAR_PRODUCT_ID_EARLY",
    starter: "POLAR_PRODUCT_ID_STARTER",
    pro: "POLAR_PRODUCT_ID_PRO",
  };
}
