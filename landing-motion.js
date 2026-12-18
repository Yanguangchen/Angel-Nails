/* =====================================================================
 * Angel Nails — landing page scroll choreography (DOM side)
 *
 *  - reveals (words / fade-up / 3D cards / clip wipes) on intersection
 *  - count-ups for prices and stats
 *  - pinned "Perfect for" list, scroll-drawn booking stepper,
 *    kinetic text band, gallery parallax, progress bar
 *  - pointer tilt + glare on glass cards
 *  - lazy-loads the Three.js stage (landing-scene.js) when it can run
 * ===================================================================== */

const root = document.documentElement;
window.__angelMotionReady = true;

const motionOn = root.classList.contains("motion-on");

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// A small screen has room for the swatches or the list, but rarely both.
const inlineScenes = matchMedia("(max-width: 899px), (max-height: 540px)");
const fan = $('[data-anchor="fan"]');

/** On phones, paint the fan as it enters, leaving the list in normal flow. */
export const pinProgress = (el) => {
  if (!el) return 0;
  if (inlineScenes.matches && fan) {
    const r = fan.getBoundingClientRect();
    const start = innerHeight - 48;
    return clamp((start - r.top) / Math.max(1, start - Math.max(72, (innerHeight - r.height) * 0.32)));
  }
  const rect = el.getBoundingClientRect();
  const span = rect.height - window.innerHeight;
  return span > 0 ? clamp(-rect.top / span) : rect.top < 0 ? 1 : 0;
};

/** Shared with the 3D scene. */
export const motionState = {
  pinEl: $(".scene-pin"),
  inlineScenes,
};

/* ---------------------------------------------------------------
 * Hero chips: animate the copy swap.
 * ------------------------------------------------------------- */
const heroFocus = $("#hero-focus");
$$(".hero-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (!motionOn || !heroFocus) return;
    heroFocus.classList.remove("is-swapping");
    void heroFocus.offsetWidth;
    heroFocus.classList.add("is-swapping");
  });
});

// Only wait for the opening viewport. A failed resource can use its fallback.
async function revealHome(sceneReady) {
  const loader = document.querySelector(".studio-loader");
  if (!loader) return;
  const images = Array.from(document.images).filter((image) => {
    const rect = image.getBoundingClientRect();
    return rect.width && rect.bottom > 0 && rect.top < innerHeight && rect.left < innerWidth && rect.right > 0;
  });
  let progress = 0;
  const track = async (jobs, weight) => {
    await Promise.allSettled(jobs);
    progress += weight;
    loader.dataset.progress = progress;
  };
  await Promise.all([
    track([document.fonts?.ready], 12),
    track(images.map((img) => img.decode()), 12),
    track([sceneReady], 36),
  ]);
  loader.dataset.progress = 100;
}

revealHome(motionOn ? initChoreography() : null);

function initChoreography() {
  // Let the masked hero lines release their overflow once the intro is over
  // so the shimmer glow on "Zero Damage" is never clipped.
  setTimeout(() => root.classList.add("intro-done"), 3000);

  /* ---------- Split headings into words ---------- */
  $$('[data-reveal="words"]').forEach((el) => {
    if (el.children.length) {
      el.dataset.reveal = "up";
      return;
    }
    const words = (el.textContent || "").trim().split(/\s+/);
    el.setAttribute("aria-label", words.join(" "));
    el.textContent = "";
    words.forEach((word, i) => {
      const outer = document.createElement("span");
      outer.className = "split-w";
      outer.setAttribute("aria-hidden", "true");
      const inner = document.createElement("span");
      inner.className = "split-wi";
      inner.style.setProperty("--wi", String(i));
      inner.textContent = word;
      outer.appendChild(inner);
      el.appendChild(outer);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
    });
    el.classList.add("is-split");
  });

  /* ---------- Stagger groups ---------- */
  $$("[data-stagger]").forEach((group) => {
    const items = $$("[data-reveal]", group).filter(
      (el) => el.closest("[data-stagger]") === group
    );
    const step = group.classList.contains("gallery-grid") ? 110 : 170;
    items.forEach((el, i) => {
      const slot = group.classList.contains("gallery-grid") ? i % 3 + Math.floor(i / 3) * 0.5 : i;
      el.style.setProperty("--d", `${Math.round(Math.min(slot, 6) * step)}ms`);
    });
  });

  /* ---------- Reveal on enter ---------- */
  const countTargets = new Set($$("[data-count]"));
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.classList.add("is-in");
        revealObserver.unobserve(el);
        $$("[data-count]", el).forEach(startCount);
        if (countTargets.has(el)) startCount(el);
      });
    },
    { rootMargin: "0px 0px -12% 0px", threshold: 0.01 }
  );
  $$("[data-reveal]").forEach((el) => revealObserver.observe(el));

  // Count-ups that are not inside a revealed element
  const countObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        countObserver.unobserve(entry.target);
        startCount(entry.target);
      });
    },
    { threshold: 0.6 }
  );
  countTargets.forEach((el) => {
    if (!el.closest("[data-reveal]")) countObserver.observe(el);
  });

  /* ---------- Scroll-linked pieces ---------- */
  const progressBar = $(".scroll-progress");
  const pinSection = motionState.pinEl;
  const pinItems = pinSection ? $$(".pin-item", pinSection) : [];
  const steps = $(".steps");
  const stepItems = steps ? $$(".step", steps) : [];
  const firstDot = steps && $(".step-dot", steps);
  const band = $(".scroll-band");
  const gallery = $("#gallery-grid");
  const wideQuery = window.matchMedia("(min-width: 760px)");

  let activePin = -1;
  let litSteps = -1;
  let ticking = false;

  const update = () => {
    ticking = false;
    const vh = window.innerHeight;
    const docH = document.documentElement.scrollHeight - vh;

    if (progressBar) {
      progressBar.style.transform = `scaleX(${docH > 0 ? clamp(window.scrollY / docH).toFixed(4) : 0})`;
    }

    if (pinSection && pinItems.length) {
      const p = pinProgress(pinSection);
      const q = clamp((p - 0.2) / 0.6);
      const idx = Math.min(pinItems.length - 1, Math.floor(q * pinItems.length));
      if (idx !== activePin) {
        activePin = idx;
        pinItems.forEach((li, i) => {
          li.classList.toggle("is-active", i === idx);
          li.classList.toggle("is-done", i < idx);
        });
      }
      pinSection.style.setProperty("--pin-q", q.toFixed(4));
      pinSection.style.setProperty("--pin-open", smoothstep(0, 0.16, p).toFixed(4));
    }

    if (steps && stepItems.length) {
      const r = steps.getBoundingClientRect();
      const dotSize = firstDot?.offsetHeight || 0;
      const p = wideQuery.matches
        ? clamp((vh * 0.85 - r.top) / (r.height + vh * 0.5))
        : clamp((vh * 0.6 - r.top - dotSize / 2) / Math.max(1, r.height - dotSize));
      steps.style.setProperty("--steps-p", p.toFixed(4));
      const lit = p <= 0 ? -1 : Math.floor(p * (stepItems.length - 1) + 0.02);
      if (lit !== litSteps) {
        litSteps = lit;
        stepItems.forEach((li, i) => li.classList.toggle("is-lit", i <= lit));
      }
    }

    if (band) {
      const r = band.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        band.style.setProperty("--band", clamp((vh - r.top) / (vh + r.height)).toFixed(4));
      }
    }

    if (gallery && wideQuery.matches) {
      const r = gallery.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        const p = (vh - r.top) / (vh + r.height) - 0.5;
        gallery.style.setProperty("--gallery-par", (p * -50).toFixed(1));
      }
    }
  };

  const requestUpdate = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  };

  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate);
  update();

  /* ---------- Pointer tilt on glass cards ---------- */
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    $$(".tilt").forEach((card) => {
      card.addEventListener("pointermove", (event) => {
        const r = card.getBoundingClientRect();
        const x = clamp((event.clientX - r.left) / r.width);
        const y = clamp((event.clientY - r.top) / r.height);
        card.style.setProperty("--ry", `${((x - 0.5) * 12).toFixed(2)}deg`);
        card.style.setProperty("--rx", `${((0.5 - y) * 10).toFixed(2)}deg`);
        card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
      });
      card.addEventListener("pointerleave", () => {
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      });
    });
  }

  const stage = $(".scene3d");
  if (!stage || navigator.connection?.saveData) return;
  return import("./landing-scene.js")
    .then(({ initScene }) => initScene({ container: stage, state: motionState, pinProgress }))
    .then((scene) => {
      if (!scene) return;
      root.classList.add("webgl-on");
      scene.onContextLost(() => root.classList.remove("webgl-on"));
    })
    .catch((error) => console.warn("[Angel Nails] Using CSS fallback.", error));
}

/* ---------------------------------------------------------------
 * Count-up: keeps any prefix/suffix ("$45", "10+", "7 Days") and
 * always lands on the original text.
 * ------------------------------------------------------------- */
function startCount(el) {
  if (el.dataset.counted) return;
  el.dataset.counted = "true";
  const finalText = el.textContent || "";
  const match = finalText.match(/\d+/);
  if (!match) return;
  const target = parseInt(match[0], 10);
  const before = finalText.slice(0, match.index);
  const after = finalText.slice(match.index + match[0].length);
  const duration = 2200 + Math.min(target, 60) * 10;
  const start = performance.now();
  const tick = (now) => {
    const t = clamp((now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = t < 1 ? `${before}${Math.round(target * eased)}${after}` : finalText;
    if (t < 1) requestAnimationFrame(tick);
  };
  el.textContent = `${before}0${after}`;
  requestAnimationFrame(tick);
}
