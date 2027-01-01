import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { BottomNav } from "../BottomNav";
import { Ios27CategoryMenu } from "../Ios27CategoryMenu";
import { ProductScopeSwitch } from "../layout";
import { SquareCatalogCardBody } from "../market/SquareCatalogCard";
import {
  FamilyReliableBadge,
  FastReplyBadge,
  RecommendedBadge,
  SquareBadgeStack
} from "../marketplace/SellerTierBadge";
import { SystemSymbol } from "../SystemSymbol";
import { ensureProMotion, prefersReducedMotion, PRO_EASE, SCENE_EXIT_RESET_MS } from "./proMotion";
import { AnalyticsScene, FamiliesScene, ProCardBeam } from "./ProInsightScenes";

const NOOP = () => undefined;

export { AnalyticsScene, FamiliesScene };

/** Scene 1: Curved Apple/M3 spatial overtake (#3 -> #1) with 120Hz springs & 10s green banner wave. */
export function MarketTopScene({ active }: { active: boolean }) {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const card1Ref = useRef<HTMLDivElement | null>(null);
  const card2Ref = useRef<HTMLDivElement | null>(null);
  const card3Ref = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const [glowOn, setGlowOn] = useState(false);

  useEffect(() => {
    ensureProMotion();
    const scene = sceneRef.current;
    const grid = gridRef.current;
    const c1 = card1Ref.current;
    const c2 = card2Ref.current;
    const c3 = card3Ref.current;
    const badge = badgeRef.current;
    if (!scene || !grid || !c1 || !c2 || !c3 || !badge) return;

    if (prefersReducedMotion()) {
      gsap.set(badge, { autoAlpha: active ? 1 : 0, scale: 1 });
      setGlowOn(active);
      return;
    }

    if (!active) {
      // Hold visual pose during 620ms carousel slide-out, then reset silently offscreen
      const resetTimer = window.setTimeout(() => {
        gsap.killTweensOf([c1, c2, c3, badge]);
        gsap.set([c1, c2, c3], { clearProps: "transform,opacity,zIndex,boxShadow" });
        gsap.set([
          c1.querySelector(".sm-family-expandable-header"),
          c2.querySelector(".sm-family-expandable-header")
        ], { clearProps: "opacity" });
        gsap.set(badge, { autoAlpha: 0, scale: 0.86, y: 4 });
        setGlowOn(false);
      }, SCENE_EXIT_RESET_MS);
      return () => window.clearTimeout(resetTimer);
    }

    let ctx: gsap.Context | null = null;
    let prevWidth = 0;

    const buildTimeline = () => {
      if (grid.clientWidth === prevWidth && ctx) return;
      prevWidth = grid.clientWidth;
      ctx?.revert();
      gsap.set([c1, c2, c3], {
        clearProps: "transform,opacity,zIndex,boxShadow",
        force3D: true
      });

      ctx = gsap.context(() => {
        const dx2 = c2.offsetLeft - c1.offsetLeft;
        const dx3 = c3.offsetLeft - c2.offsetLeft;
        const dy3 = c3.offsetTop - c1.offsetTop;

        gsap.set(badge, {
          autoAlpha: 0,
          scale: 0.86,
          y: 4,
          transformOrigin: "left center",
          force3D: true
        });
        gsap.set(c3, { zIndex: 3, boxShadow: "none" });

        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.55 });

        // 1. Tactile micro-press anticipation -> 2. Lift + gentle tilt -> 3. Curved spatial overtake
        tl.call(() => setGlowOn(false), undefined, 0)
          .to(c3, { scale: 0.984, duration: 0.16, ease: "power2.in" }, 0.45)
          .to(
            c3,
            {
              scale: 1.042,
              rotation: -1.35,
              x: -8,
              zIndex: 6,
              boxShadow: "0 26px 52px rgba(0, 0, 0, 0.66)",
              duration: 0.44,
              ease: PRO_EASE.lift
            },
            0.61
          )
          .to(
            c3,
            {
              y: -dy3,
              x: 0,
              rotation: 0,
              duration: 1.38,
              ease: PRO_EASE.spatial
            },
            0.79
          )
          // Overlapping cause -> effect: displaced neighbors step into Z-depth behind leader without turning translucent
          .to(
            c1,
            {
              x: dx2,
              scale: 0.962,
              duration: 1.34,
              ease: PRO_EASE.spatial
            },
            0.87
          )
          .to(
            c1.querySelector(".sm-family-expandable-header"),
            { opacity: 0.72, duration: 1.34, ease: PRO_EASE.effect },
            0.87
          )
          .to(
            c2,
            {
              x: dx3,
              y: dy3,
              scale: 0.956,
              duration: 1.38,
              ease: PRO_EASE.spatial
            },
            0.93
          )
          .to(
            c2.querySelector(".sm-family-expandable-header"),
            { opacity: 0.62, duration: 1.38, ease: PRO_EASE.effect },
            0.93
          )
          // Tactile Apple settle + follow-through badge pop riding card momentum
          .to(
            c3,
            {
              scale: 1,
              boxShadow: "0 12px 28px rgba(0, 0, 0, 0.46)",
              duration: 0.56,
              ease: PRO_EASE.pop
            },
            2.05
          )
          .to(
            [c1, c2],
            { scale: 0.992, duration: 0.72, ease: PRO_EASE.spatial },
            2.17
          )
          .to(
            [
              c1.querySelector(".sm-family-expandable-header"),
              c2.querySelector(".sm-family-expandable-header")
            ],
            { opacity: 0.9, duration: 0.72, ease: PRO_EASE.effect },
            2.17
          )
          .to(
            badge,
            { autoAlpha: 1, scale: 1, y: 0, duration: 0.52, ease: PRO_EASE.pop },
            2.07
          )
          // Green Home-banner glow runs organically for full 10s hold (2.18 -> 12.6)
          .call(() => setGlowOn(true), undefined, 2.18)
          .call(() => setGlowOn(false), undefined, 12.6)
          .to(
            badge,
            { autoAlpha: 0, scale: 0.88, y: 3, duration: 0.34, ease: PRO_EASE.effect },
            12.64
          )
          // Seamless pendulum return along soft opposite arc (no harsh teleport)
          .to(
            c3,
            {
              scale: 1.022,
              rotation: 0.9,
              x: -6,
              duration: 0.34,
              ease: PRO_EASE.lift
            },
            12.82
          )
          .to(
            c3,
            {
              y: 0,
              x: 0,
              rotation: 0,
              scale: 1,
              boxShadow: "none",
              duration: 1.15,
              ease: PRO_EASE.spatial
            },
            13.0
          )
          .to(
            [c1, c2],
            {
              x: 0,
              y: 0,
              scale: 1,
              duration: 1.15,
              ease: PRO_EASE.spatial
            },
            13.06
          )
          .to(
            [
              c1.querySelector(".sm-family-expandable-header"),
              c2.querySelector(".sm-family-expandable-header")
            ],
            { opacity: 1, duration: 1.15, ease: PRO_EASE.effect },
            13.06
          )
          .set(c3, { zIndex: 3 });
      }, scene);
    };

    buildTimeline();
    const ro = new ResizeObserver(() => buildTimeline());
    ro.observe(grid);

    return () => {
      ro.disconnect();
      ctx?.revert();
    };
  }, [active]);

  return (
    <div ref={sceneRef} className="sm-pro-scene is-top" key="top">
      <div className="sm-pro-app-viewport">
        <div className="sm-pro-context-top is-bento-peek" aria-hidden="true">
          <Ios27CategoryMenu
            onOpenFamilyCatalog={NOOP}
            onOpenGigabytes={NOOP}
            onOpenAccounts={NOOP}
          />
        </div>

        <div className="sm-market-section-heading">
          <div className="sm-market-section-heading-copy">
            <h2>Популярное сейчас</h2>
          </div>
          <div className="sm-market-filter-actions">
            <span className="sm-market-filter-chip">
              <SystemSymbol name="sort" size={14} />
              <span>Все</span>
            </span>
          </div>
        </div>

        <div ref={gridRef} className="sm-market-family-list sm-catalog-square-grid sm-pro-real-grid">
          <div
            ref={card1Ref}
            className="sm-listing my-expandable-card sm-family-expandable-card sm-sq-family"
          >
            <div className="sm-family-expandable-header">
              <SquareCatalogCardBody
                serviceSlug="altel-family-tariff"
                serviceName="Altel"
                familyType="tariff"
                title="Altel"
                subtitle="Гигабайты"
                price={75}
                unit="за 1 ГБ"
                isPro
                owner={{ avatar_name: "Ерлан К." }}
                verifiedLabel="Проверенный продавец"
                meritBadge={
                  <SquareBadgeStack
                    badges={[]}
                    iconBadge={
                      <>
                        <FamilyReliableBadge iconOnly label="Проверенный продавец" />
                        <FastReplyBadge iconOnly />
                      </>
                    }
                  />
                }
                rightFoot="до 30 ГБ"
              />
            </div>
          </div>

          <div
            ref={card2Ref}
            className="sm-listing my-expandable-card sm-family-expandable-card sm-sq-family"
          >
            <div className="sm-family-expandable-header">
              <SquareCatalogCardBody
                serviceSlug="beeline-family-tariff"
                serviceName="Beeline"
                familyType="tariff"
                title="Beeline"
                subtitle="Гигабайты"
                price={75}
                unit="за 1 ГБ"
                owner={{ avatar_name: "Алия М." }}
                rightFoot="до 50 ГБ"
              />
            </div>
          </div>

          <div
            ref={card3Ref}
            className="sm-listing my-expandable-card sm-family-expandable-card sm-sq-family"
          >
            <ProCardBeam active={glowOn}>
              <div className="sm-family-expandable-header">
                <SquareCatalogCardBody
                  serviceSlug="tele2-family-tariff"
                  serviceName="Tele2"
                  familyType="tariff"
                  title="Tele2"
                  subtitle="Гигабайты"
                  price={75}
                  unit="за 1 ГБ"
                  isPro
                  owner={{ avatar_name: "Айдар С." }}
                  verifiedLabel="Проверенный продавец"
                  meritBadge={
                    <SquareBadgeStack
                      badges={[
                        <span ref={badgeRef} className="sm-pro-badge-slot" key="recommended">
                          <RecommendedBadge />
                        </span>
                      ]}
                      iconBadge={
                        <>
                          <FamilyReliableBadge iconOnly label="Проверенный продавец" />
                          <FastReplyBadge iconOnly />
                        </>
                      }
                    />
                  }
                  rightFoot="до 40 ГБ"
                />
              </div>
            </ProCardBeam>
          </div>

          <div className="sm-listing my-expandable-card sm-family-expandable-card sm-sq-family">
            <div className="sm-family-expandable-header">
              <SquareCatalogCardBody
                serviceSlug="activ-family-tariff"
                serviceName="activ"
                familyType="tariff"
                title="activ"
                subtitle="Гигабайты"
                price={80}
                unit="за 1 ГБ"
                owner={{ avatar_name: "Даулет Б." }}
                rightFoot="до 25 ГБ"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Scene 2: Real «Мои» cards — M3 spatial lift on PRO renewal & critically-damped recede on expiry. */
export function AutoRenewScene({ active }: { active: boolean }) {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const proCardRef = useRef<HTMLDivElement | null>(null);
  const regularCardRef = useRef<HTMLDivElement | null>(null);
  const [expired, setExpired] = useState(false);
  const [glowOn, setGlowOn] = useState(false);

  useEffect(() => {
    ensureProMotion();
    const scene = sceneRef.current;
    const proCard = proCardRef.current;
    const regCard = regularCardRef.current;
    if (!scene || !proCard || !regCard) return;

    if (prefersReducedMotion()) {
      setExpired(active);
      setGlowOn(active);
      return;
    }

    if (!active) {
      const resetTimer = window.setTimeout(() => {
        gsap.killTweensOf([proCard, regCard, ...regCard.querySelectorAll(".sm-sq-main, .sm-sq-owner")]);
        gsap.set([proCard, regCard], { clearProps: "transform" });
        gsap.set(regCard.querySelectorAll(".sm-sq-main, .sm-sq-owner"), { clearProps: "opacity" });
        setExpired(false);
        setGlowOn(false);
      }, SCENE_EXIT_RESET_MS);
      return () => window.clearTimeout(resetTimer);
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.65 });
      tl.call(() => {
        setExpired(false);
        setGlowOn(false);
      }, undefined, 0)
        .to(regCard, { scale: 1, duration: 0.55, ease: PRO_EASE.spatial }, 0)
        .to(
          regCard.querySelectorAll(".sm-sq-main, .sm-sq-owner"),
          { opacity: 1, duration: 0.55, ease: PRO_EASE.effect },
          0
        )
        .to(proCard, { scale: 1.024, y: -3, duration: 0.46, ease: PRO_EASE.lift }, 0.95)
        .to(proCard, { scale: 1, y: 0, duration: 0.58, ease: PRO_EASE.pop }, 1.44)
        .call(() => setGlowOn(true), undefined, 1.05)
        .call(() => setExpired(true), undefined, 1.48)
        .to(regCard, { scale: 0.972, duration: 0.72, ease: PRO_EASE.spatial }, 1.48)
        .to(
          regCard.querySelectorAll(".sm-sq-main, .sm-sq-owner"),
          { opacity: 0.58, duration: 0.68, ease: PRO_EASE.effect },
          1.48
        )
        // Smooth restore after 10s hold
        .call(() => setGlowOn(false), undefined, 12.2)
        .to(regCard, { scale: 1, duration: 0.72, ease: PRO_EASE.spatial }, 12.3)
        .to(
          regCard.querySelectorAll(".sm-sq-main, .sm-sq-owner"),
          { opacity: 1, duration: 0.65, ease: PRO_EASE.effect },
          12.3
        )
        .call(() => setExpired(false), undefined, 12.55);
    }, scene);

    return () => ctx.revert();
  }, [active]);

  return (
    <div ref={sceneRef} className="sm-pro-scene is-autorenew" key="autorenew">
      <div className="sm-pro-app-viewport my-screen">
        <div className="sm-pro-context-top" aria-hidden="true">
          <ProductScopeSwitch value="gigabytes" onChange={NOOP} />
        </div>

        <div className="my-family-filter-row my-generic-section-heading">
          <div className="my-family-section-heading">
            <h2 className="my-family-section-title">Гигабайты</h2>
            <span className="my-family-section-count">2</span>
          </div>
          <div className="my-gigabytes-filter-chips">
            <span className="sm-market-filter-chip">
              <SystemSymbol name="sort" size={14} />
              <span>Все</span>
            </span>
          </div>
        </div>

        <div className="sm-market-family-list sm-catalog-square-grid sm-pro-real-grid">
          <div ref={proCardRef} className="my-expandable-card sm-sq-my">
            <ProCardBeam active={glowOn}>
              <SquareCatalogCardBody
                serviceSlug="tele2-family-tariff"
                serviceName="Tele2"
                title="Tele2"
                subtitle="до 40 ГБ"
                price={75}
                unit="за 1 ГБ"
                owner={{ avatar_name: "Айдар С." }}
                isOwner
                ownerLabel="Вы"
                rightFoot={
                  <span className="sm-sq-views" aria-label="Просмотры: 142">
                    <SystemSymbol name="eye" size={12} />
                    <span>142</span>
                  </span>
                }
              />
            </ProCardBeam>
          </div>

          <div
            ref={regularCardRef}
            className={`my-expandable-card sm-sq-my${expired ? " is-closing" : ""}`}
          >
            <SquareCatalogCardBody
              serviceSlug="beeline-family-tariff"
              serviceName="Beeline"
              title="Beeline"
              subtitle="до 30 ГБ"
              price={80}
              unit="за 1 ГБ"
              owner={{ avatar_name: "Айдар С." }}
              isOwner
              ownerLabel="Вы"
              rightFoot={
                expired ? (
                  "Срок истёк"
                ) : (
                  <span className="sm-sq-views" aria-label="Просмотры: 68">
                    <SystemSymbol name="eye" size={12} />
                    <span>68</span>
                  </span>
                )
              }
            />
          </div>
        </div>

        <div className="sm-pro-context-bottom" aria-hidden="true">
          <BottomNav active="mine" badges={{ requests: 1 }} onChange={NOOP} />
        </div>
      </div>
    </div>
  );
}
