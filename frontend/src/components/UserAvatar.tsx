import { useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import type { ListingPresence } from "./ListingAuthor";
import { getAvatarAnimalIcon, getAvatarBackground } from "./avatarCatalog";

/** Детерминированный фон аватара (сохранено имя экспорта для обратной совместимости) */
export function getAvatarGradient(name: string): string {
  return getAvatarBackground(name);
}

export type UserAvatarProps = {
  name: string;
  photoUrl?: string | null;
  size?: number;
  className?: string;
  presence?: ListingPresence;
};

export function UserAvatar({
  name,
  photoUrl,
  size = 24,
  className = "",
  presence
}: UserAvatarProps) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);

  const background = useMemo(() => getAvatarBackground(name), [name]);
  const animalIcon = useMemo(() => getAvatarAnimalIcon(name), [name]);

  const hasPhoto = Boolean(photoUrl && failedPhoto !== photoUrl);
  const iconSize = Math.max(13, Math.round(size * 0.68));

  return (
    <span
      aria-hidden
      className={`sm-market-family-owner-avatar sm-user-avatar-mesh ${className}`.trim()}
      style={{
        width: size,
        height: size,
        flex: `0 0 ${size}px`,
        background: hasPhoto ? "var(--app-secondary-bg)" : background
      }}
    >
      {hasPhoto ? (
        <img
          alt=""
          src={photoUrl!}
          onError={() => setFailedPhoto(photoUrl!)}
          style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
        />
      ) : (
        <Icon
          icon={animalIcon}
          width={iconSize}
          height={iconSize}
          style={{ display: "block", pointerEvents: "none" }}
        />
      )}
      {presence ? (
        <span
          aria-hidden
          className={`sm-market-owner-presence is-${presence}`}
          title={presence === "online" ? "Онлайн" : "Оффлайн"}
        />
      ) : null}
    </span>
  );
}
