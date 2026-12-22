    /**
     * History & archive: read-only lists for Main Admins.
     */
    const RecordsController = {
      tabs: { history: "Activity history", payments: "Payment requests", transactions: "Transactions", archive: "Deleted items" },
      kind: "history",
      query: "",
      page: 0,
      rows: [],
      hasMore: false,
      request: 0,

      async load(more = false) {
        if (AppState.session.role !== "admin" || AppState.isSecondaryAdmin()) return;
        const container = document.getElementById("recordsContent");
        const request = ++this.request;
        this.page = more ? this.page + 1 : 0;
        if (!more) {
          this.rows = [];
          container.textContent = "Loading...";
        }
        this.renderTabs();
        try {
          const result = await window.ComdxApi.records(this.kind, this.query, this.page);
          if (request !== this.request) return;
          this.rows = this.rows.concat(result.rows);
          this.hasMore = result.hasMore;
          this.render();
        } catch (error) {
          if (request === this.request) container.textContent = error.message || "Records could not be loaded.";
        }
      },

      show(kind) {
        this.kind = kind;
        void this.load();
      },

      search(event) {
        event.preventDefault();
        this.query = document.getElementById("recordsSearch").value.trim();
        void this.load();
      },

      renderTabs() {
        document.getElementById("recordsTabs").innerHTML = Object.entries(this.tabs).map(([kind, label]) =>
          `<button type="button" onclick="RecordsController.show('${kind}')" aria-pressed="${kind === this.kind}" class="rounded-xl px-4 py-2 text-xs font-semibold ${kind === this.kind ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-700"}">${label}</button>`).join("");
      },

      render() {
        const escape = value => UIRenderer.escapeHTML(value);
        const format = value => typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
        const cards = this.rows.map(row => {
          const details = Object.entries(row.details || {}).filter(([, value]) => value !== null && value !== "");
          return `
            <article class="rounded-xl border border-slate-200 bg-white p-4">
              <p class="text-sm font-semibold text-slate-900 break-words">${escape(row.title)}</p>
              <p class="text-xs text-slate-500 break-words">${escape(new Date(row.at).toLocaleString())} · ${escape(row.person)}</p>
              ${details.length ? `<details class="mt-2"><summary class="cursor-pointer text-xs font-semibold text-medical-700">Details</summary>
                <dl class="mt-2 space-y-1 text-xs">${details.map(([key, value]) => `<div class="break-words"><dt class="inline font-semibold text-slate-700">${escape(key)}:</dt> <dd class="inline text-slate-600">${escape(format(value))}</dd></div>`).join("")}</dl>
              </details>` : ""}
            </article>`;
        }).join("");
        document.getElementById("recordsContent").innerHTML = (cards || '<p class="p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-500">Nothing to show.</p>')
          + (this.hasMore ? '<button type="button" onclick="RecordsController.load(true)" class="w-full py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700">Load more</button>' : "");
      }
    };
