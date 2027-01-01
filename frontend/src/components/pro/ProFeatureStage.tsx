import { useRef, type CSSProperties, type PointerEvent } from "react";
import { ProPhoneShell } from "./ProPhoneBackdrop";
import {
  AnalyticsScene,
  AutoRenewScene,
  FamiliesScene,
  MarketTopScene
} from "./ProScenes";

export interface ProSlideMeta {
  id: "top" | "autorenew" | "analytics" | "families";
  tabLabel: string;
  headline: string;
  description: string;
}

export const PRO_SLIDES: readonly ProSlideMeta[] = [
  {
    id: "top",
    tabLabel: "Топ",
    headline: "Выше всех в Маркете",
    description: "6 поднятий на 24 ч — при равной цене карточка встаёт первой."
  },
  {
    id: "autorenew",
    tabLabel: "24/7",
    headline: "Витрины не уходят в архив",
    description: "Автопродление объявлений ГБ и аккаунтов каждые 7 и 30 дней."
  },
  {
    id: "analytics",
    tabLabel: "Спрос",
    headline: "Видно спрос и медиану цен",
    description: "Просмотры объявлений и реальный диапазон цен в категории."
  },
  {
    id: "families",
    tabLabel: "Семьи",
    headline: "До 5 наборов одновременно",
    description: "И до 10 активных семей с приоритетом проверки годовых чеков."
  }
];

export function ProFeatureStage({
  activeIndex,
  onSelect
}: {
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  const dragStartX = useRef<number | null>(null);
  const activeSlide = PRO_SLIDES[activeIndex] ?? PRO_SLIDES[0];

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    dragStartX.current = e.clientX;
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (dragStartX.current === null) return;
    const delta = e.clientX - dragStartX.current;
    dragStartX.current = null;
    if (Math.abs(delta) < 36) return;
    if (delta < 0 && activeIndex < PRO_SLIDES.length - 1) {
      onSelect(activeIndex + 1);
    } else if (delta > 0 && activeIndex > 0) {
      onSelect(activeIndex - 1);
    }
  }

  return (
    <div className="sm-pro-stage-outer">
      <div className={`sm-pro-stage-spotlight is-${activeSlide.id}`} aria-hidden="true" />
      <ProPhoneShell>
        <div
          className="sm-pro-stage-frame"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          role="region"
          aria-label={`Превью функции: ${activeSlide.tabLabel}`}
        >
          <div
            className="sm-pro-stage-track"
            style={{ "--pro-active-idx": activeIndex } as CSSProperties}
          >
            <div className={`sm-pro-stage-panel${activeIndex === 0 ? " is-active" : ""}`}>
              <MarketTopScene active={activeIndex === 0} />
            </div>
            <div className={`sm-pro-stage-panel${activeIndex === 1 ? " is-active" : ""}`}>
              <AutoRenewScene active={activeIndex === 1} />
            </div>
            <div className={`sm-pro-stage-panel${activeIndex === 2 ? " is-active" : ""}`}>
              <AnalyticsScene active={activeIndex === 2} />
            </div>
            <div className={`sm-pro-stage-panel${activeIndex === 3 ? " is-active" : ""}`}>
              <FamiliesScene active={activeIndex === 3} />
            </div>
          </div>
        </div>
      </ProPhoneShell>
    </div>
  );
}
