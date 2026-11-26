import { ServiceLogo } from "./branding";
import type { CreateCategory } from "./CreateCategoryPicker";

type PreviewBrand = {
  slug: string;
  name: string;
  familyType: "subscription" | "tariff";
  inset?: boolean;
};

const CATEGORY_PREVIEW_BRANDS: Record<CreateCategory, PreviewBrand[]> = {
  tariff: [
    { slug: "kcell-family-tariff", name: "Kcell", familyType: "tariff" },
    { slug: "beeline-family-tariff", name: "Beeline", familyType: "tariff" },
    { slug: "activ-family-tariff", name: "activ", familyType: "tariff" }
  ],
  subscription: [
    { slug: "yandex-plus", name: "Яндекс Плюс", familyType: "subscription" },
    { slug: "youtube-premium", name: "YouTube Premium", familyType: "subscription", inset: true },
    { slug: "spotify-family", name: "Spotify Family", familyType: "subscription" }
  ],
  gigabytes: [
    { slug: "beeline-family-tariff", name: "Beeline", familyType: "tariff" },
    { slug: "activ-family-tariff", name: "activ", familyType: "tariff" },
    { slug: "izi-family-tariff", name: "izi", familyType: "tariff" }
  ],
  accounts: [
    { slug: "chatgpt", name: "ChatGPT", familyType: "subscription", inset: true },
    { slug: "canva", name: "Canva", familyType: "subscription" },
    { slug: "gemini", name: "Gemini", familyType: "subscription", inset: true }
  ]
};

/**
 * Compact overlapping stack of 3 authentic category brand logos displayed in the
 * top-right corner of 2×2 Bento category tiles on «Маркет» and «Создать».
 */
export function BentoLogoStack({ category }: { category: CreateCategory }) {
  return (
    <span className="bento-logo-stack" aria-hidden="true">
      {CATEGORY_PREVIEW_BRANDS[category].map((brand) => (
        <span
          key={brand.slug}
          className={`bento-logo-chip${brand.inset ? " is-inset" : ""}`}
        >
          <ServiceLogo
            serviceSlug={brand.slug}
            serviceName={brand.name}
            familyType={brand.familyType}
            size={brand.inset ? 15 : 22}
          />
        </span>
      ))}
    </span>
  );
}
