import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { gsap } from "gsap";
import { PRO_SLIDES, ProFeatureStage } from "../components/pro/ProFeatureStage";
import { ensureProMotion, prefersReducedMotion, PRO_EASE } from "../components/pro/proMotion";
import { SystemSymbol } from "../components/SystemSymbol";
import { useToast } from "../components/ui";
import { useTelegramBackButton } from "../hooks/useTelegramAppEffects";
import { triggerTelegramImpact, triggerTelegramSelection } from "../telegram";
import "../styles/screens-pro.css";
import "../styles/screens-pro-stage.css";

const AUTO_ADVANCE_MS = 4800;
const MANUAL_PAUSE_RESUME_MS = 10000;

export function ProScreen({ onBack }: { onBack: () => void }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const prevIdxRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const { toast } = useToast();
  const activeSlide = PRO_SLIDES[activeIndex] ?? PRO_SLIDES[0];

  useTelegramBackButton(true, () => {
    if (showInfo) {
      setShowInfo(false);
      return;
    }
    onBack();
  });

  // Apple App Store style tight staggered entrance on initial screen open
  useEffect(() => {
    ensureProMotion();
    const screen = screenRef.current;
    if (!screen || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".sm-pro-enter",
        { y: 14, scale: 0.975, force3D: true },
        { y: 0, scale: 1, duration: 0.54, stagger: 0.055, ease: PRO_EASE.spatial }
      );
      gsap.fromTo(
        ".sm-pro-enter",
        { opacity: 0 },
        { opacity: 1, duration: 0.42, stagger: 0.055, ease: PRO_EASE.effect }
      );
    }, screen);

    return () => ctx.revert();
  }, []);

  // Directional spatial glide + critically-damped fade runs pre-paint to prevent 1-frame flash
  useLayoutEffect(() => {
    const hero = heroRef.current;
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIndex;
    if (!hero || prevIdx === activeIndex || prefersReducedMotion()) return;

    const dir = activeIndex > prevIdx ? 1 : -1;
    gsap.killTweensOf(hero);
    gsap.fromTo(
      hero,
      { x: dir * 12, opacity: 0.12, force3D: true },
      { x: 0, opacity: 1, duration: 0.48, ease: PRO_EASE.spatial }
    );
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (manualPaused || showInfo) return;
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % PRO_SLIDES.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [manualPaused, showInfo]);

  function handleClose() {
    triggerTelegramImpact("light");
    onBack();
  }

  function handleSelectSlide(index: number) {
    setManualPaused(true);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setManualPaused(false);
    }, MANUAL_PAUSE_RESUME_MS);
    if (index === activeIndex) return;
    triggerTelegramSelection();
    setActiveIndex(index);
  }

  function handleConnect() {
    triggerTelegramImpact("medium");
    toast.info({
      title: "SubsMarket PRO откроется после бета-теста",
      description: "Доступ на 30 дней за 990 ₸ — сейчас все базовые функции открыты бесплатно."
    });
  }

  return (
    <div ref={screenRef} className="sm-pro-screen" data-pro-bg="horizon" data-testid="pro-screen">
      <div className="sm-pro-bg-layer" aria-hidden="true">
        <span className="sm-pro-horizon-wave-a" />
        <span className="sm-pro-horizon-wave-b" />
        <span className="sm-pro-horizon-plume" />
        <span className="sm-pro-bg-vignette" />
      </div>
      <div className="sm-pro-bg-grain" aria-hidden="true" />
      <header className="sm-pro-top-bar">
        <div className="sm-pro-brand">
          <span className="sm-pro-brand-name">SubsMarket</span>
          <span className="sm-pro-brand-pill">
            <span className="sm-pro-glass-beam is-subtle" aria-hidden="true" />
            <span className="sm-pro-brand-pill-text">PRO</span>
          </span>
        </div>
        <button
          type="button"
          className="sm-pro-close"
          aria-label="Закрыть"
          onClick={handleClose}
        >
          <SystemSymbol name="xmark" size={14} />
        </button>
      </header>

      <div ref={heroRef} className="sm-pro-hero-copy sm-pro-enter">
        <h1 className="sm-pro-heading">{activeSlide.headline}</h1>
        <p className="sm-pro-desc">{activeSlide.description}</p>
      </div>

      <main className="sm-pro-showcase">
        <div className="sm-pro-stage-enter sm-pro-enter">
          <ProFeatureStage activeIndex={activeIndex} onSelect={handleSelectSlide} />
        </div>

        <div
          className="sm-pro-switcher sm-pro-enter"
          role="tablist"
          aria-label="Возможности SubsMarket PRO"
          style={{ "--pro-active-idx": activeIndex } as CSSProperties}
        >
          <span className="sm-pro-switcher-glider" aria-hidden="true" />
          {PRO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              className={`sm-pro-tab${idx === activeIndex ? " is-active" : ""}`}
              onClick={() => handleSelectSlide(idx)}
            >
              <span>{slide.tabLabel}</span>
            </button>
          ))}
        </div>
      </main>

      <footer className="sm-pro-checkout sm-pro-enter">
        <div className="sm-pro-price-row">
          <strong className="sm-pro-price-val">990 ₸</strong>
          <span className="sm-pro-price-term">за 30 дней, без автосписаний</span>
        </div>

        <div className="sm-pro-cta-wrap">
          <span className="sm-pro-cta-aura" aria-hidden="true" />
          <button
            type="button"
            className="sm-pro-cta"
            data-testid="pro-connect-cta"
            onClick={handleConnect}
          >
            <span className="sm-pro-glass-beam" aria-hidden="true" />
            <span className="sm-pro-cta-liquid" aria-hidden="true" />
            <span className="sm-pro-cta-label">Подключить PRO</span>
            <span className="sm-pro-cta-glass-tag">990 ₸</span>
          </button>
        </div>

        <button
          type="button"
          className="sm-pro-terms"
          onClick={() => {
            triggerTelegramSelection();
            setShowInfo(true);
          }}
        >
          Если не продлить — условия доступа
        </button>
      </footer>

      {showInfo ? (
        <div
          className="sm-pro-info-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowInfo(false)}
        >
          <div className="sm-pro-info-sheet" onClick={(e) => e.stopPropagation()}>
            <strong>Честные условия SubsMarket PRO</strong>
            <p>
              Автоматических списаний нет — за 3 дня до окончания срока бот напомнит о продлении
              вручную. Если не продлить PRO, все заполненные семьи, текущие заявки и ваш рейтинг
              полностью сохраняются: просто отключится автопродление, сгорят оставшиеся поднятия и
              вернётся базовый лимит (1 открытый набор, до 5 семей).
            </p>
            <button
              type="button"
              className="sm-pro-info-ok"
              onClick={() => setShowInfo(false)}
            >
              Понятно
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
