import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";

let registered = false;

/** Registers Apple/Material-inspired 120Hz spring curves cleanly once. */
export function ensureProMotion() {
  if (registered) return;
  registered = true;
  gsap.registerPlugin(CustomEase);
  gsap.ticker.fps(120);
  // Apple iOS damped fluid glide (zero cartoon bounce, crisp exponential tail)
  CustomEase.create("proSpatial", "M0,0 C0.14,0.88 0.24,1 1,1");
  // Subtle Material 3 / Apple UIKit tactile settle (1% micro-weight, zero dated bounce)
  CustomEase.create("proPop", "M0,0 C0.16,0.92 0.28,1.01 0.56,1.004 C0.78,1 0.88,1 1,1");
  // Smooth anticipation & lift curve
  CustomEase.create("proLift", "M0,0 C0.22,0.92 0.28,1 1,1");
}

export const PRO_EASE = {
  spatial: "proSpatial",
  pop: "proPop",
  lift: "proLift",
  // Google M3 Effects curve: critically damped — opacity never overshoots
  effect: "sine.inOut"
} as const;

export const SCENE_EXIT_RESET_MS = 640;

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
