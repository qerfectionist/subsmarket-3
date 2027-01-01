import { useEffect, useRef, useState } from "react";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { HeaderButton, HeaderFilterButton, ScreenHeader, type HeaderFilterGroup } from "../ScreenHeader";
import { MarketSearchField } from "./MarketSearchField";

/** The top of every catalog: title, search that unfolds under it, filter and an optional note. */
export function CatalogHeader({
  title,
  count,
  onBack,
  search,
  filterGroups,
  filterTestId,
  note
}: {
  title: string;
  count?: number;
  onBack?: () => void;
  search: {
    value: string;
    placeholder: string;
    ariaLabel: string;
    testId: string;
    onChange: (value: string) => void;
    onEnter?: () => void;
  };
  filterGroups: readonly HeaderFilterGroup[];
  filterTestId: string;
  note?: { id: string; testId: string; panelTestId: string; text: string };
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const noteRef = useRef<HTMLButtonElement | null>(null);
  const [searchOpened, setSearchOpened] = useState(false);
  const [noteRect, setNoteRect] = useState<DOMRect | null>(null);
  const isSearchOpen = searchOpened || Boolean(search.value);

  useEffect(() => {
    if (searchOpened) inputRef.current?.focus();
  }, [searchOpened]);

  return (
    <>
      <ScreenHeader title={title} count={count} onBack={onBack} backTestId="catalog-back-btn">
        <HeaderButton
          icon="magnifyingglass"
          label={isSearchOpen ? "Закрыть поиск" : "Поиск"}
          isActive={isSearchOpen}
          aria-expanded={isSearchOpen}
          data-testid="catalog-search-toggle"
          onClick={() => {
            if (isSearchOpen) search.onChange("");
            setSearchOpened(!isSearchOpen);
          }}
        />
        <HeaderFilterButton groups={filterGroups} testId={filterTestId} />
        {note ? (
          <HeaderButton
            ref={noteRef}
            icon="info.circle"
            label="О сделках"
            isActive={noteRect !== null}
            aria-expanded={noteRect !== null}
            aria-controls={note.id}
            data-testid={note.testId}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setNoteRect((current) => (current ? null : rect));
            }}
          />
        ) : null}
      </ScreenHeader>
      {note ? (
        <AnchoredTooltip
          anchorRect={noteRect}
          anchorContainerRef={noteRef}
          id={note.id}
          testId={note.panelTestId}
          autoHideMs={0}
          maxWidth={276}
          onClose={() => setNoteRect(null)}
        >
          <p className="sm-badge-tooltip-text">{note.text}</p>
        </AnchoredTooltip>
      ) : null}
      {isSearchOpen ? (
        <MarketSearchField
          inputRef={inputRef}
          ariaLabel={search.ariaLabel}
          testId={search.testId}
          placeholder={search.placeholder}
          value={search.value}
          onChange={search.onChange}
          onEnter={search.onEnter}
        />
      ) : null}
    </>
  );
}
