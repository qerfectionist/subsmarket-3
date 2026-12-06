import { useState } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramSelection } from "../../telegram";
import type { ProfileTrack } from "../../types";

/**
 * Compact owner-only summary strip for Seller and Family Organizer progress.
 * Stays collapsed (~56px) by default so ProfileOffersList remains visible above the fold.
 */
export function ProfilePersonalTracks({ tracks }: { tracks: ProfileTrack[] }) {
  const [openKey, setOpenKey] = useState<ProfileTrack["key"] | null>(null);
  if (tracks.length === 0) return null;

  const activeTrack = tracks.find((item) => item.key === openKey) ?? null;
  const pct = activeTrack
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round((activeTrack.progress_current / activeTrack.progress_target) * 100)
        )
      )
    : 0;

  return (
    <section
      className="sm-profile-tracks"
      data-testid="profile-personal-tracks"
      aria-label="Ваша статистика"
    >
      <div className="sm-profile-tracks-strip">
        {tracks.map((track) => {
          const isOpen = openKey === track.key;
          return (
            <button
              key={track.key}
              type="button"
              className={`sm-profile-track-pill${isOpen ? " is-open" : ""}`}
              data-testid={`profile-track-pill-${track.key}`}
              aria-expanded={isOpen}
              onClick={() => {
                triggerTelegramSelection();
                setOpenKey((prev) => (prev === track.key ? null : track.key));
              }}
            >
              <div className="sm-profile-track-head">
                <span className="sm-profile-track-title">{track.title}</span>
                <span className="sm-profile-track-lv">Ур. {track.level}</span>
              </div>
              <div className="sm-profile-track-sub">
                <span>{track.status_label}</span>
                <SystemSymbol
                  name="chevron.down"
                  size={12}
                  className={isOpen ? "is-rotated" : undefined}
                />
              </div>
            </button>
          );
        })}
      </div>

      <div
        className={`sm-profile-track-fold${activeTrack ? " is-open" : ""}`}
        aria-hidden={!activeTrack}
        inert={!activeTrack}
      >
        <div className="sm-profile-track-fold-clip">
          {activeTrack ? (
            <div className="sm-profile-track-drawer" data-testid="profile-track-drawer">
              <div className="sm-profile-track-drawer-head">
                <strong>
                  {activeTrack.title}, уровень {activeTrack.level} из {activeTrack.max_level}
                </strong>
                <span>Видно только вам</span>
              </div>
              <div className="sm-profile-merit-bar" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </div>
              <div className="sm-profile-track-rows">
                {(activeTrack.rows ?? []).map((row) => (
                  <div key={row.label} className="sm-profile-track-row">
                    <span>{row.label}</span>
                    <span>{row.value}</span>
                  </div>
                ))}
              </div>
              <p className="sm-profile-track-next">{activeTrack.next_hint}</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
