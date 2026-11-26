import { useEffect, useState, type RefObject } from "react";
import { gsap } from "gsap";

/**
 * Manages mount presence and symmetrical GSAP enter/exit transitions
 * for floating popover menus anchored at a chip button.
 */
export function usePopoverPresence(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  align: "left" | "right" = "right"
) {
  const [rendered, setRendered] = useState(open);

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    const el = ref.current;
    if (!rendered || !el) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.killTweensOf(el);

    if (open) {
      el.style.pointerEvents = "";
      if (prefersReducedMotion) {
        gsap.set(el, { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" });
        return;
      }
      gsap.fromTo(
        el,
        {
          opacity: 0,
          scale: 0.94,
          y: -4,
          filter: "blur(3px)",
          transformOrigin: align === "left" ? "top left" : "top right"
        },
        {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 0.18,
          ease: "power2.out"
        }
      );
      return;
    }

    el.style.pointerEvents = "none";
    if (prefersReducedMotion) {
      setRendered(false);
      return;
    }

    const tween = gsap.to(el, {
      opacity: 0,
      scale: 0.94,
      y: -4,
      filter: "blur(3px)",
      transformOrigin: align === "left" ? "top left" : "top right",
      duration: 0.14,
      ease: "power2.in",
      onComplete: () => setRendered(false)
    });

    return () => {
      tween.kill();
    };
  }, [align, open, ref, rendered]);

  return rendered;
}
