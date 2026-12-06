import { useState } from "react";
import { resolveServiceBrand, serviceIconUrl } from "./serviceBranding";
import { CategoryGlyph } from "./CategoryGlyph";

export function ServiceLogo({
  serviceSlug,
  serviceName,
  familyType,
  size = 44,
  loading = "eager",
  decoding = "sync"
}: {
  serviceSlug?: string | null;
  serviceName?: string | null;
  familyType?: "subscription" | "tariff";
  size?: number;
  loading?: "lazy" | "eager";
  decoding?: "async" | "sync" | "auto";
}) {
  const brand = resolveServiceBrand({ serviceSlug, serviceName, familyType });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isMonochrome = Boolean(
    brand.monochrome ||
      ["#000000", "#111111", "#FFFFFF"].includes(brand.color.toUpperCase())
  );
  const normalizedSlug = serviceSlug?.trim().toLowerCase() ?? "";
  const normalizedName = serviceName?.trim().toLowerCase() ?? "";
  const isYoutube = Boolean(
    normalizedSlug.includes("youtube") || normalizedName.includes("youtube")
  );
  const isWordmarkTile = Boolean(
    normalizedSlug.includes("tele2") ||
      normalizedName.includes("tele2") ||
      normalizedSlug.includes("netflix") ||
      normalizedName.includes("netflix") ||
      normalizedSlug.includes("altel") ||
      normalizedName.includes("altel")
  );
  const logoSrc = brand.logoPath ?? (brand.iconSlug ? serviceIconUrl(brand.iconSlug, isMonochrome ? "ffffff" : brand.color) : null);

  return (
    <span
      className={`service-logo service-logo-plain${isMonochrome ? " service-logo-monochrome" : ""}${isYoutube ? " service-logo-youtube" : ""}${isWordmarkTile ? " service-logo--tile" : ""}`}
      data-monochrome={isMonochrome ? "true" : undefined}
      data-monochrome-source={isMonochrome ? "dark" : undefined}
      style={{
        backgroundColor: isWordmarkTile ? undefined : "transparent",
        flexShrink: 0,
        height: size,
        width: size
      }}
      aria-hidden
    >
      {logoSrc && failedSrc !== logoSrc ? (
        <img
          key={logoSrc}
          className="service-logo-image"
          src={logoSrc}
          alt=""
          width={size}
          height={size}
          loading={loading}
          decoding={decoding}
          draggable={false}
          onError={() => setFailedSrc(logoSrc)}
        />
      ) : brand.monogram === "📱" ? (
        <CategoryGlyph category="mobile_tariffs" />
      ) : (
        <span className="service-logo-monogram">{brand.monogram || serviceName?.slice(0, 1)}</span>
      )}
    </span>
  );
}
