"use client";

import { useEffect } from "react";

/**
 * Scroll reveal for news cards: cards rise into place as they enter the viewport
 * (including inside the horizontal category strips), staggered within each batch.
 *
 * Content is only hidden once this has run (html[data-kl-motion]), so without
 * JavaScript, or with "reduce motion" turned on, every card is simply visible.
 *
 * A revealed card is marked with the data-kl-in attribute, not a class: React rewrites the
 * whole class attribute whenever a card's className changes (e.g. "is-playing" when its story
 * plays), which would drop a class added here and hide the card for good.
 */
const REVEAL_SELECTOR = ".kural-news-card, .kural-mobile-lead-card, [data-kl-reveal]";
const STAGGER_MS = 70;
const MAX_STAGGER_STEPS = 6;

export default function MotionEffects() {
  useEffect(() => {
    const root = document.documentElement;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduceMotion.matches || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        let step = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const element = entry.target as HTMLElement;
          element.style.setProperty("--kl-delay", `${Math.min(step, MAX_STAGGER_STEPS) * STAGGER_MS}ms`);
          element.dataset.klIn = "1";
          observer.unobserve(element);
          step += 1;
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );

    const watch = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        if (element.dataset.klWatched) return;
        element.dataset.klWatched = "1";
        observer.observe(element);
      });
    };

    watch(document);
    root.dataset.klMotion = "on";

    // News loads and re-renders after mount; pick up cards as they appear.
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          if (node.matches(REVEAL_SELECTOR)) watch(node.parentElement ?? document);
          else watch(node);
        });
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    const stop = () => {
      observer.disconnect();
      mutations.disconnect();
      delete root.dataset.klMotion;
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => { element.dataset.klIn = "1"; });
    };
    reduceMotion.addEventListener("change", stop);

    return () => {
      reduceMotion.removeEventListener("change", stop);
      // Leave every card visible; a remount re-enables reveals for new cards only.
      stop();
    };
  }, []);

  return null;
}
