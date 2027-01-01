import type { ReactNode } from "react";
import iphone18ProImg from "../../assets/iphone-18-pro.webp";
import { SystemSymbol } from "../SystemSymbol";

/** Real Space Black Titanium iPhone 18 Pro hardware mockup + Telegram Mini App sheet framing live app demo. */
export function ProPhoneShell({ children }: { children: ReactNode }) {
  return (
    <div className="sm-pro-phone-bg">
      <div className="sm-pro-phone-shell">
        <img
          className="sm-pro-phone-mockup-img"
          src={iphone18ProImg}
          alt=""
          aria-hidden="true"
        />

        <div className="sm-pro-phone-screen">
          <div className="sm-pro-phone-status" aria-hidden="true">
            <span className="sm-pro-phone-time">9:41</span>
            <span className="sm-pro-phone-island" />
            <span className="sm-pro-phone-indicators">
              <svg viewBox="0 0 18 12" width="16" height="11" fill="currentColor">
                <rect x="0.5" y="7.5" width="3" height="4" rx="1" />
                <rect x="5" y="5.5" width="3" height="6" rx="1" />
                <rect x="9.5" y="3" width="3" height="8.5" rx="1" />
                <rect x="14" y="0.5" width="3" height="11" rx="1" opacity="0.35" />
              </svg>
              <svg viewBox="0 0 16 12" width="14" height="11" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
                <path d="M1.8 4.2a9.6 9.6 0 0 1 12.4 0" />
                <path d="M4.3 6.9a6 6 0 0 1 7.4 0" />
                <path d="M6.9 9.6a2.4 2.4 0 0 1 2.2 0" />
              </svg>
              <svg viewBox="0 0 27 13" width="24" height="11.5" fill="none">
                <rect x="0.75" y="1" width="22.5" height="11" rx="3.2" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
                <rect x="2.4" y="2.6" width="19.2" height="7.8" rx="1.8" fill="currentColor" />
                <path d="M24.6 4.5a2 2 0 0 1 1.4 2 2 2 0 0 1-1.4 2Z" fill="currentColor" fillOpacity="0.48" />
              </svg>
            </span>
          </div>

          <div className="sm-pro-phone-tma-sheet">
            <div className="sm-pro-phone-tma-bar" aria-hidden="true">
              <span className="sm-pro-phone-tma-pill">Закрыть</span>
              <span className="sm-pro-phone-tma-title">
                <strong>SubsMarket</strong>
                <small>мини-приложение</small>
              </span>
              <span className="sm-pro-phone-tma-pill is-menu">
                <SystemSymbol name="chevron.down" size={11} />
                <SystemSymbol name="ellipsis" size={12} />
              </span>
            </div>

            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
