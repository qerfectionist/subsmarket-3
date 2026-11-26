import type { CSSProperties, RefObject } from "react";
import { ScrollToTopButton } from "../ScrollToTopButton";

export interface ActionsScrollToTopButtonProps {
  onClick?: () => void;
  containerRef?: RefObject<HTMLElement | null>;
  label?: string;
  testId?: string;
  hidden?: boolean;
  style?: CSSProperties;
  rowSelector?: string;
}

export function ActionsScrollToTopButton({
  onClick,
  containerRef,
  label = "Наверх",
  testId = "actions-scroll-to-top-btn",
  hidden,
  style,
  rowSelector
}: ActionsScrollToTopButtonProps) {
  return (
    <ScrollToTopButton
      onClick={onClick}
      containerRef={containerRef}
      label={label}
      testId={testId}
      className="actions-scroll-to-top-wrap"
      hidden={hidden}
      style={style}
      rowSelector={rowSelector}
    />
  );
}
