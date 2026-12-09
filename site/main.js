setUpMenu(document.querySelector(".nav-pill"));
setUpTabs(document.querySelector(".tabs"));
followPointerOnCards(document.querySelectorAll(".card"));
measureWires(document.querySelectorAll(".gd-wire"));
setUpCopyButtons(document.querySelectorAll("[data-copy]"));

const { gsap, ScrollTrigger } = window;
const motionAllowed = document.documentElement.classList.contains("motion");

if (motionAllowed && gsap && ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  animateHero();
  revealOnScroll();
} else {
  document.documentElement.classList.remove("motion");
}

function animateHero() {
  const ease = "expo.out";
  gsap.fromTo(
    ".hero .reveal",
    { opacity: 0, y: 16 },
    { opacity: 1, y: 0, duration: 1, ease, stagger: 0.08 },
  );
  gsap.fromTo(
    ".log-line",
    { opacity: 0, x: -6 },
    { opacity: 1, x: 0, duration: 0.5, ease, stagger: 0.22, delay: 0.7 },
  );
  gsap.fromTo(
    ".console",
    { scale: 0.94, opacity: 0.6 },
    {
      scale: 1,
      opacity: 1,
      ease: "none",
      scrollTrigger: { trigger: ".console", start: "top bottom", end: "top 35%", scrub: true },
    },
  );
  gsap.to(".console", {
    opacity: 0.25,
    ease: "none",
    scrollTrigger: { trigger: ".console", start: "bottom 45%", end: "bottom top", scrub: true },
  });
}

function revealOnScroll() {
  const elements = gsap.utils.toArray(".reveal").filter((element) => !element.closest(".hero"));
  gsap.set(elements, { y: 24 });
  ScrollTrigger.batch(elements, {
    start: "top 88%",
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, { opacity: 1, y: 0, duration: 0.9, ease: "expo.out", stagger: 0.08 }),
  });
}

function measureWires(wires) {
  const measure = () => {
    for (const wire of wires) wire.style.setProperty("--wire", `${wire.offsetWidth}px`);
  };
  measure();
  addEventListener("resize", measure);
}

function followPointerOnCards(cards) {
  for (const card of cards) {
    card.addEventListener("pointermove", (event) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - box.left}px`);
      card.style.setProperty("--my", `${event.clientY - box.top}px`);
    });
  }
}

function setUpMenu(pill) {
  const button = pill?.querySelector(".menu-button");
  if (!button) return;

  const setOpen = (open) => {
    pill.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close menu" : "Menu");
  };

  button.addEventListener("click", () => setOpen(!pill.classList.contains("is-open")));
  for (const link of pill.querySelectorAll(".nav-links a")) {
    link.addEventListener("click", () => setOpen(false));
  }
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && pill.classList.contains("is-open")) {
      setOpen(false);
      button.focus();
    }
  });
  addEventListener("click", (event) => {
    if (!pill.contains(event.target)) setOpen(false);
  });
}

function setUpTabs(container) {
  if (!container) return;
  const tabs = [...container.querySelectorAll('[role="tab"]')];

  const select = (chosen) => {
    for (const tab of tabs) {
      const isChosen = tab === chosen;
      tab.setAttribute("aria-selected", String(isChosen));
      tab.tabIndex = isChosen ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !isChosen;
    }
    chosen.focus();
  };

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      select(tabs[(index + step + tabs.length) % tabs.length]);
    });
  }
}

function setUpCopyButtons(buttons) {
  for (const button of buttons) {
    const source = document.getElementById(button.dataset.copy);
    const label = button.querySelector(".install-copy-label");
    let resetTimer;

    const show = (text, copied) => {
      label.textContent = text;
      button.classList.toggle("is-copied", copied);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        label.textContent = "Copy";
        button.classList.remove("is-copied");
      }, 2000);
    };

    button.setAttribute("aria-label", `Copy: ${source.textContent}`);
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(source.textContent);
        show("Copied", true);
      } catch {
        const copied = copyBySelecting(source);
        show(copied ? "Copied" : "Selected", copied);
      }
    });
  }
}

/** Fallback for browsers that refuse the Clipboard API, such as on plain http. */
function copyBySelecting(element) {
  getSelection().selectAllChildren(element);
  try {
    const copied = document.execCommand("copy");
    if (copied) getSelection().removeAllRanges();
    return copied;
  } catch {
    return false;
  }
}
