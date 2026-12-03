(() => {
  // === CONFIGURAZIONE SUPABASE (MODELLO 1: LETTURA APERTA + ADMIN PROTETTO) ===
  // 1. Incolla il Project URL copiato da Supabase (es. "https://xxxxxxxx.supabase.co")
  const SUPABASE_URL = "https://vkmttmwxukglhebennwr.supabase.co";
  // 2. Incolla la Publishable key (es. "sb_publishable_...") - NON la Secret key
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6CZHHujZl-vUxo0YMQps8A_DpMda3sO";
  // ============================================================================

  const STORAGE_KEY = "archivio_rapido_pwa_v1";
  const PENDING_SYNC_KEY = "archivio_rapido_pending_sync_v1";
  const AUTH_STORAGE_KEY = "archivio_rapido_supabase_admin_v1";

  // Dati di esempio iniziali (usati solo prima della prima pubblicazione cloud)
  const DEFAULT_DATA = {
    appTitle: "Dipartimento per il programma di Governo",
    updatedAt: 0,
    sections: [
      {
        id: "sec_1",
        title: "Italia in Europa e politica estera",
        focus: "Sintesi rapida dell'ambito: qui puoi inserire una panoramica generale, riferimenti normativi o note da consultare con un solo tap.",
        tabs: [
          {
            id: "tab_1_1",
            name: "Vedi Azioni programmatiche",
            items: [
              {
                id: "item_1_1_1",
                title: "Rispetto degli impegni internazionali e alleanze",
                content: "Esempio di dettaglio espandibile.\n\n• Puoi scrivere elenchi puntati\n• Inserire riferimenti e scadenze\n• Incollare link cliccabili come https://www.governo.it"
              },
              {
                id: "item_1_1_2",
                title: "Centralità nell'area mediterranea",
                content: "Secondo punto di esempio. Accedi come Admin in alto a destra per modificare testi, aggiungere voci o creare nuove sezioni."
              }
            ]
          },
          {
            id: "tab_1_2",
            name: "Vedi Risorse Finanziarie",
            items: [
              {
                id: "item_1_2_1",
                title: "Stanziamenti e capitoli di spesa principali",
                content: "Qui puoi annotare cifre, capitoli di bilancio o tabelle testuali di rapida consultazione."
              }
            ]
          }
        ]
      },
      {
        id: "sec_2",
        title: "Procedure e Riferimenti Operativi",
        focus: "Usa questa sezione come modello per i tuoi appunti di lavoro, norme o checklist frequenti.",
        tabs: [
          {
            id: "tab_2_1",
            name: "Vedi Procedure",
            items: [
              {
                id: "item_2_1_1",
                title: "Checklist di verifica rapida",
                content: "1. Controllo documentazione\n2. Verifica termini\n3. Archiviazione pratica"
              }
            ]
          },
          {
            id: "tab_2_2",
            name: "Vedi Contatti e Link",
            items: [
              {
                id: "item_2_2_1",
                title: "Uffici e recapiti utili",
                content: "Inserisci qui numeri interni, indirizzi PEC o orari da trovare in 2 secondi tramite la barra di ricerca in alto."
              }
            ]
          }
        ]
      }
    ]
  };

  // Stato applicativo
  let appData = loadData();
  let authSession = loadAuthSession();
  let state = {
    view: "home", // "home" | "detail"
    activeSectionId: null,
    activeTabId: null,
    openItemIds: new Set(),
    editMode: false,
    searchQuery: ""
  };

  // Stato sincronizzazione cloud
  let isPushing = false;
  let pushQueued = false;
  let lastPullTime = 0;

  // Riferimenti DOM
  const els = {
    appTitleDisplay: document.getElementById("appTitleDisplay"),
    appSubtitle: document.querySelector(".app-subtitle"),
    brandHomeTrigger: document.getElementById("brandHomeTrigger"),
    toggleEditBtn: document.getElementById("toggleEditBtn"),
    backupMenuBtn: document.getElementById("backupMenuBtn"),
    adminAuthBtn: document.getElementById("adminAuthBtn"),
    globalSearchInput: document.getElementById("globalSearchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),

    searchResultsView: document.getElementById("searchResultsView"),
    searchResultsCount: document.getElementById("searchResultsCount"),
    searchResultsList: document.getElementById("searchResultsList"),
    closeSearchViewBtn: document.getElementById("closeSearchViewBtn"),

    homeView: document.getElementById("homeView"),
    editAppTitleBtn: document.getElementById("editAppTitleBtn"),
    editModeBanner: document.getElementById("editModeBanner"),
    addSectionBtn: document.getElementById("addSectionBtn"),
    sectionsGrid: document.getElementById("sectionsGrid"),

    detailView: document.getElementById("detailView"),
    backToHomeBtn: document.getElementById("backToHomeBtn"),
    detailSectionTitle: document.getElementById("detailSectionTitle"),
    detailFocusBtn: document.getElementById("detailFocusBtn"),
    tabsBar: document.getElementById("tabsBar"),
    addTabBtn: document.getElementById("addTabBtn"),
    tabEditControls: document.getElementById("tabEditControls"),
    activeTabLabel: document.getElementById("activeTabLabel"),
    renameTabBtn: document.getElementById("renameTabBtn"),
    deleteTabBtn: document.getElementById("deleteTabBtn"),
    toggleAllAccordionBtn: document.getElementById("toggleAllAccordionBtn"),
    addItemBtn: document.getElementById("addItemBtn"),
    accordionList: document.getElementById("accordionList"),

    modalOverlay: document.getElementById("modalOverlay"),
    modalTitle: document.getElementById("modalTitle"),
    modalBody: document.getElementById("modalBody"),
    modalFooter: document.getElementById("modalFooter"),
    modalCloseBtn: document.getElementById("modalCloseBtn"),
    importFileInput: document.getElementById("importFileInput")
  };

  // --- Utility Dati, Autenticazione Admin e Cloud (Supabase) ---

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function isCloudConfigured() {
    return Boolean(SUPABASE_URL.trim() && SUPABASE_PUBLISHABLE_KEY.trim());
  }

  function getSupabaseBaseUrl() {
    const base = SUPABASE_URL.trim().replace(/\/+$/, "");
    return base || null;
  }

  function buildPublicHeaders() {
    const key = SUPABASE_PUBLISHABLE_KEY.trim();
    const headers = { apikey: key };
    if (key && !key.startsWith("sb_")) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  function setSyncStatus(text) {
    if (els.appSubtitle) {
      els.appSubtitle.textContent = text;
    }
  }

  function loadAuthSession() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.refreshToken) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveAuthSession(session) {
    authSession = session;
    if (session) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  }

  function isAdminLoggedIn() {
    return Boolean(authSession && authSession.refreshToken);
  }

  function clearAdminSession() {
    saveAuthSession(null);
    state.editMode = false;
    render();
  }

  async function supabaseSignIn(email, password) {
    const base = getSupabaseBaseUrl();
    const key = SUPABASE_PUBLISHABLE_KEY.trim();

    const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = String(data?.error_description || data?.msg || data?.error || "");
      if (msg.toLowerCase().includes("invalid login credentials")) {
        throw new Error("Email o password non corretti.");
      }
      if (msg.toLowerCase().includes("email not confirmed")) {
        throw new Error("Utente non confermato su Supabase (attiva Auto Confirm User).");
      }
      throw new Error(msg ? `Accesso non riuscito: ${msg}` : "Accesso non riuscito.");
    }

    const expiresInSec = Number(data.expires_in) || 3600;
    saveAuthSession({
      email: data.user?.email || email,
      uid: data.user?.id || "",
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + Math.max(60, expiresInSec - 120) * 1000
    });
  }

  async function refreshAdminToken() {
    const base = getSupabaseBaseUrl();
    const key = SUPABASE_PUBLISHABLE_KEY.trim();
    if (!authSession || !authSession.refreshToken || !base || !key) {
      return null;
    }

    const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: authSession.refreshToken })
    });

    if (!res.ok) {
      clearAdminSession();
      return null;
    }

    const data = await res.json();
    const expiresInSec = Number(data.expires_in) || 3600;
    saveAuthSession({
      ...authSession,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || authSession.refreshToken,
      expiresAt: Date.now() + Math.max(60, expiresInSec - 120) * 1000
    });
    return authSession.accessToken;
  }

  async function getValidAccessToken(forceRefresh = false) {
    if (!isAdminLoggedIn()) return null;
    if (!forceRefresh && authSession.accessToken && Date.now() < (authSession.expiresAt || 0)) {
      return authSession.accessToken;
    }
    return refreshAdminToken();
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_DATA);
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.sections)) {
        return structuredClone(DEFAULT_DATA);
      }
      return parsed;
    } catch {
      return structuredClone(DEFAULT_DATA);
    }
  }

  function saveLocalOnly() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
  }

  function saveData() {
    if (!isAdminLoggedIn()) return;
    appData.updatedAt = Date.now();
    saveLocalOnly();
    pushToCloud();
  }

  async function pushToCloud() {
    const base = getSupabaseBaseUrl();
    const key = SUPABASE_PUBLISHABLE_KEY.trim();
    if (!base || !key || !isAdminLoggedIn()) return;

    if (isPushing) {
      pushQueued = true;
      return;
    }

    isPushing = true;
    setSyncStatus("Pubblicazione modifiche...");

    try {
      let token = await getValidAccessToken(false);
      if (!token) {
        localStorage.setItem(PENDING_SYNC_KEY, "1");
        setSyncStatus("Sessione Admin scaduta: accedi di nuovo");
        return;
      }

      const sendRequest = (accessToken) =>
        fetch(`${base}/rest/v1/archivio_store?on_conflict=id`, {
          method: "POST",
          headers: {
            apikey: key,
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal"
          },
          body: JSON.stringify({
            id: 1,
            payload: appData,
            updated_at: new Date().toISOString()
          })
        });

      let res = await sendRequest(token);

      if (res.status === 401) {
        token = await getValidAccessToken(true);
        if (token) {
          res = await sendRequest(token);
        }
      }

      if (res.status === 401 || res.status === 403) {
        localStorage.setItem(PENDING_SYNC_KEY, "1");
        setSyncStatus("Permesso negato (controlla UID nella policy SQL)");
        return;
      }

      if (res.status === 404) {
        localStorage.setItem(PENDING_SYNC_KEY, "1");
        setSyncStatus("Tabella non trovata (esegui lo script SQL)");
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      localStorage.removeItem(PENDING_SYNC_KEY);
      setSyncStatus("Sincronizzato (Admin)");
    } catch {
      localStorage.setItem(PENDING_SYNC_KEY, "1");
      setSyncStatus("Offline (salvato in locale, in attesa di sync)");
    } finally {
      isPushing = false;
      if (pushQueued) {
        pushQueued = false;
        pushToCloud();
      }
    }
  }

  async function syncFromCloud(force = false) {
    const base = getSupabaseBaseUrl();
    if (!base || !SUPABASE_PUBLISHABLE_KEY.trim() || isPushing) return;

    const now = Date.now();
    if (!force && now - lastPullTime < 2500) return;
    lastPullTime = now;

    if (isAdminLoggedIn() && localStorage.getItem(PENDING_SYNC_KEY) === "1") {
      await pushToCloud();
      return;
    }

    try {
      const res = await fetch(`${base}/rest/v1/archivio_store?id=eq.1&select=payload`, {
        method: "GET",
        headers: buildPublicHeaders(),
        cache: "no-store"
      });

      if (res.status === 401 || res.status === 403) {
        setSyncStatus("Archivio non accessibile (controlla Publishable key / Policy)");
        return;
      }

      if (res.status === 404) {
        setSyncStatus("Tabella non trovata (esegui lo script SQL)");
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rows = await res.json();
      const cloudData = Array.isArray(rows) && rows.length ? rows[0].payload : null;

      if (!cloudData || !Array.isArray(cloudData.sections)) {
        if (isAdminLoggedIn()) {
          await pushToCloud();
        } else {
          setSyncStatus("In attesa di prima pubblicazione");
        }
        return;
      }

      const cloudSerialized = JSON.stringify(cloudData);
      const localSerialized = JSON.stringify(appData);

      if (cloudSerialized !== localSerialized) {
        appData = cloudData;
        saveLocalOnly();

        if (els.modalOverlay.classList.contains("hidden")) {
          render();
        }
      }

      setSyncStatus(isAdminLoggedIn() ? "Sincronizzato (Admin)" : "Archivio aggiornato");
    } catch {
      setSyncStatus("Offline (dati salvati in locale)");
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatContentWithLinks(text) {
    const escaped = escapeHtml(text);
    const urlRegex = /(https?:\/\/[^\s<]+)/g;
    return escaped.replace(
      urlRegex,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );
  }

  function highlightMatch(text, query) {
    if (!query) return escapeHtml(text);
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    let result = "";
    let cursor = 0;
    let idx = lowerText.indexOf(lowerQuery, cursor);

    while (idx !== -1) {
      result += escapeHtml(text.slice(cursor, idx));
      result += `<mark>${escapeHtml(text.slice(idx, idx + query.length))}</mark>`;
      cursor = idx + query.length;
      idx = lowerText.indexOf(lowerQuery, cursor);
    }
    result += escapeHtml(text.slice(cursor));
    return result;
  }

  function buildSnippet(text, query, radius = 65) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    const pos = clean.toLowerCase().indexOf(query.toLowerCase());
    if (pos === -1) {
      return escapeHtml(clean.slice(0, 140)) + (clean.length > 140 ? "…" : "");
    }
    const start = Math.max(0, pos - radius);
    const end = Math.min(clean.length, pos + query.length + radius);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < clean.length ? "…" : "";
    return prefix + highlightMatch(clean.slice(start, end), query) + suffix;
  }

  function getActiveSection() {
    return appData.sections.find((s) => s.id === state.activeSectionId) || null;
  }

  function getActiveTab(section) {
    if (!section || !section.tabs.length) return null;
    return section.tabs.find((t) => t.id === state.activeTabId) || section.tabs[0];
  }

  function moveArrayItem(arr, index, delta) {
    const target = index + delta;
    if (target < 0 || target >= arr.length) return false;
    [arr[index], arr[target]] = [arr[target], arr[index]];
    return true;
  }

  // --- Navigazione ---

  function openHome(pushHistory = false) {
    state.view = "home";
    state.activeSectionId = null;
    state.activeTabId = null;
    state.openItemIds.clear();
    if (pushHistory) {
      history.pushState({ view: "home" }, "");
    }
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openSection(sectionId, tabId = null, expandItemId = null, pushHistory = true) {
    const section = appData.sections.find((s) => s.id === sectionId);
    if (!section) return;

    state.view = "detail";
    state.activeSectionId = section.id;
    state.activeTabId =
      tabId && section.tabs.some((t) => t.id === tabId)
        ? tabId
        : section.tabs[0]?.id || null;

    state.openItemIds.clear();
    if (expandItemId) {
      state.openItemIds.add(expandItemId);
    }

    if (pushHistory) {
      history.pushState(
        { view: "detail", sectionId: state.activeSectionId, tabId: state.activeTabId },
        ""
      );
    }

    render();

    if (expandItemId) {
      requestAnimationFrame(() => {
        const targetEl = document.querySelector(`[data-item-id="${expandItemId}"]`);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
          targetEl.classList.add("highlight-jump");
          setTimeout(() => targetEl.classList.remove("highlight-jump"), 1800);
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  window.addEventListener("popstate", (event) => {
    const hist = event.state;
    if (hist && hist.view === "detail" && hist.sectionId) {
      openSection(hist.sectionId, hist.tabId, null, false);
    } else {
      openHome(false);
    }
  });

  // --- Rendering ---

  function render() {
    const isAdmin = isAdminLoggedIn();
    if (!isAdmin) {
      state.editMode = false;
    }

    els.appTitleDisplay.textContent = appData.appTitle || "Dipartimento per il programma di Governo";
    document.title = appData.appTitle || "Dipartimento per il programma di Governo";

    els.toggleEditBtn.classList.toggle("hidden", !isAdmin);
    els.backupMenuBtn.classList.toggle("hidden", !isAdmin);

    els.adminAuthBtn.textContent = isAdmin ? "🔓 Esci" : "🔒 Admin";
    els.adminAuthBtn.title = isAdmin
      ? `Esci da Admin (${authSession.email})`
      : "Accesso Amministratore";

    els.toggleEditBtn.classList.toggle("active", state.editMode);
    els.toggleEditBtn.setAttribute("aria-pressed", String(state.editMode));
    els.toggleEditBtn.textContent = state.editMode ? "✅ Fine Modifica" : "✏️ Modifica";

    const isSearching = state.searchQuery.trim().length > 0;
    els.clearSearchBtn.classList.toggle("hidden", !isSearching);

    if (isSearching) {
      els.searchResultsView.classList.remove("hidden");
      els.homeView.classList.add("hidden");
      els.detailView.classList.add("hidden");
      renderSearchResults();
      return;
    }

    els.searchResultsView.classList.add("hidden");

    if (state.view === "detail") {
      els.homeView.classList.add("hidden");
      els.detailView.classList.remove("hidden");
      renderDetailView();
    } else {
      els.detailView.classList.add("hidden");
      els.homeView.classList.remove("hidden");
      renderHomeView();
    }
  }

  function renderHomeView() {
    const canEdit = isAdminLoggedIn() && state.editMode;
    els.editAppTitleBtn.classList.toggle("hidden", !canEdit);
    els.editModeBanner.classList.toggle("hidden", !canEdit);

    if (!appData.sections.length) {
      const adminHint = isAdminLoggedIn()
        ? `<p style="margin-top:8px;">Attiva <strong>Modifica</strong> in alto e premi <strong>+ Nuova Sezione</strong> per iniziare.</p>`
        : "";
      els.sectionsGrid.innerHTML = `
        <div class="empty-state">
          <p>Nessuna sezione disponibile al momento.</p>
          ${adminHint}
        </div>
      `;
      return;
    }

    els.sectionsGrid.innerHTML = appData.sections
      .map((sec, idx) => {
        const tabButtons = sec.tabs.length
          ? sec.tabs
              .map(
                (tab, tIdx) => `
                  <button
                    type="button"
                    class="${tIdx === 0 ? "btn-primary" : "btn-outline"}"
                    data-action="open-tab"
                    data-section-id="${sec.id}"
                    data-tab-id="${tab.id}"
                  >
                    ${escapeHtml(tab.name)}
                  </button>
                `
              )
              .join("")
          : `
            <button
              type="button"
              class="btn-primary"
              data-action="open-section"
              data-section-id="${sec.id}"
            >
              Apri sezione
            </button>
          `;

        const focusBlock = sec.focus && sec.focus.trim()
          ? `
            <div class="focus-link-wrap">
              <button
                type="button"
                class="focus-link"
                data-action="open-focus"
                data-section-id="${sec.id}"
              >
                LEGGI FOCUS →
              </button>
            </div>
          `
          : "";

        const editBar = canEdit
          ? `
            <div class="card-edit-bar">
              <div class="inline-actions">
                <button type="button" class="btn-small-outline" data-action="move-sec-up" data-index="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                <button type="button" class="btn-small-outline" data-action="move-sec-down" data-index="${idx}" ${idx === appData.sections.length - 1 ? "disabled" : ""}>↓</button>
              </div>
              <div class="inline-actions">
                <button type="button" class="btn-small-outline" data-action="edit-section" data-section-id="${sec.id}">Modifica</button>
                <button type="button" class="btn-small-danger" data-action="delete-section" data-section-id="${sec.id}">Elimina</button>
              </div>
            </div>
          `
          : "";

        return `
          <article class="section-card">
            <h3 class="section-card-title">${escapeHtml(sec.title)}</h3>
            <div class="section-card-actions">
              ${tabButtons}
              ${focusBlock}
              ${editBar}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderDetailView() {
    const canEdit = isAdminLoggedIn() && state.editMode;
    const section = getActiveSection();
    if (!section) {
      openHome(false);
      return;
    }

    const activeTab = getActiveTab(section);
    state.activeTabId = activeTab ? activeTab.id : null;

    els.detailSectionTitle.textContent = section.title;
    els.detailFocusBtn.classList.toggle("hidden", !(section.focus && section.focus.trim()));

    els.addTabBtn.classList.toggle("hidden", !canEdit);
    els.addItemBtn.classList.toggle("hidden", !canEdit || !activeTab);
    els.tabEditControls.classList.toggle("hidden", !canEdit || !activeTab);

    if (activeTab) {
      els.activeTabLabel.textContent = `Tab attiva: ${activeTab.name}`;
    }

    // Tabs Bar
    els.tabsBar.innerHTML = section.tabs
      .map(
        (tab) => `
          <button
            type="button"
            role="tab"
            aria-selected="${tab.id === state.activeTabId}"
            class="tab-btn ${tab.id === state.activeTabId ? "active" : ""}"
            data-action="select-tab"
            data-tab-id="${tab.id}"
          >
            ${escapeHtml(tab.name)}
          </button>
        `
      )
      .join("");

    // Accordion List
    if (!activeTab) {
      els.toggleAllAccordionBtn.classList.add("hidden");
      els.accordionList.innerHTML = `
        <div class="empty-state">
          Nessun contenuto disponibile in questa sezione.${
            isAdminLoggedIn() ? " Attiva <strong>Modifica</strong> e aggiungi una tab." : ""
          }
        </div>
      `;
      return;
    }

    const items = activeTab.items || [];
    els.toggleAllAccordionBtn.classList.toggle("hidden", items.length === 0);

    const allOpen = items.length > 0 && items.every((i) => state.openItemIds.has(i.id));
    els.toggleAllAccordionBtn.textContent = allOpen ? "Chiudi tutto" : "Espandi tutto";

    if (!items.length) {
      els.accordionList.innerHTML = `
        <div class="empty-state">
          Nessuna voce disponibile in questa tab.${
            canEdit
              ? " Premi <strong>+ Nuova Voce</strong> per aggiungerne una."
              : isAdminLoggedIn()
                ? " Attiva <strong>Modifica</strong> per inserire contenuti."
                : ""
          }
        </div>
      `;
      return;
    }

    els.accordionList.innerHTML = items
      .map((item, idx) => {
        const isOpen = state.openItemIds.has(item.id);
        const editControls = canEdit
          ? `
            <div class="accordion-edit-controls">
              <button type="button" class="btn-small-outline" data-action="move-item-up" data-index="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
              <button type="button" class="btn-small-outline" data-action="move-item-down" data-index="${idx}" ${idx === items.length - 1 ? "disabled" : ""}>↓</button>
              <button type="button" class="btn-small-outline" data-action="edit-item" data-item-id="${item.id}">Modifica</button>
              <button type="button" class="btn-small-danger" data-action="delete-item" data-item-id="${item.id}">Elimina</button>
            </div>
          `
          : "";

        return `
          <div class="accordion-item ${isOpen ? "open" : ""}" data-item-id="${item.id}">
            <button
              type="button"
              class="accordion-header"
              aria-expanded="${isOpen}"
              data-action="toggle-item"
              data-item-id="${item.id}"
            >
              <span class="accordion-title">${escapeHtml(item.title)}</span>
              <span class="accordion-chevron" aria-hidden="true">⌄</span>
            </button>
            <div class="accordion-body">${formatContentWithLinks(item.content)}</div>
            ${editControls}
          </div>
        `;
      })
      .join("");
  }

  function renderSearchResults() {
    const q = state.searchQuery.trim();
    const qLower = q.toLowerCase();
    const results = [];

    for (const sec of appData.sections) {
      if (
        sec.title.toLowerCase().includes(qLower) ||
        (sec.focus && sec.focus.toLowerCase().includes(qLower))
      ) {
        results.push({
          type: "section",
          sectionId: sec.id,
          breadcrumb: "Sezione",
          title: sec.title,
          snippetSource: sec.focus || "Apri questa sezione"
        });
      }

      for (const tab of sec.tabs) {
        for (const item of tab.items) {
          if (
            item.title.toLowerCase().includes(qLower) ||
            item.content.toLowerCase().includes(qLower) ||
            tab.name.toLowerCase().includes(qLower)
          ) {
            results.push({
              type: "item",
              sectionId: sec.id,
              tabId: tab.id,
              itemId: item.id,
              breadcrumb: `${sec.title} › ${tab.name}`,
              title: item.title,
              snippetSource: item.content
            });
          }
        }
      }
    }

    els.searchResultsCount.textContent = `${results.length} ${
      results.length === 1 ? "risultato" : "risultati"
    } per "${q}"`;

    if (!results.length) {
      els.searchResultsList.innerHTML = `
        <div class="empty-state">
          Nessun contenuto trovato per <strong>"${escapeHtml(q)}"</strong>.
        </div>
      `;
      return;
    }

    els.searchResultsList.innerHTML = results
      .map(
        (res, idx) => `
          <div class="search-result-card" data-result-index="${idx}">
            <div class="search-breadcrumb">${escapeHtml(res.breadcrumb)}</div>
            <div class="search-result-title">${highlightMatch(res.title, q)}</div>
            <div class="search-result-snippet">${buildSnippet(res.snippetSource, q)}</div>
          </div>
        `
      )
      .join("");

    els.searchResultsList.onclick = (e) => {
      const card = e.target.closest(".search-result-card");
      if (!card) return;
      const res = results[Number(card.dataset.resultIndex)];
      if (!res) return;

      state.searchQuery = "";
      els.globalSearchInput.value = "";
      if (res.type === "item") {
        openSection(res.sectionId, res.tabId, res.itemId, true);
      } else {
        openSection(res.sectionId, null, null, true);
      }
    };
  }

  // --- Gestione Modali ---

  function openModal(title, bodyHtml, footerButtons) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = bodyHtml;
    els.modalFooter.innerHTML = "";

    footerButtons.forEach((btnCfg) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = btnCfg.className || "btn-small-outline";
      btn.textContent = btnCfg.label;
      if (btnCfg.id) btn.id = btnCfg.id;
      btn.addEventListener("click", btnCfg.onClick);
      els.modalFooter.appendChild(btn);
    });

    els.modalOverlay.classList.remove("hidden");
    const firstInput = els.modalBody.querySelector("input, textarea");
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    els.modalOverlay.classList.add("hidden");
  }

  function openAdminLoginModal() {
    if (!isCloudConfigured()) {
      openModal(
        "Configurazione Supabase mancante",
        `
          <p class="muted-text">
            Per attivare l'accesso Amministratore e la sincronizzazione tra utenti, apri il file
            <strong>app.js</strong> e inserisci <code>SUPABASE_URL</code> e <code>SUPABASE_PUBLISHABLE_KEY</code> nelle prime righe.
          </p>
        `,
        [{ label: "Chiudi", className: "btn-primary btn-sm", onClick: closeModal }]
      );
      return;
    }

    const doLogin = async () => {
      const email = document.getElementById("fAdminEmail").value.trim();
      const password = document.getElementById("fAdminPassword").value;
      const errorBox = document.getElementById("adminLoginError");
      const submitBtn = document.getElementById("adminLoginSubmitBtn");

      if (!email || !password) {
        errorBox.textContent = "Inserisci sia email che password.";
        errorBox.classList.remove("hidden");
        return;
      }

      errorBox.classList.add("hidden");
      submitBtn.disabled = true;
      submitBtn.textContent = "Accesso...";

      try {
        await supabaseSignIn(email, password);
        closeModal();
        render();
        await syncFromCloud(true);
      } catch (err) {
        errorBox.textContent = err.message || "Errore durante l'accesso.";
        errorBox.classList.remove("hidden");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Accedi";
        }
      }
    };

    openModal(
      "Accesso Amministratore",
      `
        <form id="adminLoginForm">
          <div id="adminLoginError" class="auth-error hidden"></div>
          <div class="form-group">
            <label for="fAdminEmail">Email Admin</label>
            <input type="email" id="fAdminEmail" autocomplete="username" placeholder="nome@esempio.it" required>
          </div>
          <div class="form-group">
            <label for="fAdminPassword">Password</label>
            <input type="password" id="fAdminPassword" autocomplete="current-password" placeholder="••••••••" required>
          </div>
        </form>
      `,
      [
        { label: "Annulla", onClick: closeModal },
        {
          id: "adminLoginSubmitBtn",
          label: "Accedi",
          className: "btn-primary btn-sm",
          onClick: doLogin
        }
      ]
    );

    const form = document.getElementById("adminLoginForm");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      doLogin();
    });
  }

  function openFocusModal(section) {
    openModal(
      `Focus — ${section.title}`,
      `<div class="focus-text-content">${formatContentWithLinks(section.focus || "")}</div>`,
      [{ label: "Chiudi", className: "btn-primary btn-sm", onClick: closeModal }]
    );
  }

  function openAppTitleModal() {
    openModal(
      "Rinomina Applicazione",
      `
        <div class="form-group">
          <label for="fAppTitle">Nome mostrato nell'intestazione</label>
          <input type="text" id="fAppTitle" value="${escapeHtml(appData.appTitle)}">
        </div>
      `,
      [
        { label: "Annulla", onClick: closeModal },
        {
          label: "Salva",
          className: "btn-primary btn-sm",
          onClick: () => {
            const val = document.getElementById("fAppTitle").value.trim();
            if (!val) return;
            appData.appTitle = val;
            saveData();
            closeModal();
            render();
          }
        }
      ]
    );
  }

  function openSectionModal(existingSection = null) {
    const isEdit = Boolean(existingSection);
    openModal(
      isEdit ? "Modifica Sezione" : "Nuova Sezione",
      `
        <div class="form-group">
          <label for="fSecTitle">Titolo della sezione</label>
          <input type="text" id="fSecTitle" placeholder="Es. Riforme e Procedure" value="${escapeHtml(existingSection?.title || "")}">
        </div>
        <div class="form-group">
          <label for="fSecFocus">Testo Focus (opzionale — compare come 'Leggi Focus')</label>
          <textarea id="fSecFocus" placeholder="Note introduttive o sintesi generale...">${escapeHtml(existingSection?.focus || "")}</textarea>
        </div>
        ${
          !isEdit
            ? `
              <div class="form-group">
                <label for="fSecDefaultTabs">Tab iniziali (separate da virgola)</label>
                <input type="text" id="fSecDefaultTabs" value="Vedi Azioni, Vedi Risorse">
              </div>
            `
            : ""
        }
      `,
      [
        { label: "Annulla", onClick: closeModal },
        {
          label: "Salva",
          className: "btn-primary btn-sm",
          onClick: () => {
            const title = document.getElementById("fSecTitle").value.trim();
            const focus = document.getElementById("fSecFocus").value.trim();
            if (!title) {
              alert("Inserisci un titolo per la sezione.");
              return;
            }

            if (isEdit) {
              existingSection.title = title;
              existingSection.focus = focus;
            } else {
              const rawTabs = document.getElementById("fSecDefaultTabs").value;
              const tabNames = rawTabs
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean);
              const tabs = (tabNames.length ? tabNames : ["Dettagli"]).map((name) => ({
                id: uid("tab"),
                name,
                items: []
              }));

              appData.sections.push({
                id: uid("sec"),
                title,
                focus,
                tabs
              });
            }

            saveData();
            closeModal();
            render();
          }
        }
      ]
    );
  }

  function openTabModal(existingTab = null) {
    const section = getActiveSection();
    if (!section) return;
    const isEdit = Boolean(existingTab);

    openModal(
      isEdit ? "Rinomina Tab" : "Nuova Tab",
      `
        <div class="form-group">
          <label for="fTabName">Nome della Tab (appare anche come pulsante nella Home)</label>
          <input type="text" id="fTabName" placeholder="Es. Normativa" value="${escapeHtml(existingTab?.name || "")}">
        </div>
      `,
      [
        { label: "Annulla", onClick: closeModal },
        {
          label: "Salva",
          className: "btn-primary btn-sm",
          onClick: () => {
            const name = document.getElementById("fTabName").value.trim();
            if (!name) {
              alert("Inserisci un nome per la tab.");
              return;
            }
            if (isEdit) {
              existingTab.name = name;
            } else {
              const newTab = { id: uid("tab"), name, items: [] };
              section.tabs.push(newTab);
              state.activeTabId = newTab.id;
            }
            saveData();
            closeModal();
            render();
          }
        }
      ]
    );
  }

  function openItemModal(existingItem = null) {
    const section = getActiveSection();
    const tab = getActiveTab(section);
    if (!tab) return;
    const isEdit = Boolean(existingItem);

    openModal(
      isEdit ? "Modifica Voce" : "Nuova Voce",
      `
        <div class="form-group">
          <label for="fItemTitle">Titolo cliccabile</label>
          <input type="text" id="fItemTitle" placeholder="Es. Articolo 15 - Scadenze" value="${escapeHtml(existingItem?.title || "")}">
        </div>
        <div class="form-group">
          <label for="fItemContent">Contenuto dettagliato (supporta a capo e link https://...)</label>
          <textarea id="fItemContent" placeholder="Inserisci tutte le informazioni da consultare...">${escapeHtml(existingItem?.content || "")}</textarea>
        </div>
      `,
      [
        { label: "Annulla", onClick: closeModal },
        {
          label: "Salva",
          className: "btn-primary btn-sm",
          onClick: () => {
            const title = document.getElementById("fItemTitle").value.trim();
            const content = document.getElementById("fItemContent").value.trim();
            if (!title) {
              alert("Inserisci un titolo per la voce.");
              return;
            }
            if (isEdit) {
              existingItem.title = title;
              existingItem.content = content;
            } else {
              const newItem = { id: uid("item"), title, content };
              tab.items.push(newItem);
              state.openItemIds.add(newItem.id);
            }
            saveData();
            closeModal();
            render();
          }
        }
      ]
    );
  }

  function openBackupModal() {
    if (!isAdminLoggedIn()) return;

    openModal(
      "Backup e Gestione Dati",
      `
        <div class="backup-stack">
          <p class="muted-text">
            Account Admin connesso: <strong>${escapeHtml(authSession?.email || "")}</strong>.<br>
            Ogni modifica viene pubblicata automaticamente per tutti gli utenti. Usa i pulsanti qui sotto per scaricare o ripristinare un backup completo.
          </p>
          <button id="doExportBtn" class="btn-primary" type="button">⬇️ Esporta Backup (.json)</button>
          <button id="doImportBtn" class="btn-outline" type="button">⬆️ Importa Backup (.json)</button>
          <button id="doResetDemoBtn" class="btn-small-danger" type="button" style="padding:10px;">Ripristina dati di esempio</button>
        </div>
      `,
      [{ label: "Chiudi", onClick: closeModal }]
    );

    document.getElementById("doExportBtn").onclick = () => {
      const blob = new Blob([JSON.stringify(appData, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `archivio-rapido-backup-${today}.json`;
      a.click();
      URL.revokeObjectURL(url);
    };

    document.getElementById("doImportBtn").onclick = () => {
      els.importFileInput.value = "";
      els.importFileInput.click();
    };

    document.getElementById("doResetDemoBtn").onclick = () => {
      if (!confirm("Vuoi sostituire i dati pubblicati con quelli di esempio iniziali?")) return;
      appData = structuredClone(DEFAULT_DATA);
      saveData();
      closeModal();
      openHome(false);
    };
  }

  // --- Event Listeners ---

  els.brandHomeTrigger.addEventListener("click", () => {
    state.searchQuery = "";
    els.globalSearchInput.value = "";
    openHome(true);
  });

  els.adminAuthBtn.addEventListener("click", () => {
    if (isAdminLoggedIn()) {
      if (confirm("Vuoi uscire dalla modalità Amministratore su questo dispositivo?")) {
        clearAdminSession();
        setSyncStatus("Archivio aggiornato");
      }
    } else {
      openAdminLoginModal();
    }
  });

  els.toggleEditBtn.addEventListener("click", () => {
    if (!isAdminLoggedIn()) return;
    state.editMode = !state.editMode;
    render();
  });

  els.backupMenuBtn.addEventListener("click", openBackupModal);
  els.editAppTitleBtn.addEventListener("click", openAppTitleModal);
  els.addSectionBtn.addEventListener("click", () => openSectionModal(null));
  els.backToHomeBtn.addEventListener("click", () => openHome(true));

  els.detailFocusBtn.addEventListener("click", () => {
    const sec = getActiveSection();
    if (sec) openFocusModal(sec);
  });

  els.addTabBtn.addEventListener("click", () => openTabModal(null));
  els.renameTabBtn.addEventListener("click", () => {
    const tab = getActiveTab(getActiveSection());
    if (tab) openTabModal(tab);
  });

  els.deleteTabBtn.addEventListener("click", () => {
    if (!isAdminLoggedIn()) return;
    const sec = getActiveSection();
    const tab = getActiveTab(sec);
    if (!sec || !tab) return;
    if (!confirm(`Eliminare la tab "${tab.name}" e tutte le sue voci?`)) return;
    sec.tabs = sec.tabs.filter((t) => t.id !== tab.id);
    state.activeTabId = sec.tabs[0]?.id || null;
    saveData();
    render();
  });

  els.addItemBtn.addEventListener("click", () => openItemModal(null));

  els.toggleAllAccordionBtn.addEventListener("click", () => {
    const tab = getActiveTab(getActiveSection());
    if (!tab) return;
    const allOpen = tab.items.every((i) => state.openItemIds.has(i.id));
    state.openItemIds.clear();
    if (!allOpen) {
      tab.items.forEach((i) => state.openItemIds.add(i.id));
    }
    renderDetailView();
  });

  // Ricerca globale live
  els.globalSearchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    render();
  });

  const clearSearch = () => {
    state.searchQuery = "";
    els.globalSearchInput.value = "";
    render();
  };
  els.clearSearchBtn.addEventListener("click", clearSearch);
  els.closeSearchViewBtn.addEventListener("click", clearSearch);

  // Delegazione eventi griglia Home
  els.sectionsGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, sectionId, tabId, index } = btn.dataset;

    if (action === "open-tab") {
      openSection(sectionId, tabId, null, true);
    } else if (action === "open-section") {
      openSection(sectionId, null, null, true);
    } else if (action === "open-focus") {
      const sec = appData.sections.find((s) => s.id === sectionId);
      if (sec) openFocusModal(sec);
    } else if (isAdminLoggedIn() && action === "edit-section") {
      const sec = appData.sections.find((s) => s.id === sectionId);
      if (sec) openSectionModal(sec);
    } else if (isAdminLoggedIn() && action === "delete-section") {
      const sec = appData.sections.find((s) => s.id === sectionId);
      if (!sec) return;
      if (!confirm(`Eliminare la sezione "${sec.title}" e tutto il suo contenuto?`)) return;
      appData.sections = appData.sections.filter((s) => s.id !== sectionId);
      saveData();
      render();
    } else if (isAdminLoggedIn() && action === "move-sec-up") {
      if (moveArrayItem(appData.sections, Number(index), -1)) {
        saveData();
        render();
      }
    } else if (isAdminLoggedIn() && action === "move-sec-down") {
      if (moveArrayItem(appData.sections, Number(index), 1)) {
        saveData();
        render();
      }
    }
  });

  // Delegazione eventi barra Tab
  els.tabsBar.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action='select-tab']");
    if (!btn) return;
    state.activeTabId = btn.dataset.tabId;
    state.openItemIds.clear();
    renderDetailView();
  });

  // Delegazione eventi Accordion
  els.accordionList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, itemId, index } = btn.dataset;
    const tab = getActiveTab(getActiveSection());
    if (!tab) return;

    if (action === "toggle-item") {
      if (state.openItemIds.has(itemId)) {
        state.openItemIds.delete(itemId);
      } else {
        state.openItemIds.add(itemId);
      }
      renderDetailView();
    } else if (isAdminLoggedIn() && action === "edit-item") {
      const item = tab.items.find((i) => i.id === itemId);
      if (item) openItemModal(item);
    } else if (isAdminLoggedIn() && action === "delete-item") {
      const item = tab.items.find((i) => i.id === itemId);
      if (!item) return;
      if (!confirm(`Eliminare la voce "${item.title}"?`)) return;
      tab.items = tab.items.filter((i) => i.id !== itemId);
      state.openItemIds.delete(itemId);
      saveData();
      renderDetailView();
    } else if (isAdminLoggedIn() && action === "move-item-up") {
      if (moveArrayItem(tab.items, Number(index), -1)) {
        saveData();
        renderDetailView();
      }
    } else if (isAdminLoggedIn() && action === "move-item-down") {
      if (moveArrayItem(tab.items, Number(index), 1)) {
        saveData();
        renderDetailView();
      }
    }
  });

  // Importazione file JSON (solo Admin)
  els.importFileInput.addEventListener("change", (e) => {
    if (!isAdminLoggedIn()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!imported || !Array.isArray(imported.sections)) {
          throw new Error("Formato non valido");
        }
        if (!confirm("Importare questo backup? I dati pubblicati per tutti gli utenti verranno sostituiti.")) return;
        appData = imported;
        saveData();
        closeModal();
        openHome(false);
        alert("Backup importato e pubblicato con successo.");
      } catch {
        alert("Il file selezionato non è un backup JSON valido.");
      }
    };
    reader.readAsText(file);
  });

  // Chiusura modale
  els.modalCloseBtn.addEventListener("click", closeModal);
  els.modalOverlay.addEventListener("click", (e) => {
    if (e.target === els.modalOverlay) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  // Sincronizzazione automatica al ritorno sulla scheda o al ripristino della rete
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      syncFromCloud(false);
    }
  });
  window.addEventListener("focus", () => syncFromCloud(false));
  window.addEventListener("online", () => syncFromCloud(true));

  // Registrazione Service Worker per funzionamento offline e installazione PWA
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Avvio
  history.replaceState({ view: "home" }, "");
  render();
  syncFromCloud(true);
})();
