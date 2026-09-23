// Service worker registration and the update bar. The one place the site
// registers its worker. A new version downloads, installs and then waits;
// nothing reloads until somebody presses Reload.
(function () {
  const SW_URL = "/sw.js";

  const COPY = {
    label: "Update",
    ready: "A new version of Vigila is ready.",
    reload: "Reload",
    later: "Not now",
  };

  let registration = null;
  let waitingWorker = null;
  let reloading = false;
  // For this page view only, and never stored: "Not now" means not now.
  let dismissed = false;

  // The navbar is fixed to the top, so the bar publishes its height for the
  // navbar and hero to move down by.
  const barResize = "ResizeObserver" in window ? new ResizeObserver(syncBarHeight) : null;

  function syncBarHeight() {
    const bar = document.querySelector(".update-notice");
    const root = document.documentElement;
    if (bar) root.style.setProperty("--update-bar-h", `${bar.offsetHeight}px`);
    else root.style.removeProperty("--update-bar-h");
  }

  function render() {
    const existing = document.querySelector(".update-notice");

    if (!waitingWorker || dismissed) {
      if (existing) {
        barResize?.disconnect();
        existing.remove();
        syncBarHeight();
      }
      return;
    }

    if (existing) return;

    const bar = document.createElement("div");
    bar.className = "update-notice";
    // status, not alert: nothing is wrong.
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-label", COPY.label);

    const inner = document.createElement("div");
    inner.className = "update-notice-inner";

    const text = document.createElement("p");
    text.textContent = COPY.ready;

    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "btn btn-primary";
    reload.setAttribute("data-sw-update", "");
    reload.textContent = COPY.reload;
    reload.addEventListener("click", () => {
      // The only place anything asks for skipWaiting. The reload happens on
      // controllerchange, not here.
      waitingWorker?.postMessage("skip-waiting");
    });

    const later = document.createElement("button");
    later.type = "button";
    later.className = "btn btn-secondary";
    later.setAttribute("data-sw-later", "");
    later.textContent = COPY.later;
    later.addEventListener("click", () => {
      dismissed = true;
      render();
    });

    inner.append(text, reload, later);
    bar.append(inner);
    document.body.prepend(bar);

    barResize?.observe(bar);
    syncBarHeight();
  }

  function watchForUpdate() {
    if (!registration) return;

    // A worker already waiting when the page opened. The ordinary case on the
    // second page view after a deploy.
    if (registration.waiting && navigator.serviceWorker.controller) {
      waitingWorker = registration.waiting;
      render();
    }

    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;

      installing.addEventListener("statechange", () => {
        // installed with no controller is a first install: there is no older
        // version on screen to protect, so nothing to prompt about.
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          waitingWorker = registration.waiting ?? installing;
          render();
        }
      });
    });

    // This is a one page site, so a tab left open rarely navigates, and a
    // navigation is when the browser would normally look for a new worker.
    // Coming back to the tab is the moment to look instead.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") registration.update().catch(() => {});
    });
  }

  function registerWorker() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register(SW_URL)
      .then((reg) => {
        registration = reg;
        watchForUpdate();
      })
      .catch((cause) => {
        // Private browsing in some browsers, and any http origin that is not
        // localhost, land here. Not a reason to break the page.
        console.warn("service worker registration failed:", cause);
      });

    // Reloading here rather than in the click handler is what brings the page
    // back on the new version: the controller has already changed, so the
    // reload is served by the new worker. The flag stops a second
    // controllerchange from starting a reload loop.
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
  }

  // On load, not immediately: installing fetches everything the worker
  // precaches, and competing with the page's own requests only slows a first
  // visit down.
  if (document.readyState === "complete") registerWorker();
  else window.addEventListener("load", registerWorker, { once: true });
})();
