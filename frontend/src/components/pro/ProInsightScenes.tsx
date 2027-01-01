import { useEffect, useRef, useState, type ReactNode } from "react";
import { BorderBeam } from "border-beam";
import { gsap } from "gsap";
import { BottomNav } from "../BottomNav";
import { ProductScopeSwitch } from "../layout";
import { SquareCatalogCardBody } from "../market/SquareCatalogCard";
import { PriceInsight } from "../marketplace/GigabytesListingForm";
import { SystemSymbol } from "../SystemSymbol";
import { CapacityDots } from "../ui";
import { ensureProMotion, prefersReducedMotion, PRO_EASE, SCENE_EXIT_RESET_MS } from "./proMotion";

const NOOP = () => undefined;

/** Shared SubsMarket green BorderBeam wrapper for featured PRO showcase cards. */
export function ProCardBeam({
  active,
  children
}: {
  active: boolean;
  children: ReactNode;
}) {
  return (
    <BorderBeam
      size="md"
      colorVariant="forest"
      staticColors
      strength={1}
      saturation={2.1}
      brightness={1.35}
      glowSize={1.55}
      duration={3.2}
      borderRadius={20}
      theme="dark"
      active={active}
      className="sm-pro-card-beam"
    >
      {children}
    </BorderBeam>
  );
}

/** Scene 3: Liquid spatial bar fill & smooth view counters + 10s green banner wave. */
export function AnalyticsScene({ active }: { active: boolean }) {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [gbViews, setGbViews] = useState(124);
  const [accViews, setAccViews] = useState(42);
  const [glowOn, setGlowOn] = useState(false);

  useEffect(() => {
    ensureProMotion();
    const scene = sceneRef.current;
    if (!scene) return;

    if (prefersReducedMotion()) {
      setGbViews(active ? 184 : 124);
      setAccViews(active ? 76 : 42);
      setGlowOn(active);
      return;
    }

    if (!active) {
      const resetTimer = window.setTimeout(() => {
        setGbViews(124);
        setAccViews(42);
        setGlowOn(false);
      }, SCENE_EXIT_RESET_MS);
      return () => window.clearTimeout(resetTimer);
    }

    const counters = { gb: 124, acc: 42 };
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
      tl.call(() => setGlowOn(false), undefined, 0)
        .to(
          counters,
          {
            gb: 184,
            acc: 76,
            duration: 1.45,
            ease: PRO_EASE.spatial,
            onUpdate: () => {
              setGbViews(Math.round(counters.gb));
              setAccViews(Math.round(counters.acc));
            }
          },
          0.35
        )
        .call(() => setGlowOn(true), undefined, 0.95)
        // Smooth unwind after 10s hold
        .call(() => setGlowOn(false), undefined, 12.1)
        .to(
          counters,
          {
            gb: 124,
            acc: 42,
            duration: 0.65,
            ease: PRO_EASE.spatial,
            onUpdate: () => {
              setGbViews(Math.round(counters.gb));
              setAccViews(Math.round(counters.acc));
            }
          },
          12.15
        );
    }, scene);

    return () => ctx.revert();
  }, [active]);

  return (
    <div ref={sceneRef} className="sm-pro-scene is-analytics" key="analytics">
      <div className="sm-pro-app-viewport my-screen">
        <div className="sm-pro-context-top" aria-hidden="true">
          <ProductScopeSwitch value="gigabytes" onChange={NOOP} />
        </div>

        <div className="sm-market-family-list sm-catalog-square-grid sm-pro-real-grid">
          <div className="my-expandable-card sm-sq-my">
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
                  <span className="sm-sq-views" aria-label={`Просмотры: ${gbViews}`}>
                    <SystemSymbol name="eye" size={12} />
                    <span>{gbViews}</span>
                  </span>
                }
              />
            </ProCardBeam>
          </div>

          <div className="my-expandable-card sm-sq-my">
            <SquareCatalogCardBody
              serviceSlug="youtube-premium"
              serviceName="YouTube Premium"
              title={
                <>
                  YouTube Premium <span className="sm-title-period">1 мес.</span>
                </>
              }
              subtitle="На действующий аккаунт"
              price={2990}
              unit="за месяц"
              owner={{ avatar_name: "Айдар С." }}
              isOwner
              ownerLabel="Вы"
              rightFoot={
                <span className="sm-sq-views" aria-label={`Просмотры: ${accViews}`}>
                  <SystemSymbol name="eye" size={12} />
                  <span>{accViews}</span>
                </span>
              }
            />
          </div>
        </div>

        <div className="create-screen sm-pro-gb-insight-screen">
          <div className="gb-form sm-pro-gb-insight-form">
            <div className="gb-amount-block">
              <label className="create-amount">
                <span className="create-amount-label">Цена за 1 ГБ, ₸</span>
                <span className="create-amount-value">
                  <span>75</span>
                  <span className="create-amount-currency" aria-hidden="true">
                    ₸
                  </span>
                </span>
              </label>
              <PriceInsight
                insight={{
                  operator_slug: "tele2",
                  sample_size: 12,
                  typical_min_price_per_gb_kzt: 65,
                  typical_max_price_per_gb_kzt: 85,
                  median_price_per_gb_kzt: 75
                }}
                price={75}
              />
            </div>
          </div>
        </div>
        <div className="sm-pro-context-bottom" aria-hidden="true">
          <BottomNav active="mine" badges={{ requests: 1 }} onChange={NOOP} />
        </div>
      </div>
    </div>
  );
}

/** Scene 4: Tight M3 Expressive spatial emphasis ("Семьи 8") & smooth unwind. */
export function FamiliesScene({ active }: { active: boolean }) {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [activeCount, setActiveCount] = useState(5);
  const [glowOn, setGlowOn] = useState(false);

  useEffect(() => {
    ensureProMotion();
    const scene = sceneRef.current;
    if (!scene) return;

    if (prefersReducedMotion()) {
      setActiveCount(active ? 8 : 5);
      setGlowOn(active);
      return;
    }

    if (!active) {
      const resetTimer = window.setTimeout(() => {
        gsap.killTweensOf(".sm-pro-fam-card");
        gsap.set(".sm-pro-fam-card", { clearProps: "transform" });
        setActiveCount(5);
        setGlowOn(false);
      }, SCENE_EXIT_RESET_MS);
      return () => window.clearTimeout(resetTimer);
    }

    const counter = { count: 5 };
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.6 });
      tl.call(() => setGlowOn(false), undefined, 0)
        .to(
          ".sm-pro-fam-card:first-child",
          { scale: 1.024, y: -3, duration: 0.44, ease: PRO_EASE.lift },
          0.55
        )
        .to(
          ".sm-pro-fam-card:first-child",
          { scale: 1, y: 0, duration: 0.54, ease: PRO_EASE.pop },
          1.02
        )
        .to(
          counter,
          {
            count: 8,
            duration: 1.05,
            ease: PRO_EASE.spatial,
            onUpdate: () => setActiveCount(Math.round(counter.count))
          },
          0.35
        )
        .call(() => setGlowOn(true), undefined, 0.85)
        // Smooth unwind after 10s hold
        .call(() => setGlowOn(false), undefined, 11.7)
        .to(
          ".sm-pro-fam-card:first-child",
          { scale: 0.985, duration: 0.42, ease: PRO_EASE.spatial },
          11.8
        )
        .to(
          ".sm-pro-fam-card:first-child",
          { scale: 1, duration: 0.48, ease: PRO_EASE.spatial },
          12.22
        )
        .to(
          counter,
          {
            count: 5,
            duration: 0.55,
            ease: PRO_EASE.spatial,
            onUpdate: () => setActiveCount(Math.round(counter.count))
          },
          11.8
        );
    }, scene);

    return () => ctx.revert();
  }, [active]);

  return (
    <div ref={sceneRef} className="sm-pro-scene is-families" key="families">
      <div className="sm-pro-app-viewport my-screen">
        <div className="sm-pro-context-top" aria-hidden="true">
          <ProductScopeSwitch value="families" onChange={NOOP} />
        </div>

        <div className="my-family-filter-row">
          <div className="my-family-section-heading">
            <h2 className="my-family-section-title">Семьи</h2>
            <span className="my-family-section-count">{activeCount}</span>
          </div>
          <div className="my-family-filter-chips-swap">
            <span className="sm-market-filter-chip">
              <SystemSymbol name="sort" size={14} />
              <span>Все</span>
            </span>
            <span className="sm-market-filter-chip is-active">
              <SystemSymbol name="person.2.badge.plus" size={14} />
              <span>Организую</span>
            </span>
          </div>
        </div>

        <div className="sm-market-family-list sm-catalog-square-grid sm-pro-real-grid">
          <div className="my-family-preview sm-pro-fam-card">
            <div className="sm-sq-card">
              <ProCardBeam active={glowOn}>
                <SquareCatalogCardBody
                  serviceSlug="youtube-premium"
                  serviceName="YouTube Premium"
                  familyType="subscription"
                  title="YouTube Premium"
                  subtitle="Списание 15 числа"
                  price={650}
                  unit="в месяц"
                  owner={{ avatar_name: "Айдар С." }}
                  isOwner
                  ownerLabel="Вы"
                  isPro
                  rightFoot={<CapacityDots total={5} free={2} />}
                />
              </ProCardBeam>
            </div>
          </div>

          <div className="my-family-preview sm-pro-fam-card">
            <div className="sm-sq-card">
              <SquareCatalogCardBody
                serviceSlug="tele2-family-tariff"
                serviceName="Tele2"
                familyType="tariff"
                title="Выгоднее вместе 4"
                subtitle="Списание 20 числа"
                price={3000}
                unit="в месяц"
                owner={{ avatar_name: "Айдар С." }}
                isOwner
                ownerLabel="Вы"
                isPro
                rightFoot={<CapacityDots total={4} free={1} />}
              />
            </div>
          </div>

          <div className="my-family-preview sm-pro-fam-card">
            <div className="sm-sq-card">
              <SquareCatalogCardBody
                serviceSlug="spotify"
                serviceName="Spotify"
                familyType="subscription"
                title="Spotify"
                subtitle="Списание 1 числа"
                price={700}
                unit="в месяц"
                owner={{ avatar_name: "Айдар С." }}
                isOwner
                ownerLabel="Вы"
                isPro
                rightFoot={<CapacityDots total={6} free={3} />}
              />
            </div>
          </div>

          <div className="my-family-preview sm-pro-fam-card">
            <div className="sm-sq-card">
              <SquareCatalogCardBody
                serviceSlug="netflix"
                serviceName="Netflix"
                familyType="subscription"
                title="Netflix"
                subtitle="До 14.08.2027"
                price={1300}
                unit="в год"
                owner={{ avatar_name: "Айдар С." }}
                isOwner
                ownerLabel="Вы"
                isPro
                rightFoot={<CapacityDots total={4} free={2} />}
              />
            </div>
          </div>
        </div>
        <div className="sm-pro-context-bottom" aria-hidden="true">
          <BottomNav active="mine" badges={{ requests: 1 }} onChange={NOOP} />
        </div>
      </div>
    </div>
  );
}
