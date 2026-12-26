// Cards show a small copy of each client picture (scripts/make-previews.ps1); the full one opens on click.
window.ComdxPreview = src => src.startsWith("../") ? `/assets/previews/${src.slice(3)}.jpg` : src;

// A picture that has no small copy yet is shown in full instead of broken.
document.addEventListener?.("error", event => {
  const full = event.target.dataset?.full;
  if (!full) return;
  delete event.target.dataset.full;
  event.target.src = full;
}, true);

// Fetch the small copies once the site has opened, so they are ready before their page is.
// One at a time: the host can refuse a burst of picture requests.
window.addEventListener?.("load", () => {
  if (navigator.connection?.saveData) return;
  const lists = [window.ComdxStaff, window.ComdxJobPosters, window.ComdxAnnouncements,
    typeof CatalogData === "undefined" ? null : CatalogData];
  const queue = [...new Set(JSON.stringify(lists).match(/\.\.\/[^"]+\.(?:jpe?g|png)/gi) || [])];
  const next = () => {
    const src = queue.shift();
    if (!src) return;
    const image = new Image();
    image.onload = image.onerror = next;
    image.src = window.ComdxPreview(src);
  };
  next();
});
