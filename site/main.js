setUpMenu(document.querySelector(".nav-pill"));
setUpTabs(document.querySelector(".tabs"));
followPointerOnCards(document.querySelectorAll(".card"));
measureWires(document.querySelectorAll(".gd-wire"));

const { gsap, ScrollTrigger } = window;
const motionAllowed = document.documentElement.classList.contains("motion");

if (motionAllowed && gsap && ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  animateHero();
  revealOnScroll();
  scrubStatement(document.querySelector("[data-scrub]"));
  highlightActiveStage();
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

function scrubStatement(paragraph) {
  if (!paragraph) return;
  const words = paragraph.textContent.trim().split(/\s+/);
  paragraph.textContent = "";
  for (const [index, word] of words.entries()) {
    const span = document.createElement("span");
    span.className = "word";
    span.textContent = index < words.length - 1 ? `${word} ` : word;
    paragraph.append(span);
  }
  gsap.fromTo(
    paragraph.querySelectorAll(".word"),
    { opacity: 0.12 },
    {
      opacity: 1,
      stagger: 0.05,
      ease: "none",
      scrollTrigger: { trigger: paragraph, start: "top 80%", end: "bottom 40%", scrub: true },
    },
  );
}

function highlightActiveStage() {
  const stages = gsap.utils.toArray(".stage");
  const steps = gsap.utils.toArray(".gate-steps a");
  const activate = (active) => {
    for (const [index, stage] of stages.entries()) {
      stage.classList.toggle("is-active", index === active);
      steps[index]?.classList.toggle("is-active", index === active);
    }
  };
  activate(0);
  for (const [index, stage] of stages.entries()) {
    ScrollTrigger.create({
      trigger: stage,
      start: "top 60%",
      end: "bottom 60%",
      onEnter: () => activate(index),
      onEnterBack: () => activate(index),
    });
  }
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
