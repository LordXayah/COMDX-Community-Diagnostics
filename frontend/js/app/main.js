    window.addEventListener("DOMContentLoaded", async () => {
      let touchStart = null;
      let lastNotificationTap = null;
      let suppressedTouchClick = null;
      let lastTouchOpen = -Infinity;
      document.getElementById("cardDetailDialog").addEventListener("keydown", event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.close();
        }
      });
      document.addEventListener("click", event => {
        const zoomButton = event.target.closest("[data-zoom]");
        if (zoomButton) {
          DisplayZoom.change(zoomButton.dataset.zoom);
          return;
        }
        const imageButton = event.target.closest("[data-image-view]");
        if (imageButton) {
          UIRenderer.openImageView(imageButton.dataset.imageView, imageButton.dataset.imageLabel);
          return;
        }
        const demoButton = event.target.closest("[data-demo-role]");
        if (demoButton) {
          AuthController.quickDemoLogin(demoButton.dataset.demoRole);
          return;
        }
        const summary = event.target.closest("[data-notification-summary]");
        if (summary) {
          if (summary === suppressedTouchClick) {
            suppressedTouchClick = null;
            return;
          }
          if (event.detail > 1) return;
          const open = summary.getAttribute("aria-expanded") !== "true";
          summary.setAttribute("aria-expanded", String(open));
          document.getElementById(summary.getAttribute("aria-controls")).hidden = !open;
          if (open) UIRenderer.markNotificationRead(summary.closest("[data-notification-kind]"));
          return;
        }
        const markButton = event.target.closest("[data-notification-mark]");
        if (markButton) {
          UIRenderer.markNotificationRead(markButton.closest("[data-notification-kind]"));
          return;
        }
        const card = event.target.closest(".detail-card, [data-card-kind][data-card-id]");
        if (!card) return;
        const control = event.target.closest("button, a, input, select, textarea");
        if (control && !control.classList.contains("card-summary") && !control.matches("[data-card-kind]")) return;
        UIRenderer.openCardDetails(card.dataset.cardKind, card.dataset.cardId);
      });
      document.addEventListener("dblclick", event => {
        const summary = event.target.closest("[data-notification-summary]");
        if (!summary || event.timeStamp - lastTouchOpen < 700) return;
        UIRenderer.markNotificationRead(summary.closest("[data-notification-kind]"));
      });
      document.addEventListener("pointerdown", event => {
        const summary = event.pointerType === "touch" && event.target.closest("[data-notification-summary]");
        touchStart = summary ? { summary, x: event.clientX, y: event.clientY } : null;
      });
      document.addEventListener("pointerup", event => {
        const summary = event.pointerType === "touch" && event.target.closest("[data-notification-summary]");
        if (!summary || !touchStart || summary !== touchStart.summary ||
            Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 20) {
          touchStart = null;
          lastNotificationTap = null;
          return;
        }
        touchStart = null;
        if (lastNotificationTap?.summary === summary && event.timeStamp - lastNotificationTap.time <= 500 &&
            Math.hypot(event.clientX - lastNotificationTap.x, event.clientY - lastNotificationTap.y) <= 30) {
          lastTouchOpen = event.timeStamp;
          suppressedTouchClick = summary;
          setTimeout(() => {
            if (suppressedTouchClick === summary) suppressedTouchClick = null;
          }, 750);
          lastNotificationTap = null;
          UIRenderer.markNotificationRead(summary.closest("[data-notification-kind]"));
        } else {
          lastNotificationTap = { summary, time: event.timeStamp, x: event.clientX, y: event.clientY };
        }
      });
      document.addEventListener("pointercancel", () => { touchStart = null; lastNotificationTap = null; });
      DisplayZoom.init();
      AppState.init();
      UIRenderer.renderAll();
      try {
        const bootstrap = await window.ComdxApi.bootstrap();
        AppState.applyServerBootstrap(bootstrap);
        if (AppState.session.role) {
          UIRenderer.navigateTo(bootstrap.preview ? "messages" :
            AppState.session.role === "admin" ? "admin-analytics" :
              AppState.session.role === "staff" ? "staff-queue" :
                AppState.session.user?.isSubscribed ? "dashboard" : "packages");
          return;
        }
        UIRenderer.renderAll();
      } catch (error) {
        console.error("Could not load clinic data from PostgreSQL:", error);
        UIRenderer.showToast(error.message || "Could not connect to the clinic server.", "error");
      }
    });

// The host can briefly refuse a burst of picture requests; try a failed picture again before leaving it broken.
document.addEventListener?.("error", event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.getAttribute("src")) return;
  const tries = Number(image.dataset.retries || 0);
  if (tries >= 3) return;
  image.dataset.retries = tries + 1;
  setTimeout(() => { image.src = image.getAttribute("src"); }, 1500 * (tries + 1));
}, true);
