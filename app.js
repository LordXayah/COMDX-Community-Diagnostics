/**
 * COMDX MVC bootstrap
 * Loads role-specific HTML partials before initializing application state and views.
 */
window.COMDXPartialLoader = {
  async load(id, file) {
    const mount = document.getElementById(id);
    if (!mount) return;
    const response = await fetch(file);
    if (!response.ok) throw new Error('Unable to load ' + file);
    mount.innerHTML = await response.text();
  },

  async loadAll() {
    await Promise.all([
      this.load('patientViews', './views/patient-ui.html'),
      this.load('staffViews', './views/staff-ui.html'),
      this.load('adminViews', './views/admin-ui.html'),
      this.load('sharedViews', './views/shared-ui.html')
    ]);
  }
};

window.addEventListener("DOMContentLoaded", async () => {
  try {
    await COMDXPartialLoader.loadAll();
  } catch (error) {
    console.error(error);
  }

  AppState.init().then(() => {
    const langSelector = document.getElementById("langSelector");
    if (langSelector) langSelector.value = AppState.lang;
    UIRenderer.renderAll();
  });
});
