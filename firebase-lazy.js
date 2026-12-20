/**
 * Deferred Firebase boot for public pages.
 *
 * firebase-public.js powers live client reviews. It is loaded only when the
 * reviews area is about to enter the viewport (or on a review interaction),
 * so the initial paint never downloads or executes the Firebase SDK.
 */
let started = false;

function boot() {
  if (started) return;
  started = true;
  import("./firebase-public.js").catch(() => {
    // Reviews keep their static fallback if the SDK cannot load.
  });
}

function init() {
  const targets = ["home-reviews", "reviewsWrapper", "reviewForm"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if (!targets.length) return;

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        io.disconnect();
        boot();
      }
    }, { rootMargin: "400px 0px" });
    targets.forEach((node) => io.observe(node));
  } else {
    const schedule = () => setTimeout(boot, 1200);
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
  }

  // A click, tap, or keyboard focus on the review form should always work.
  document.addEventListener("focusin", (event) => {
    if (event.target && event.target.closest && event.target.closest("#reviewForm, #home-reviews, #reviewsWrapper")) {
      boot();
    }
  }, true);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
