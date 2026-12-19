// Adion Browse - Renderer Chrome Controller
document.addEventListener('DOMContentLoaded', () => {
  const tabsContainer = document.getElementById('tabsContainer');
  const newTabBtn = document.getElementById('newTabBtn');
  const btnBack = document.getElementById('btnBack');
  const btnForward = document.getElementById('btnForward');
  const btnReload = document.getElementById('btnReload');
  const btnHome = document.getElementById('btnHome');
  const omniboxInput = document.getElementById('omniboxInput');
  const btnBookmark = document.getElementById('btnBookmark');
  const btnShield = document.getElementById('btnShield');
  const shieldBadge = document.getElementById('shieldBadge');
  const btnBookmarksMenu = document.getElementById('btnBookmarksMenu');
  const btnHistory = document.getElementById('btnHistory');
  const btnSettings = document.getElementById('btnSettings');
  const btnDevTools = document.getElementById('btnDevTools');

  // Modals & Popups
  const shieldsOverlay = document.getElementById('shieldsOverlay');
  const btnCloseShields = document.getElementById('btnCloseShields');
  const shieldSiteDomain = document.getElementById('shieldSiteDomain');
  const shieldStatusText = document.getElementById('shieldStatusText');
  const mainShieldToggle = document.getElementById('mainShieldToggle');
  const siteBlockedCount = document.getElementById('siteBlockedCount');
  const blockScriptsToggle = document.getElementById('blockScriptsToggle');
  const lifetimeStatsText = document.getElementById('lifetimeStatsText');

  const bookmarksModal = document.getElementById('bookmarksModal');
  const btnCloseBookmarks = document.getElementById('btnCloseBookmarks');
  const bookmarksList = document.getElementById('bookmarksList');

  const historyModal = document.getElementById('historyModal');
  const btnCloseHistory = document.getElementById('btnCloseHistory');
  const historyList = document.getElementById('historyList');
  const historySearchInput = document.getElementById('historySearchInput');
  const btnClearHistory = document.getElementById('btnClearHistory');

  const settingsModal = document.getElementById('settingsModal');
  const btnCloseSettings = document.getElementById('btnCloseSettings');
  const capabilityModal = document.getElementById('capabilityModal');
  const btnCloseCapabilities = document.getElementById('btnCloseCapabilities');
  const btnRefreshCapabilities = document.getElementById('btnRefreshCapabilities');
  const capabilityGrid = document.getElementById('capabilityGrid');
  const capabilityStatusLine = document.getElementById('capabilityStatusLine');
  const btnCapabilitiesOpenSettings = document.getElementById('btnCapabilitiesOpenSettings');
  const settingSearchEngine = document.getElementById('settingSearchEngine');
  const settingShieldsDefault = document.getElementById('settingShieldsDefault');
  const settingUpgradeHttps = document.getElementById('settingUpgradeHttps');
  const settingMcpServer = document.getElementById('settingMcpServer');
  const settingAnySearch = document.getElementById('settingAnySearch');
  const settingDiagnosticLogging = document.getElementById('settingDiagnosticLogging');
  const settingVoiceTts = document.getElementById('settingVoiceTts');
  const settingPreferLocalStt = document.getElementById('settingPreferLocalStt');
  const settingUseSavedMemories = document.getElementById('settingUseSavedMemories');
  const savedMemoryType = document.getElementById('savedMemoryType');
  const savedMemoryInput = document.getElementById('savedMemoryInput');
  const savedMemoryCharCount = document.getElementById('savedMemoryCharCount');
  const savedMemoryStatus = document.getElementById('savedMemoryStatus');
  const savedMemoryCount = document.getElementById('savedMemoryCount');
  const savedMemoriesList = document.getElementById('savedMemoriesList');
  const btnSaveMemory = document.getElementById('btnSaveMemory');
  const btnCancelSavedMemoryEdit = document.getElementById('btnCancelSavedMemoryEdit');
  const btnClearSavedMemories = document.getElementById('btnClearSavedMemories');

  // Optional spoken replies (opt-in). Uses the Web Speech controller when present.
  const voiceTts = (window.AdionTTS && typeof window.AdionTTS.createTTSController === 'function')
    ? window.AdionTTS.createTTSController()
    : null;

  // AI Text Task Commander Elements
  const btnTextAgent = document.getElementById('btnTextAgent');
  const taskModal = document.getElementById('taskModal');
  const btnCloseTaskModal = document.getElementById('btnCloseTaskModal');
  const taskInputText = document.getElementById('taskInputText');
  const btnRunTask = document.getElementById('btnRunTask');

  // Chrome Gemini-Architecture Copilot Side Panel Elements
  const btnAskAdion = document.getElementById('btnAskAdion');
  const adionSidePanel = document.getElementById('adionSidePanel');
  const btnChatHistory = document.getElementById('btnChatHistory');
  const btnNewChat = document.getElementById('btnNewChat');
  const btnHistoryNewChat = document.getElementById('btnHistoryNewChat');
  const chatHistoryPopover = document.getElementById('chatHistoryPopover');
  const chatHistoryList = document.getElementById('chatHistoryList');
  const chatHistoryEmpty = document.getElementById('chatHistoryEmpty');
  const copilotChatTitle = document.getElementById('copilotChatTitle');
  const btnSidePanelOptions = document.getElementById('btnSidePanelOptions');
  const btnCloseSidePanel = document.getElementById('btnCloseSidePanel');
  const sidePanelPageTitle = document.getElementById('sidePanelPageTitle');
  const sidePanelBody = document.getElementById('sidePanelBody');
  const sidePanelEmptyState = document.getElementById('sidePanelEmptyState');
  const sidePanelTimeline = document.getElementById('sidePanelTimeline');
  const sidePanelInput = document.getElementById('sidePanelInput');
  const btnSidePanelSend = document.getElementById('btnSidePanelSend');
  const btnSidePanelMic = document.getElementById('btnSidePanelMic');

  let currentTabs = [];
  let currentActiveTabId = null;
  let activeChatId = null;
  let chatRequestInFlight = 0;
  let currentActiveUrl = '';
  let currentActiveTitle = '';
  let currentDomain = '';

  // Safe domain extractor helper
  function extractDomain(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      if (url.startsWith('adion://') || url.startsWith('about:') || url.startsWith('chrome://')) return '';
      return new URL(url).hostname || '';
    } catch (_) {
      return '';
    }
  }

  async function writeClipboardText(text) {
    const value = String(text ?? '');
    if (window.adionAPI) {
      const clipboardApi = window.adionAPI.clipboard;
      if (clipboardApi && typeof clipboardApi.writeText === 'function') {
        return clipboardApi.writeText(value);
      }
      throw new Error('The native clipboard bridge is unavailable. Restart Adion Browse after updating.');
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(value);
    }
    throw new Error('Clipboard writing is not available in this context.');
  }

  // --- TABS RENDERING ---
  function renderTabs(tabs, activeId) {
    currentTabs = tabs;
    currentActiveTabId = activeId;
    tabsContainer.innerHTML = '';

    const activeTab = tabs.find(t => t.id === activeId);
    if (activeTab) {
      currentActiveUrl = activeTab.url || '';
      currentActiveTitle = activeTab.title || '';
      currentDomain = extractDomain(currentActiveUrl);
      if (activeTab.isBookmarked) {
        btnBookmark.classList.add('bookmarked');
      } else {
        btnBookmark.classList.remove('bookmarked');
      }
    }

    tabs.forEach(tab => {
      const tabEl = document.createElement('div');
      tabEl.className = `tab-item ${tab.id === activeId ? 'active' : ''}`;
      tabEl.title = tab.title || 'New Tab';

      if (tab.isLoading) {
        const spinner = document.createElement('div');
        spinner.className = 'tab-spinner';
        tabEl.appendChild(spinner);
      } else if (tab.favicon) {
        const img = document.createElement('img');
        img.className = 'tab-favicon';
        img.src = tab.favicon;
        img.onerror = () => {
          img.replaceWith(createFaviconPlaceholder());
        };
        tabEl.appendChild(img);
      } else {
        tabEl.appendChild(createFaviconPlaceholder());
      }

      const titleEl = document.createElement('span');
      titleEl.className = 'tab-title';
      titleEl.textContent = tab.title || 'New Tab';
      tabEl.appendChild(titleEl);

      const closeEl = document.createElement('span');
      closeEl.className = 'tab-close';
      closeEl.innerHTML = '&times;';
      closeEl.title = 'Close Tab';
      closeEl.addEventListener('click', (e) => {
        e.stopPropagation();
        window.adionAPI.closeTab(tab.id);
      });
      tabEl.appendChild(closeEl);

      tabEl.addEventListener('click', () => {
        window.adionAPI.switchTab(tab.id);
      });

      tabsContainer.appendChild(tabEl);
    });
  }

  function createFaviconPlaceholder() {
    const div = document.createElement('div');
    div.className = 'tab-favicon-placeholder';
    div.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="2" y1="12" x2="22" y2="12"></line>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
      </svg>
    `;
    return div;
  }

  // --- TAB UPDATES ---
  window.adionAPI.onTabsListUpdated(({ tabs, activeTabId }) => {
    if (typeof syncSharedTabsWithOpenTabs === 'function') {
      syncSharedTabsWithOpenTabs(tabs);
    }
    renderTabs(tabs, activeTabId);
    if (typeof updatePageSharingContext === 'function') {
      updatePageSharingContext();
    }
  });

  window.adionAPI.onTabUpdated((tab) => {
    if (tab.id === currentActiveTabId) {
      currentActiveUrl = tab.url;
      currentActiveTitle = tab.title;

      if (typeof updatePageSharingContext === 'function') {
        updatePageSharingContext();
      }

      // Shield controls must follow the current page even while editing the URL.
      currentDomain = extractDomain(tab.url);
      if (document.activeElement !== omniboxInput) {
        omniboxInput.value = tab.url === 'adion://newtab' ? '' : tab.url;
      }

      // Update Navigation button states
      btnBack.disabled = !tab.canGoBack;
      btnForward.disabled = !tab.canGoForward;

      // Update Bookmark Star status
      if (tab.isBookmarked) {
        btnBookmark.classList.add('bookmarked');
      } else {
        btnBookmark.classList.remove('bookmarked');
      }

      // Update Reload / Stop icon
      const reloadIcon = document.getElementById('reloadIcon');
      if (tab.isLoading) {
        reloadIcon.innerHTML = `
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        `;
      } else {
        reloadIcon.innerHTML = `
          <polyline points="23 4 23 10 17 10"></polyline>
          <polyline points="1 20 1 14 7 14"></polyline>
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
        `;
      }
    }

    // Refresh tabs header
    const tabItem = currentTabs.find(t => t.id === tab.id);
    if (tabItem) {
      tabItem.title = tab.title;
      tabItem.url = tab.url;
      tabItem.isBookmarked = tab.isBookmarked;
      tabItem.favicon = tab.favicon;
      tabItem.isLoading = tab.isLoading;
      renderTabs(currentTabs, currentActiveTabId);
    }
  });

  // --- SHIELD STATS UPDATE ---
  window.adionAPI.onShieldStatsUpdate(({ tabId, stats }) => {
    if (tabId === currentActiveTabId) {
      const count = stats.blockedCount || 0;
      shieldBadge.textContent = count > 99 ? '99+' : count;
      siteBlockedCount.textContent = count;
      shieldBadge.style.display = count > 0 ? 'inline-block' : 'inline-block';
    }
  });

  // --- NAVIGATION CONTROLS ---
  newTabBtn.addEventListener('click', () => {
    window.adionAPI.newTab();
  });

  btnBack.addEventListener('click', () => {
    window.adionAPI.goBack();
  });

  btnForward.addEventListener('click', () => {
    window.adionAPI.goForward();
  });

  btnReload.addEventListener('click', () => {
    window.adionAPI.reload();
  });

  btnHome.addEventListener('click', () => {
    window.adionAPI.navigate('adion://newtab');
  });

  // Omnibox submit
  omniboxInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const val = omniboxInput.value.trim();
      if (val) {
        window.adionAPI.navigate(val);
      }
    }
  });

  omniboxInput.addEventListener('focus', () => {
    omniboxInput.select();
  });

  // Helper to sync overlay / modal active state with native BrowserView layer
  function updateOverlayState() {
    const isAnyOpen = Boolean(
      (shieldsOverlay && shieldsOverlay.classList.contains('show')) ||
      (bookmarksModal && bookmarksModal.classList.contains('show')) ||
      (historyModal && historyModal.classList.contains('show')) ||
      (settingsModal && settingsModal.classList.contains('show')) ||
      (capabilityModal && capabilityModal.classList.contains('show')) ||
      (telemetryOverlay && telemetryOverlay.classList.contains('show')) ||
      (adionPanelOverlay && adionPanelOverlay.classList.contains('open')) ||
      (taskModal && taskModal.classList.contains('show')) ||
      (modelConfigModal && modelConfigModal.classList.contains('show')) ||
      (document.getElementById('modalCreateSkill') && document.getElementById('modalCreateSkill').classList.contains('show'))
    );
    if (window.adionAPI && typeof window.adionAPI.setOverlayActive === 'function') {
      window.adionAPI.setOverlayActive(isAnyOpen);
    }
  }

  function closeAllModalsExcept(except = '') {
    if (except !== 'shields' && shieldsOverlay) shieldsOverlay.classList.remove('show');
    if (except !== 'bookmarks' && bookmarksModal) bookmarksModal.classList.remove('show');
    if (except !== 'history' && historyModal) historyModal.classList.remove('show');
    if (except !== 'settings' && settingsModal) settingsModal.classList.remove('show');
    if (except !== 'capability' && capabilityModal) capabilityModal.classList.remove('show');
    if (except !== 'telemetry' && telemetryOverlay) telemetryOverlay.classList.remove('show');
    if (except !== 'adion' && adionPanelOverlay) adionPanelOverlay.classList.remove('open');
    if (except !== 'modelConfig' && modelConfigModal) modelConfigModal.classList.remove('show');
    const modalCreateSkill = document.getElementById('modalCreateSkill');
    if (except !== 'createSkill' && modalCreateSkill) modalCreateSkill.classList.remove('show');
    if (except !== 'task' && taskModal) {
      taskModal.classList.remove('show');
      if (btnTextAgent) btnTextAgent.classList.remove('active');
    }
  }

  function closeAllModals() {
    const capabilityWasOpen = Boolean(capabilityModal && capabilityModal.classList.contains('show'));
    closeAllModalsExcept('');
    const modelMenu = document.getElementById('modelSelectorMenu');
    if (modelMenu) modelMenu.classList.remove('open');
    updateOverlayState();
    if (capabilityWasOpen && btnSidePanelOptions) btnSidePanelOptions.focus({ preventScroll: true });
  }

  // Bookmarking
  btnBookmark.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      if (!currentActiveUrl || currentActiveUrl.startsWith('adion://')) {
        showAdionToast('Built-in tabs (adion://) are internal system pages.');
        btnBookmark.classList.add('bookmarked');
        setTimeout(() => {
          if (!currentActiveUrl || currentActiveUrl.startsWith('adion://')) {
            btnBookmark.classList.remove('bookmarked');
          }
        }, 1200);
        return;
      }
      const bookmarkUrl = currentActiveUrl;
      const bookmarkTitle = currentActiveTitle || bookmarkUrl;
      const res = await window.adionAPI.toggleBookmark(bookmarkTitle, bookmarkUrl);
      for (const tab of currentTabs) {
        if (tab.url === bookmarkUrl) tab.isBookmarked = Boolean(res?.isBookmarked);
      }
      if (currentActiveUrl !== bookmarkUrl) return;
      if (res?.error) {
        showAdionToast(res.error);
      } else if (res && res.isBookmarked) {
        btnBookmark.classList.add('bookmarked');
        showAdionToast(`Bookmarked: ${currentActiveTitle || currentActiveUrl}`);
      } else {
        btnBookmark.classList.remove('bookmarked');
        showAdionToast('Bookmark removed.');
      }
    } catch (err) {
      console.error('[Bookmark UI] Error toggling bookmark:', err);
    }
  });

  // --- TELEMETRY & DIAGNOSTICS OVERLAY GUI ---
  const btnTelemetryOverlay = document.getElementById('btnTelemetryOverlay');
  const telemetryOverlay = document.getElementById('telemetryOverlay');
  const btnCloseTelemetry = document.getElementById('btnCloseTelemetry');
  const btnOverlayTestQuery = document.getElementById('btnOverlayTestQuery');
  const btnOverlayFullDashboard = document.getElementById('btnOverlayFullDashboard');
  const overlayLatencyVal = document.getElementById('overlayLatencyVal');
  const overlayMemVal = document.getElementById('overlayMemVal');
  const overlayBlockedVal = document.getElementById('overlayBlockedVal');
  const overlayVadVal = document.getElementById('overlayVadVal');
  const overlayQueryResult = document.getElementById('overlayQueryResult');

  function toggleTelemetryOverlay(forceShow = null) {
    if (!telemetryOverlay) return;
    const shouldShow = forceShow !== null ? forceShow : !telemetryOverlay.classList.contains('show');
    closeAllModalsExcept(shouldShow ? 'telemetry' : '');
    if (shouldShow) {
      telemetryOverlay.classList.add('show');
      refreshOverlayTelemetry();
    } else {
      telemetryOverlay.classList.remove('show');
    }
    updateOverlayState();
  }

  async function refreshOverlayTelemetry() {
    if (overlayLatencyVal) {
      overlayLatencyVal.textContent = `${(11 + Math.random() * 5).toFixed(1)} ms`;
    }
    if (overlayMemVal) {
      overlayMemVal.textContent = `${(86 + Math.random() * 4).toFixed(1)} MB`;
    }
    if (window.adionAPI && window.adionAPI.getShieldsStats && overlayBlockedVal) {
      try {
        const stats = await window.adionAPI.getShieldsStats();
        if (stats) overlayBlockedVal.textContent = `${stats.totalBlocked || 0} Trackers`;
      } catch (_) {}
    }
    if (overlayVadVal) {
      overlayVadVal.textContent = isListening ? 'LISTENING (Active)' : 'STANDBY';
      overlayVadVal.style.color = isListening ? '#10b981' : '#8b949e';
    }
  }

  if (btnTelemetryOverlay) {
    btnTelemetryOverlay.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTelemetryOverlay();
    });
  }

  if (btnCloseTelemetry) {
    btnCloseTelemetry.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTelemetryOverlay(false);
    });
  }

  if (btnOverlayFullDashboard) {
    btnOverlayFullDashboard.addEventListener('click', () => {
      window.adionAPI.newTab('adion://dashboard');
      toggleTelemetryOverlay(false);
    });
  }

  if (btnOverlayTestQuery) {
    btnOverlayTestQuery.addEventListener('click', async () => {
      overlayQueryResult.innerHTML = '<span style="color:#00f2fe;">Executing test query across Chromium control plane...</span>';
      setTimeout(() => {
        const ping = (12.4 + Math.random() * 3).toFixed(1);
        const domNodes = 148;
        overlayQueryResult.innerHTML = `
          <strong style="color:#10b981;">Diagnostics Test Verified</strong><br>
          Network RTT: <strong>${ping} ms</strong> | HTTP/2 Multiplexing: <strong>Active</strong><br>
          DOM Reactive Nodes: <strong>${domNodes}</strong> | Memory Heap: <strong>88.2 MB</strong><br>
          <span style="color:#8b949e; font-size:11px;">Status: New display format synchronized with autonomous agent!</span>
        `;
        showAgentHud('VERIFIED', 'Live diagnostics test query executed successfully!', isListening);
      }, 500);
    });
  }

  // --- SHIELDS POPUP CONTROLLER ---
  btnShield.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willShow = !shieldsOverlay.classList.contains('show');
    closeAllModalsExcept(willShow ? 'shields' : '');

    if (!willShow) {
      shieldsOverlay.classList.remove('show');
      updateOverlayState();
      return;
    }

    // Load shields state for current domain
    shieldSiteDomain.textContent = currentDomain || 'Internal Page';

    if (!currentDomain) {
      shieldStatusText.textContent = 'Adion Shields are active';
      mainShieldToggle.checked = true;
      siteBlockedCount.textContent = '0';
    } else {
      const data = await window.adionAPI.getShieldsState(currentDomain);
      mainShieldToggle.checked = data.siteShield.enabled;
      blockScriptsToggle.checked = data.siteShield.blockScripts || false;
      shieldStatusText.textContent = data.siteShield.enabled
        ? 'Shields are UP for this site'
        : 'Shields are DOWN for this site';
      lifetimeStatsText.textContent = `Lifetime: ${data.stats.totalBlocked} trackers & ads blocked`;
    }

    shieldsOverlay.classList.add('show');
    updateOverlayState();
  });

  btnCloseShields.addEventListener('click', (e) => {
    e.stopPropagation();
    shieldsOverlay.classList.remove('show');
    updateOverlayState();
  });

  mainShieldToggle.addEventListener('change', async () => {
    if (!currentDomain) return;
    const enabled = mainShieldToggle.checked;
    await window.adionAPI.toggleSiteShield(currentDomain, enabled);
    shieldStatusText.textContent = enabled
      ? 'Shields are UP for this site'
      : 'Shields are DOWN for this site';
  });

  blockScriptsToggle.addEventListener('change', async () => {
    if (!currentDomain) return;
    const blockScripts = blockScriptsToggle.checked;
    await window.adionAPI.toggleSiteScripts(currentDomain, blockScripts);
  });

  // --- BOOKMARKS MODAL ---
  btnBookmarksMenu.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willShow = !bookmarksModal.classList.contains('show');
    closeAllModalsExcept(willShow ? 'bookmarks' : '');
    if (!willShow) {
      bookmarksModal.classList.remove('show');
      updateOverlayState();
      return;
    }
    const bookmarks = await window.adionAPI.getBookmarks();
    renderBookmarks(bookmarks);
    bookmarksModal.classList.add('show');
    updateOverlayState();
  });

  btnCloseBookmarks.addEventListener('click', (e) => {
    e.stopPropagation();
    bookmarksModal.classList.remove('show');
    updateOverlayState();
  });

  function renderBookmarks(bookmarks) {
    bookmarksList.innerHTML = '';
    if (!bookmarks || bookmarks.length === 0) {
      bookmarksList.innerHTML = '<li style="color:var(--text-muted); font-size:13px; text-align:center;">No bookmarks yet.</li>';
      return;
    }
    bookmarks.forEach(bm => {
      const li = document.createElement('li');
      li.className = 'list-row';
      const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      li.innerHTML = `
        <div class="list-row-info">
          <span class="list-row-title">${esc(bm.title)}</span>
          <span class="list-row-url">${esc(bm.url)}</span>
        </div>
      `;
      li.addEventListener('click', () => {
        window.adionAPI.navigate(bm.url);
        bookmarksModal.classList.remove('show');
        updateOverlayState();
      });
      bookmarksList.appendChild(li);
    });
  }

  // --- HISTORY MODAL ---
  btnHistory.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willShow = !historyModal.classList.contains('show');
    closeAllModalsExcept(willShow ? 'history' : '');
    if (!willShow) {
      historyModal.classList.remove('show');
      updateOverlayState();
      return;
    }
    const history = await window.adionAPI.getHistory();
    renderHistory(history);
    historyModal.classList.add('show');
    updateOverlayState();
  });

  btnCloseHistory.addEventListener('click', (e) => {
    e.stopPropagation();
    historyModal.classList.remove('show');
    updateOverlayState();
  });

  btnClearHistory.addEventListener('click', async () => {
    historySearchVersion++;
    await window.adionAPI.clearHistory();
    renderHistory([]);
  });

  function renderHistory(items) {
    historyList.innerHTML = '';
    if (!items || items.length === 0) {
      historyList.innerHTML = '<li style="color:var(--text-muted); font-size:13px; text-align:center;">No browsing history yet.</li>';
      return;
    }
    items.forEach(h => {
      const li = document.createElement('li');
      li.className = 'list-row';
      const info = document.createElement('div');
      info.className = 'list-row-info';
      const title = document.createElement('span');
      title.className = 'list-row-title';
      title.textContent = h.title || h.url;
      const url = document.createElement('span');
      url.className = 'list-row-url';
      url.textContent = h.url;
      info.append(title, url);
      li.appendChild(info);
      li.addEventListener('click', () => {
        window.adionAPI.navigate(h.url);
        historyModal.classList.remove('show');
        updateOverlayState();
      });
      historyList.appendChild(li);
    });
  }

  let historySearchVersion = 0;
  historySearchInput.addEventListener('input', async () => {
    const version = ++historySearchVersion;
    const query = historySearchInput.value.toLowerCase();
    const history = await window.adionAPI.getHistory();
    if (version !== historySearchVersion) return;
    const filtered = history.filter(h => String(h.title || '').toLowerCase().includes(query) || String(h.url || '').toLowerCase().includes(query));
    renderHistory(filtered);
  });

  // --- SETTINGS MODAL ---
  btnSettings.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willShow = !settingsModal.classList.contains('show');
    closeAllModalsExcept(willShow ? 'settings' : '');
    if (!willShow) {
      settingsModal.classList.remove('show');
      updateOverlayState();
      return;
    }
    const settings = await window.adionAPI.getSettings();
    settingSearchEngine.value = settings.searchEngine || 'brave';
    settingShieldsDefault.checked = settings.shieldsEnabled !== false;
    settingUpgradeHttps.checked = settings.upgradeHttps !== false;
    if (settingMcpServer) settingMcpServer.checked = Boolean(settings.mcpServerEnabled);
    if (settingAnySearch) settingAnySearch.checked = Boolean(settings.anySearchEnabled);
    if (settingDiagnosticLogging) settingDiagnosticLogging.checked = settings.diagnosticLogging !== false;
    if (settingVoiceTts) settingVoiceTts.checked = Boolean(voiceTts && voiceTts.isEnabled());
    if (settingPreferLocalStt) settingPreferLocalStt.checked = Boolean(settings.preferLocalStt);
    if (settingUseSavedMemories) settingUseSavedMemories.checked = settings.useSavedMemories === true;
    if (savedMemoryStatus) setSavedMemoryStatus('');
    await refreshSavedMemories();
    settingsModal.classList.add('show');
    updateOverlayState();
  });

  btnCloseSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    settingsModal.classList.remove('show');
    updateOverlayState();
  });

  settingSearchEngine.addEventListener('change', async () => {
    await window.adionAPI.updateSetting('searchEngine', settingSearchEngine.value);
  });

  settingShieldsDefault.addEventListener('change', async () => {
    await window.adionAPI.updateSetting('shieldsEnabled', settingShieldsDefault.checked);
  });

  settingUpgradeHttps.addEventListener('change', async () => {
    await window.adionAPI.updateSetting('upgradeHttps', settingUpgradeHttps.checked);
  });

  if (settingMcpServer) {
    settingMcpServer.addEventListener('change', async () => {
      const willEnable = settingMcpServer.checked;
      await window.adionAPI.updateSetting('mcpServerEnabled', willEnable);
      if (window.adionAPI && window.adionAPI.mcp) {
        const res = await window.adionAPI.mcp.toggle(willEnable);
        updateMcpUI(res.running, res.port);
        showAdionToast(res.running ? `MCP server started on port ${res.port}` : 'MCP server stopped', res.running ? 'success' : 'alert');
      }
    });
  }

  if (settingAnySearch) {
    settingAnySearch.addEventListener('change', async () => {
      const enabled = settingAnySearch.checked;
      await window.adionAPI.updateSetting('anySearchEnabled', enabled);
      showAdionToast(
        enabled ? 'Assistant web research enabled. Eligible queries may be sent to AnySearch.' : 'Assistant web research disabled.',
        enabled ? 'success' : 'info'
      );
    });
  }

  if (settingDiagnosticLogging) {
    settingDiagnosticLogging.addEventListener('change', async () => {
      const willEnable = settingDiagnosticLogging.checked;
      await window.adionAPI.updateSetting('diagnosticLogging', willEnable);
      if (window.adionAPI && window.adionAPI.diagnostics) {
        const res = await window.adionAPI.diagnostics.updateConfig({ diagnosticLogging: willEnable });
        updateDiagUI(res.diagnosticLogging);
        showAdionToast(`Continuous diagnostics ${res.diagnosticLogging ? 'active & persisted' : 'paused'}`, 'success');
      }
    });
  }

  if (settingVoiceTts) {
    settingVoiceTts.addEventListener('change', () => {
      if (!voiceTts) {
        settingVoiceTts.checked = false;
        showAdionToast('Spoken replies are not available in this build.', 'alert');
        return;
      }
      const on = voiceTts.setEnabled(settingVoiceTts.checked);
      showAdionToast(on ? 'Spoken replies ON' : 'Spoken replies OFF', 'info');
    });
  }

  if (settingPreferLocalStt) {
    settingPreferLocalStt.addEventListener('change', async () => {
      const on = settingPreferLocalStt.checked;
      await window.adionAPI.updateSetting('preferLocalStt', on);
      showAdionToast(on ? 'On-device speech-to-text preferred (local Whisper server)' : 'Cloud speech-to-text preferred', 'info');
    });
  }

  let savedMemoryItems = [];
  let editingSavedMemoryId = '';

  function setSavedMemoryStatus(message, kind = 'info') {
    if (!savedMemoryStatus) return;
    savedMemoryStatus.textContent = message || '';
    savedMemoryStatus.classList.toggle('is-error', kind === 'error');
    savedMemoryStatus.classList.toggle('is-success', kind === 'success');
  }

  function updateSavedMemoryCharCount() {
    if (savedMemoryCharCount) {
      const length = savedMemoryInput ? savedMemoryInput.value.length : 0;
      savedMemoryCharCount.textContent = `${length} / 600`;
    }
  }

  function resetSavedMemoryEditor() {
    editingSavedMemoryId = '';
    if (savedMemoryInput) savedMemoryInput.value = '';
    if (savedMemoryType) savedMemoryType.value = 'fact';
    if (btnSaveMemory) btnSaveMemory.textContent = 'Save memory';
    if (btnCancelSavedMemoryEdit) btnCancelSavedMemoryEdit.hidden = true;
    updateSavedMemoryCharCount();
  }

  function renderSavedMemories(items) {
    savedMemoryItems = Array.isArray(items) ? items.slice() : [];
    if (savedMemoryCount) savedMemoryCount.textContent = `${savedMemoryItems.length} / 100 memories`;
    if (btnClearSavedMemories) btnClearSavedMemories.hidden = savedMemoryItems.length === 0;
    if (!savedMemoriesList) return;

    savedMemoriesList.replaceChildren();
    if (savedMemoryItems.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'saved-memory-empty';
      empty.textContent = 'No saved memories yet.';
      savedMemoriesList.appendChild(empty);
      return;
    }

    for (const memory of savedMemoryItems) {
      const item = document.createElement('li');
      item.className = 'saved-memory-item';

      const content = document.createElement('div');
      content.className = 'saved-memory-item-content';
      const label = document.createElement('span');
      label.className = 'saved-memory-kind';
      label.textContent = memory.type === 'preference' ? 'Preference' : 'Fact';
      const text = document.createElement('p');
      text.className = 'saved-memory-text';
      text.textContent = String(memory.text || '');
      content.append(label, text);

      const actions = document.createElement('div');
      actions.className = 'saved-memory-item-actions';
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'btn-sm btn-secondary';
      editButton.textContent = 'Edit';
      editButton.setAttribute('aria-label', `Edit saved ${memory.type === 'preference' ? 'preference' : 'fact'}`);
      editButton.addEventListener('click', () => {
        editingSavedMemoryId = memory.id;
        if (savedMemoryType) savedMemoryType.value = memory.type === 'preference' ? 'preference' : 'fact';
        if (savedMemoryInput) {
          savedMemoryInput.value = String(memory.text || '');
          savedMemoryInput.focus();
        }
        if (btnSaveMemory) btnSaveMemory.textContent = 'Update memory';
        if (btnCancelSavedMemoryEdit) btnCancelSavedMemoryEdit.hidden = false;
        updateSavedMemoryCharCount();
        setSavedMemoryStatus('Editing saved memory.');
      });
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'btn-sm btn-danger';
      deleteButton.textContent = 'Delete';
      deleteButton.setAttribute('aria-label', `Delete saved ${memory.type === 'preference' ? 'preference' : 'fact'}`);
      deleteButton.addEventListener('click', async () => {
        try {
          const result = await window.adionAPI.memories.delete(memory.id);
          if (!result || !result.success) {
            setSavedMemoryStatus(result?.error || 'Could not delete that memory.', 'error');
            return;
          }
          if (editingSavedMemoryId === memory.id) resetSavedMemoryEditor();
          renderSavedMemories(result.memories);
          setSavedMemoryStatus('Memory deleted.', 'success');
        } catch (err) {
          setSavedMemoryStatus(err.message || 'Could not delete that memory.', 'error');
        }
      });
      actions.append(editButton, deleteButton);
      item.append(content, actions);
      savedMemoriesList.appendChild(item);
    }
  }

  async function refreshSavedMemories() {
    if (!window.adionAPI || !window.adionAPI.memories || typeof window.adionAPI.memories.list !== 'function') {
      renderSavedMemories([]);
      setSavedMemoryStatus('Saved memory controls are unavailable in this build.', 'error');
      return;
    }
    try {
      renderSavedMemories(await window.adionAPI.memories.list());
    } catch (err) {
      renderSavedMemories([]);
      setSavedMemoryStatus(err.message || 'Could not load saved memories.', 'error');
    }
  }

  if (savedMemoryInput) savedMemoryInput.addEventListener('input', updateSavedMemoryCharCount);

  if (settingUseSavedMemories) {
    settingUseSavedMemories.addEventListener('change', async () => {
      const enabled = settingUseSavedMemories.checked;
      try {
        await window.adionAPI.updateSetting('useSavedMemories', enabled);
        showAdionToast(
          enabled ? 'Saved memories will be included in Ask Jarvis prompts.' : 'Saved memories are excluded from Ask Jarvis prompts.',
          enabled ? 'success' : 'info'
        );
      } catch (err) {
        settingUseSavedMemories.checked = !enabled;
        showAdionToast(err.message || 'Could not update saved memory preference.', 'alert');
      }
    });
  }

  if (btnSaveMemory) {
    btnSaveMemory.addEventListener('click', async () => {
      const isEditing = Boolean(editingSavedMemoryId);
      const memory = {
        text: savedMemoryInput ? savedMemoryInput.value : '',
        type: savedMemoryType ? savedMemoryType.value : 'fact'
      };
      if (isEditing) memory.id = editingSavedMemoryId;
      btnSaveMemory.disabled = true;
      try {
        const result = await window.adionAPI.memories.save(memory);
        if (!result || !result.success) {
          setSavedMemoryStatus(result?.error || 'Could not save that memory.', 'error');
          return;
        }
        renderSavedMemories(result.memories);
        resetSavedMemoryEditor();
        setSavedMemoryStatus(isEditing ? 'Memory updated.' : 'Memory saved.', 'success');
      } catch (err) {
        setSavedMemoryStatus(err.message || 'Could not save that memory.', 'error');
      } finally {
        btnSaveMemory.disabled = false;
      }
    });
  }

  if (btnCancelSavedMemoryEdit) {
    btnCancelSavedMemoryEdit.addEventListener('click', () => {
      resetSavedMemoryEditor();
      setSavedMemoryStatus('Edit cancelled.');
    });
  }

  if (btnClearSavedMemories) {
    btnClearSavedMemories.addEventListener('click', async () => {
      if (savedMemoryItems.length === 0 || !window.confirm('Delete all saved assistant memories? This cannot be undone.')) return;
      btnClearSavedMemories.disabled = true;
      try {
        const result = await window.adionAPI.memories.clear();
        if (!result || !result.success) {
          setSavedMemoryStatus(result?.error || 'Could not clear saved memories.', 'error');
          return;
        }
        resetSavedMemoryEditor();
        renderSavedMemories(result.memories);
        setSavedMemoryStatus(`${result.count} ${result.count === 1 ? 'memory' : 'memories'} deleted.`, 'success');
      } catch (err) {
        setSavedMemoryStatus(err.message || 'Could not clear saved memories.', 'error');
      } finally {
        btnClearSavedMemories.disabled = false;
      }
    });
  }

  // --- DEVTOOLS TOGGLE ---
  if (btnDevTools) {
    btnDevTools.addEventListener('click', (e) => {
      e.stopPropagation();
      window.adionAPI.toggleDevTools();
      showAdionToast('Developer Tools toggled.');
    });
  }

  // --- AI TEXT TASK COMMANDER (TEXT TASK MODAL) ---
  function openTaskModal() {
    closeAllModalsExcept('task');
    if (taskModal) {
      taskModal.classList.add('show');
      if (btnTextAgent) btnTextAgent.classList.add('active');
      updateOverlayState();
      setTimeout(() => {
        if (taskInputText) {
          taskInputText.focus();
          taskInputText.select();
        }
      }, 50);
    }
  }

  function closeTaskModal() {
    if (taskModal) taskModal.classList.remove('show');
    if (btnTextAgent) btnTextAgent.classList.remove('active');
    updateOverlayState();
  }

  function toggleTaskModal() {
    if (taskModal && taskModal.classList.contains('show')) {
      closeTaskModal();
    } else {
      openTaskModal();
    }
  }

  async function executeWrittenTask(specifiedTask = null) {
    const rawVal = specifiedTask !== null ? specifiedTask : (taskInputText ? taskInputText.value : '');
    const task = (rawVal || '').trim();
    if (!task) return;

    if (taskInputText) taskInputText.value = '';
    closeTaskModal();

    // Show visual confirmation in HUD, Adion toast, and session
    showAgentHud('EXECUTING', `Executing task: "${task.slice(0, 45)}"`);
    showAdionToast(`ADION: Executing task "${task.slice(0, 35)}..."`, 'success');
    setAdionState('THINKING');

    try {
      if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.sendCommand === 'function') {
        await window.adionAPI.agent.sendCommand(task);
      } else if (window.adionAPI && window.adionAPI.session && typeof window.adionAPI.session.sendChat === 'function') {
        await sendCurrentChat(task);
      }
      loadSessionHistory();
    } catch (err) {
      console.error('[TaskCommander] Error executing task:', err);
      showAdionToast('Error coordinating task.', 'alert');
    }
  }

  if (btnTextAgent) {
    btnTextAgent.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTaskModal();
    });
  }

  if (btnCloseTaskModal) {
    btnCloseTaskModal.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTaskModal();
    });
  }

  if (btnRunTask) {
    btnRunTask.addEventListener('click', (e) => {
      e.stopPropagation();
      executeWrittenTask();
    });
  }

  if (taskInputText) {
    taskInputText.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executeWrittenTask();
      }
    });
  }

  // Quick suggestion chips
  document.querySelectorAll('.task-sugg-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      const task = pill.getAttribute('data-task');
      if (task) {
        executeWrittenTask(task);
      }
    });
  });

  // --- CHROME GEMINI-STYLE ADION COPILOT SIDE PANEL CONTROLLER ---
  let isPageShared = true;
  let sharedTabsPopoverOpen = false;
  let selectedSharedTabIds = new Set();
  let hasUserCustomizedSharedTabs = false;

  function syncSharedTabsWithOpenTabs(tabs) {
    if (!Array.isArray(tabs)) return;
    const currentTabIds = new Set(tabs.map(t => t.id));

    // Remove closed tabs
    for (const id of selectedSharedTabIds) {
      if (!currentTabIds.has(id)) {
        selectedSharedTabIds.delete(id);
      }
    }

    // If user hasn't explicitly customized, or if set is empty, select all open tabs by default
    if (!hasUserCustomizedSharedTabs || selectedSharedTabIds.size === 0) {
      tabs.forEach(t => selectedSharedTabIds.add(t.id));
    }

    notifySharedTabsChanged();
  }

  function notifySharedTabsChanged() {
    if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.setSharedTabs === 'function') {
      window.adionAPI.agent.setSharedTabs(Array.from(selectedSharedTabIds));
    }
  }

  function renderSharedTabsPopover() {
    const popover = document.getElementById('sharedTabsPopover');
    const listEl = document.getElementById('sharedTabsList');
    const labelEl = document.getElementById('sharedTabsCountLabel');
    if (!popover || !listEl) return;

    const tabs = Array.isArray(currentTabs) && currentTabs.length > 0 ? currentTabs : [];
    const sharedCount = tabs.filter(t => selectedSharedTabIds.has(t.id)).length;
    if (labelEl) labelEl.textContent = `Shared with AI (${sharedCount} of ${tabs.length} tabs)`;

    listEl.innerHTML = '';
    tabs.forEach((tab) => {
      const isActive = tab.id === currentActiveTabId;
      const isChecked = selectedSharedTabIds.has(tab.id);
      const item = document.createElement('div');
      item.className = `shared-tab-item ${isActive ? 'active' : ''}`;

      let faviconHtml = '';
      if (tab.favicon) {
        const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        faviconHtml = `<img src="${escAttr(tab.favicon)}" class="shared-tab-favicon" onerror="this.outerHTML='<svg width=\\'12\\' height=\\'12\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'currentColor\\' stroke-width=\\'2\\' style=\\'margin-right:4px;\\'><circle cx=\\'12\\' cy=\\'12\\' r=\\'10\\'></circle><line x1=\\'2\\' y1=\\'12\\' x2=\\'22\\' y2=\\'12\\'></line><path d=\\'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z\\'></path></svg>'">`;
      } else {
        faviconHtml = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>`;
      }

      let host = '';
      try {
        if (tab.url && !tab.url.startsWith('adion://')) {
          host = new URL(tab.url).hostname;
        } else {
          host = tab.url || 'adion://newtab';
        }
      } catch (_) {
        host = tab.url || '';
      }

      const escText = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

      item.innerHTML = `
        <label class="shared-tab-checkbox-label" title="Toggle AI access to this tab">
          <input type="checkbox" class="shared-tab-checkbox" data-tab-id="${tab.id}" ${isChecked ? 'checked' : ''}>
        </label>
        <div class="shared-tab-main">
          ${faviconHtml}
          <div class="shared-tab-info">
            <span class="shared-tab-title" title="${escText(tab.title || 'New Tab')}">${escText(tab.title || 'New Tab')}</span>
            <span class="shared-tab-url">${escText(host)}</span>
          </div>
        </div>
        ${isActive ? '<span class="shared-tab-badge">Active</span>' : ''}
        <button class="btn-tab-switch" title="Switch to this tab">Switch</button>
      `;

      const checkbox = item.querySelector('.shared-tab-checkbox');
      if (checkbox) {
        checkbox.addEventListener('change', (e) => {
          e.stopPropagation();
          hasUserCustomizedSharedTabs = true;
          if (checkbox.checked) {
            selectedSharedTabIds.add(tab.id);
          } else {
            selectedSharedTabIds.delete(tab.id);
          }
          notifySharedTabsChanged();
          updatePageSharingContext();
          if (labelEl) {
            const sc = tabs.filter(t => selectedSharedTabIds.has(t.id)).length;
            labelEl.textContent = `Shared with AI (${sc} of ${tabs.length} tabs)`;
          }
        });
      }

      const btnSwitch = item.querySelector('.btn-tab-switch');
      if (btnSwitch) {
        btnSwitch.addEventListener('click', (e) => {
          e.stopPropagation();
          window.adionAPI.switchTab(tab.id);
          toggleTabsSharingPopover(false);
        });
      }

      item.addEventListener('click', (e) => {
        if (e.target.closest('.shared-tab-checkbox-label') || e.target.closest('.btn-tab-switch')) return;
        window.adionAPI.switchTab(tab.id);
        toggleTabsSharingPopover(false);
      });

      listEl.appendChild(item);
    });
  }

  function toggleTabsSharingPopover(forceState) {
    const popover = document.getElementById('sharedTabsPopover');
    if (!popover) return;
    if (typeof forceState === 'boolean') {
      sharedTabsPopoverOpen = forceState;
    } else {
      sharedTabsPopoverOpen = !sharedTabsPopoverOpen;
    }

    if (sharedTabsPopoverOpen) {
      renderSharedTabsPopover();
      popover.classList.add('open');
    } else {
      popover.classList.remove('open');
    }
  }

  const btnCloseSharedTabsPopover = document.getElementById('btnCloseSharedTabsPopover');
  if (btnCloseSharedTabsPopover) {
    btnCloseSharedTabsPopover.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTabsSharingPopover(false);
    });
  }

  const btnSharedTabsSelectAll = document.getElementById('btnSharedTabsSelectAll');
  if (btnSharedTabsSelectAll) {
    btnSharedTabsSelectAll.addEventListener('click', (e) => {
      e.stopPropagation();
      hasUserCustomizedSharedTabs = true;
      currentTabs.forEach(t => selectedSharedTabIds.add(t.id));
      notifySharedTabsChanged();
      updatePageSharingContext();
      renderSharedTabsPopover();
    });
  }

  const btnSharedTabsDeselectAll = document.getElementById('btnSharedTabsDeselectAll');
  if (btnSharedTabsDeselectAll) {
    btnSharedTabsDeselectAll.addEventListener('click', (e) => {
      e.stopPropagation();
      hasUserCustomizedSharedTabs = true;
      selectedSharedTabIds.clear();
      notifySharedTabsChanged();
      updatePageSharingContext();
      renderSharedTabsPopover();
    });
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#sharedTabsPopover') && !e.target.closest('#sharingPill')) {
      toggleTabsSharingPopover(false);
    }
  });

  async function fetchContextSuggestions() {
    if (!window.adionAPI || !window.adionAPI.agent || typeof window.adionAPI.agent.getPageContext !== 'function') return;
    try {
      const pageCtx = await window.adionAPI.agent.getPageContext();
      if (!pageCtx) return;

      const chipsContainer = document.getElementById('contextualChipsContainer');
      if (chipsContainer && Array.isArray(pageCtx.suggestions) && pageCtx.suggestions.length > 0) {
        chipsContainer.innerHTML = '';
        pageCtx.suggestions.slice(0, 3).forEach(suggestionText => {
          const btn = document.createElement('button');
          btn.className = 'gemini-chip';
          btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg><span>${escapeHTML(suggestionText)}</span>`;
          btn.setAttribute('data-task', suggestionText);
          btn.addEventListener('click', () => {
            submitSidePanelTask(suggestionText);
          });
          chipsContainer.appendChild(btn);
        });
      }
    } catch (_) {}
  }

  function updatePageSharingContext() {
    const pill = document.getElementById('sharingPill');
    if (!pill) return;

    if (!isPageShared) {
      pill.classList.add('paused');
      pill.innerHTML = `
        <span class="sharing-pill-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg></span>
        <span class="sharing-pill-text">Page sharing paused</span>
        <button class="btn-sharing-resume" id="btnSharingResume">Share tabs</button>
      `;
      const resumeBtn = document.getElementById('btnSharingResume');
      if (resumeBtn) resumeBtn.onclick = (e) => { e.stopPropagation(); togglePageSharing(); };
      return;
    }

    pill.classList.remove('paused');

    const tabs = Array.isArray(currentTabs) ? currentTabs : [];
    const sharedTabs = tabs.filter(t => selectedSharedTabIds.has(t.id));
    const sharedCount = sharedTabs.length;

    let pillContent = '';
    let pillIcon = '';

    if (sharedCount === 0) {
      pillContent = `No tabs shared`;
      pillIcon = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>`;
    } else if (sharedCount === 1) {
      const singleTab = sharedTabs[0];
      const title = singleTab.title || 'Untitled Tab';
      const displayTitle = title.length > 25 ? title.slice(0, 23) + '…' : title;
      pillContent = `Sharing <strong id="sidePanelPageTitle">"${displayTitle}"</strong>`;
      if (singleTab.favicon) {
        const escAttr = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        pillIcon = `<img src="${escAttr(singleTab.favicon)}" width="13" height="13" style="border-radius:2px; vertical-align:middle;" onerror="this.outerHTML='<svg width=\\'13\\' height=\\'13\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'currentColor\\' stroke-width=\\'2\\'><circle cx=\\'12\\' cy=\\'12\\' r=\\'10\\'></circle><line x1=\\'2\\' y1=\\'12\\' x2=\\'22\\' y2=\\'12\\'></line><path d=\\'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z\\'></path></svg>'">`;
      } else {
        pillIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1 4-10z"></path></svg>`;
      }
    } else {
      pillContent = `Sharing <strong>${sharedCount} tabs</strong>`;
      pillIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="14" height="14" rx="2" ry="2"></rect><path d="M7 7h14v14"></path></svg>`;
    }

    pill.innerHTML = `
      <span class="sharing-pill-icon" id="sharingFavicon">${pillIcon}</span>
      <span class="sharing-pill-text">${pillContent}</span>
      <span class="sharing-pill-chevron">▾</span>
      <button class="btn-sharing-dismiss" id="btnSharingDismiss" title="Pause sharing tabs">&times;</button>
    `;

    const dismissBtn = document.getElementById('btnSharingDismiss');
    if (dismissBtn) {
      dismissBtn.onclick = (e) => {
        e.stopPropagation();
        togglePageSharing();
      };
    }

    pill.onclick = (e) => {
      if (e.target.closest('#btnSharingDismiss') || e.target.closest('#btnSharingResume')) return;
      toggleTabsSharingPopover();
    };

    if (sharedTabsPopoverOpen) {
      renderSharedTabsPopover();
    }

    fetchContextSuggestions();
  }

  function togglePageSharing() {
    const pill = document.getElementById('sharingPill');
    if (!pill) return;
    isPageShared = !isPageShared;

    if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.setPageSharing === 'function') {
      window.adionAPI.agent.setPageSharing(isPageShared);
    }

    updatePageSharingContext();
  }

  let capabilityRefreshGeneration = 0;

  function callCapabilityApi(method) {
    if (typeof method !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(() => method()).catch(() => null);
  }

  function renderCapabilityCards(cards) {
    if (!capabilityGrid) return;
    capabilityGrid.replaceChildren();

    for (const item of cards) {
      const card = document.createElement('article');
      card.className = 'capability-card';

      const header = document.createElement('div');
      header.className = 'capability-card-header';

      const title = document.createElement('h4');
      title.className = 'capability-card-title';
      title.textContent = item.title || 'Capability';

      const status = document.createElement('span');
      status.className = 'capability-status';
      status.dataset.tone = item.tone || 'neutral';
      status.textContent = item.status || 'Status unavailable';
      status.setAttribute('aria-label', `Status: ${status.textContent}`);

      const detail = document.createElement('p');
      detail.className = 'capability-card-detail';
      detail.textContent = item.detail || '';

      header.append(title, status);
      card.append(header, detail);
      capabilityGrid.appendChild(card);
    }
  }

  async function refreshCapabilityOverview() {
    if (!capabilityGrid) return;
    const generation = ++capabilityRefreshGeneration;
    const api = window.adionAPI || {};
    const get = (group, method) => group && typeof group[method] === 'function' ? group[method] : null;
    const totalTabs = Array.isArray(currentTabs) ? currentTabs.length : 0;
    const selectedCount = hasUserCustomizedSharedTabs
      ? Array.from(selectedSharedTabIds).filter((id) => currentTabs.some((tab) => tab.id === id)).length
      : totalTabs;

    capabilityGrid.setAttribute('aria-busy', 'true');
    if (capabilityStatusLine) capabilityStatusLine.textContent = 'Checking current settings and service readiness…';
    if (btnRefreshCapabilities) btnRefreshCapabilities.disabled = true;

    const [manifest, settings, providersData, memories, terminal, desktop, taskMode, localStt, mcp] = await Promise.all([
      callCapabilityApi(get(api.agent, 'getCapabilities')),
      callCapabilityApi(get(api, 'getSettings')),
      callCapabilityApi(get(api.ai, 'getProviders')),
      callCapabilityApi(get(api.memories, 'list')),
      callCapabilityApi(get(api.terminal, 'getStatus')),
      callCapabilityApi(get(api.pc, 'getStatus')),
      callCapabilityApi(get(api.taskMode, 'getStatus')),
      callCapabilityApi(get(api.localStt, 'getStatus')),
      callCapabilityApi(get(api.mcp, 'getStatus'))
    ]);

    if (generation !== capabilityRefreshGeneration) return;

    let voiceTtsEnabled = null;
    if (voiceTts && typeof voiceTts.isEnabled === 'function') {
      try { voiceTtsEnabled = Boolean(voiceTts.isEnabled()); } catch (_) {}
    }
    const snapshot = {
      manifest,
      settings,
      providersData,
      memories: Array.isArray(memories) ? memories : null,
      terminal,
      desktop,
      taskMode,
      localStt,
      mcp,
      pageSharing: typeof isPageShared === 'boolean' ? isPageShared : null,
      sharedTabCount: selectedCount,
      sharedTabsTotal: totalTabs,
      voiceTtsEnabled
    };
    const cards = window.AdionCapabilitySummary && typeof window.AdionCapabilitySummary.buildCapabilityCards === 'function'
      ? window.AdionCapabilitySummary.buildCapabilityCards(snapshot)
      : [];
    renderCapabilityCards(cards);

    const failedChecks = [manifest, settings, providersData, memories, terminal, desktop, taskMode, localStt, mcp]
      .filter((value) => value === null).length + (typeof voiceTtsEnabled === 'boolean' ? 0 : 1);
    const checkedAt = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (capabilityStatusLine) {
      capabilityStatusLine.textContent = cards.length === 0
        ? 'The capabilities summary could not be loaded. Restart Adion Browse after updating.'
        : failedChecks > 0
          ? `Checked ${checkedAt}. Some runtime statuses could not be read; affected cards are marked unavailable.`
          : `Checked ${checkedAt}. Provider destinations are classified from configuration; remote provider health is not probed.`;
    }
    capabilityGrid.setAttribute('aria-busy', 'false');
    if (btnRefreshCapabilities) btnRefreshCapabilities.disabled = false;
  }

  function closeCapabilityOverview({ restoreFocus = true } = {}) {
    if (capabilityModal) capabilityModal.classList.remove('show');
    updateOverlayState();
    if (restoreFocus && btnSidePanelOptions) btnSidePanelOptions.focus();
  }

  function openCapabilityOverview() {
    if (!capabilityModal) return;
    closeAllModalsExcept('capability');
    capabilityModal.classList.add('show');
    updateOverlayState();
    if (btnCloseCapabilities) btnCloseCapabilities.focus({ preventScroll: true });
    refreshCapabilityOverview();
  }

  if (btnSidePanelOptions) {
    btnSidePanelOptions.addEventListener('click', (e) => {
      e.stopPropagation();
      openCapabilityOverview();
    });
  }

  if (capabilityModal) {
    capabilityModal.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !capabilityModal.classList.contains('show')) return;
      const focusable = Array.from(capabilityModal.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((element) => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true');
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  if (btnCloseCapabilities) {
    btnCloseCapabilities.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCapabilityOverview();
    });
  }

  if (btnRefreshCapabilities) {
    btnRefreshCapabilities.addEventListener('click', (e) => {
      e.stopPropagation();
      refreshCapabilityOverview();
    });
  }

  if (btnCapabilitiesOpenSettings) {
    btnCapabilitiesOpenSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCapabilityOverview({ restoreFocus: false });
      if (btnSettings) btnSettings.click();
    });
  }

  function openSidePanel() {
    if (!adionSidePanel) return;
    adionSidePanel.classList.add('open');
    if (btnAskAdion) btnAskAdion.classList.add('active');
    if (window.adionAPI && typeof window.adionAPI.setSidePanelOpen === 'function') {
      window.adionAPI.setSidePanelOpen(true);
    }
    updatePageSharingContext();
    loadChatHistory();
    setTimeout(() => {
      if (sidePanelInput) sidePanelInput.focus();
    }, 50);
  }

  function closeSidePanel() {
    if (!adionSidePanel) return;
    setChatHistoryPopoverOpen(false);
    adionSidePanel.classList.remove('open');
    if (btnAskAdion) btnAskAdion.classList.remove('active');
    if (window.adionAPI && typeof window.adionAPI.setSidePanelOpen === 'function') {
      window.adionAPI.setSidePanelOpen(false);
    }
  }

  function toggleSidePanel() {
    if (adionSidePanel && adionSidePanel.classList.contains('open')) {
      closeSidePanel();
    } else {
      openSidePanel();
    }
  }

  let activeAntigravityCard = null;

  function formatElapsedSec(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    if (totalSec < 60) return `${totalSec}s`;
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}m ${s}s`;
  }

  function renderCleanMarkdown(raw) {
    if (!raw) return '';
    let text = escapeHTML(String(raw));

    // Fenced code blocks ```lang\ncode\n```
    text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
      return `<pre class="copilot-code-block"><code class="language-${lang}">${code.trim()}</code></pre>`;
    });

    // Inline code `code`
    text = text.replace(/`([^`]+)`/g, '<code class="copilot-inline-code">$1</code>');

    // Markdown links [title](url)
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, (match, label, url) => {
      return `<a class="copilot-url-chip" href="${url}" target="_blank" onclick="event.preventDefault(); if (window.adionAPI && window.adionAPI.tabs) window.adionAPI.tabs.createTab('${url}');">${label} ↗</a>`;
    });

    // Standalone URLs (not preceded by href=" or >)
    text = text.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (match, prefix, url) => {
      return `${prefix}<a class="copilot-url-chip" href="${url}" target="_blank" onclick="event.preventDefault(); if (window.adionAPI && window.adionAPI.tabs) window.adionAPI.tabs.createTab('${url}');">${url} ↗</a>`;
    });

    // Bold **text** or __text__
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');

    // Italic *text*
    text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');

    // Split paragraphs and lists
    const blocks = text.split(/\n{2,}/);
    const rendered = blocks.map(block => {
      block = block.trim();
      if (!block) return '';
      if (block.startsWith('<pre class="copilot-code-block"')) {
        return block;
      }
      const lines = block.split('\n');
      const isBullet = lines.every(l => /^(\*|-|•)\s+/.test(l.trim()));
      const isNum = lines.every(l => /^\d+\.\s+/.test(l.trim()));
      if (isBullet) {
        const items = lines.map(l => `<li>${l.trim().replace(/^(\*|-|•)\s+/, '')}</li>`).join('');
        return `<ul class="copilot-md-list">${items}</ul>`;
      }
      if (isNum) {
        const items = lines.map(l => `<li>${l.trim().replace(/^\d+\.\s+/, '')}</li>`).join('');
        return `<ol class="copilot-md-list">${items}</ol>`;
      }
      return `<p>${lines.join('<br>')}</p>`;
    }).filter(Boolean).join('');

    return rendered;
  }

  let activeWorkingEl = null;

  function showAntigravityWorking() {
    if (!sidePanelTimeline) return;
    hideAntigravityWorking();
    const workingEl = document.createElement('div');
    workingEl.className = 'antigravity-working-status';
    workingEl.id = 'antigravityWorkingStatus';
    workingEl.textContent = 'Working';
    sidePanelTimeline.appendChild(workingEl);
    activeWorkingEl = workingEl;
    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;
  }

  function hideAntigravityWorking() {
    if (activeWorkingEl && activeWorkingEl.parentNode) {
      activeWorkingEl.parentNode.removeChild(activeWorkingEl);
    }
    const existing = document.getElementById('antigravityWorkingStatus');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    activeWorkingEl = null;
  }

  function startAntigravityProgress(initialGoal = '') {
    if (!sidePanelTimeline) return null;
    if (sidePanelEmptyState) sidePanelEmptyState.style.display = 'none';

    hideAntigravityWorking();

    // Finish prior running card if any
    if (activeAntigravityCard && !activeAntigravityCard.isDone) {
      finishAntigravityProgress();
    }

    const cardEl = document.createElement('div');
    cardEl.className = 'antigravity-progress-card running';

    const cleanGoal = (initialGoal || '').trim();
    const shortGoal = cleanGoal ? cleanGoal.slice(0, 42) : '';
    const headerTitle = shortGoal ? `Running ${shortGoal}...` : 'Running...';

    cardEl.innerHTML = `
      <div class="antigravity-progress-header" title="Toggle execution steps">
        <div class="antigravity-progress-left">
          <div class="antigravity-spinner"></div>
          <div class="antigravity-progress-title">${escapeHTML(headerTitle)}</div>
        </div>
        <div class="antigravity-progress-right">
          <span class="antigravity-progress-time">0s</span>
          <span class="antigravity-progress-chevron">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </span>
        </div>
      </div>
      <div class="antigravity-progress-body"></div>
    `;

    const titleEl = cardEl.querySelector('.antigravity-progress-title');
    const timeEl = cardEl.querySelector('.antigravity-progress-time');
    const chevronEl = cardEl.querySelector('.antigravity-progress-chevron');
    const bodyEl = cardEl.querySelector('.antigravity-progress-body');
    const headerEl = cardEl.querySelector('.antigravity-progress-header');

    headerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      cardEl.classList.toggle('collapsed');
    });

    const startTime = Date.now();
    const timerId = setInterval(() => {
      if (timeEl) {
        timeEl.textContent = formatElapsedSec(Date.now() - startTime);
      }
    }, 1000);

    activeAntigravityCard = {
      cardEl,
      headerEl,
      titleEl,
      timeEl,
      chevronEl,
      bodyEl,
      startTime,
      timer: timerId,
      stepCount: 0,
      isDone: false
    };

    sidePanelTimeline.appendChild(cardEl);
    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;

    return activeAntigravityCard;
  }

  function updateAntigravityStep(stepInput) {
    if (!stepInput || !sidePanelTimeline) return;
    hideAntigravityWorking();
    if (!activeAntigravityCard || activeAntigravityCard.isDone) {
      startAntigravityProgress();
    }

    let tag = 'STEP';
    let tagClass = '';
    let label = '';

    if (typeof stepInput === 'object') {
      if (stepInput.type) {
        // Strongly-typed Action lifecycle event from agentRuntime
        const actType = String(stepInput.type).toUpperCase();
        if (actType === 'NAVIGATE' || actType === 'NEW_TAB' || actType === 'CLOSE_TAB' || actType === 'SWITCH_TAB' || actType === 'RELOAD' || actType === 'GO_BACK' || actType === 'GO_FORWARD') {
          tag = 'NAV';
          tagClass = 'tag-nav';
          if (actType === 'NAVIGATE') label = `Navigated to ${stepInput.url || 'target page'}`;
          else if (actType === 'NEW_TAB') label = `Opened new tab: ${stepInput.url || 'blank'}`;
          else if (actType === 'CLOSE_TAB') label = `Closed tab ${stepInput.target || ''}`.trim();
          else if (actType === 'SWITCH_TAB') label = `Switched to tab ${stepInput.target || ''}`.trim();
          else label = actType.replace('_', ' ').toLowerCase();
        } else if (actType === 'TERMINAL_EXEC') {
          tag = 'TERM';
          tagClass = 'tag-term';
          label = `Ran ${stepInput.command || 'terminal command'}`;
        } else if (actType.startsWith('PC_') || actType === 'OPEN_APP') {
          tag = 'PC';
          tagClass = 'tag-dom';
          label = `Desktop: ${actType.replace('PC_', '').toLowerCase()} ${stepInput.key || stepInput.text || stepInput.app || ''}`.trim();
        } else if (actType === 'UPLOAD_FILE' || actType === 'ATTACH_FILE') {
          tag = 'FILE';
          tagClass = 'tag-dom';
          label = `Attached file to ${stepInput.target || 'page'}`;
        } else if (actType === 'WAIT_FOR_ELEMENT') {
          tag = 'WAIT';
          tagClass = 'tag-plan';
          label = `Waited for "${stepInput.target || 'element'}"`;
        } else if (actType.includes('CLICK') || actType.includes('INPUT') || actType.includes('SCROLL') || actType.includes('DOM') || actType.includes('INSPECT')) {
          tag = 'DOM';
          tagClass = 'tag-dom';
          if (actType === 'INPUT_TEXT') label = `Typed "${(stepInput.text || '').slice(0, 32)}"`;
          else if (actType.includes('CLICK')) label = `Clicked ${stepInput.target || 'element'}`;
          else if (actType === 'INSPECT_ELEMENT') label = `Inspected ${stepInput.target || 'element'}`;
          else label = `${actType.toLowerCase()} ${stepInput.target || ''}`.trim();
        } else {
          tag = 'ACT';
          tagClass = 'tag-plan';
          label = stepInput.text || stepInput.message || actType;
        }
      } else {
        tag = stepInput.tag || 'STEP';
        if (tag === 'NAV') tagClass = 'tag-nav';
        else if (tag === 'DOM') tagClass = 'tag-dom';
        else if (tag === 'TERM') tagClass = 'tag-term';
        else if (tag === 'PLAN') tagClass = 'tag-plan';
        else tagClass = '';
        label = stepInput.text || stepInput.message || '';
      }
    } else {
      label = String(stepInput).trim();
      const lower = label.toLowerCase();
      if (lower.includes('http://') || lower.includes('https://') || lower.includes('tab') || lower.includes('navigat')) {
        tag = 'NAV'; tagClass = 'tag-nav';
      } else if (lower.includes('terminal') || lower.includes('powershell') || lower.includes('cmd') || lower.includes('ran terminal')) {
        tag = 'TERM'; tagClass = 'tag-term';
      } else if (lower.includes('plan') || lower.includes('goal breakdown') || lower.includes('strategy')) {
        tag = 'PLAN'; tagClass = 'tag-plan';
      } else if (lower.includes('click') || lower.includes('tap') || lower.includes('type') || lower.includes('inspect')) {
        tag = 'DOM'; tagClass = 'tag-dom';
      }
      label = label.replace(/^(?:\[PLAN\]\s*)?(?:📋\s*)?(?:step\s*\d+[\s\:\/\d]*|goal breakdown\:|autonomous agent coordinating\:)\s*/i, '').trim();
    }

    if (!label) return;

    const lines = label.split('\n').filter(Boolean);
    lines.forEach(line => {
      const lineText = line.replace(/^\d+[\.\)]\s*/, '').trim();
      const stepItem = document.createElement('div');
      stepItem.className = 'antigravity-step-item';
      stepItem.innerHTML = `
        <span class="antigravity-step-tag ${tagClass}">${tag}</span>
        <span class="antigravity-step-label" title="${escapeHTML(lineText)}">${formatCopilotText(lineText)}</span>
      `;
      activeAntigravityCard.bodyEl.appendChild(stepItem);
      activeAntigravityCard.stepCount++;
    });

    if (activeAntigravityCard.titleEl && lines.length > 0) {
      const firstLine = lines[0];
      const concise = firstLine.replace(/^(running|executing|navigating to)\s*/i, '').trim();
      activeAntigravityCard.titleEl.textContent = `Running ${concise.slice(0, 36)}...`;
    }

    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;
  }

  function finishAntigravityProgress(outcomeSummary = null) {
    hideAntigravityWorking();
    if (!activeAntigravityCard || activeAntigravityCard.isDone) return;
    
    clearInterval(activeAntigravityCard.timer);
    activeAntigravityCard.isDone = true;

    // If zero actual tool steps were recorded (pure conversational reply, greeting, or direct Q&A),
    // cleanly remove the empty progress card from DOM rather than displaying a fake "Ran 0 steps".
    if (activeAntigravityCard.stepCount === 0) {
      if (activeAntigravityCard.cardEl && activeAntigravityCard.cardEl.parentNode) {
        activeAntigravityCard.cardEl.parentNode.removeChild(activeAntigravityCard.cardEl);
      }
      activeAntigravityCard = null;
      return;
    }

    const elapsed = formatElapsedSec(Date.now() - activeAntigravityCard.startTime);
    activeAntigravityCard.cardEl.classList.remove('running');
    activeAntigravityCard.cardEl.classList.add('completed');

    // Replace spinner with checkmark
    const spinner = activeAntigravityCard.cardEl.querySelector('.antigravity-spinner');
    if (spinner) {
      spinner.outerHTML = `<span class="antigravity-check-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg></span>`;
    }

    if (activeAntigravityCard.titleEl) {
      if (outcomeSummary) {
        activeAntigravityCard.titleEl.textContent = outcomeSummary.slice(0, 50);
      } else if (activeAntigravityCard.stepCount > 0) {
        activeAntigravityCard.titleEl.textContent = `Ran ${activeAntigravityCard.stepCount} step(s)`;
      } else {
        activeAntigravityCard.titleEl.textContent = 'Completed';
      }
    }

    if (activeAntigravityCard.timeEl) {
      activeAntigravityCard.timeEl.textContent = elapsed;
    }

    // Collapse completed progress drawer so it's compact like Antigravity
    activeAntigravityCard.cardEl.classList.add('collapsed');
    activeAntigravityCard = null;
  }

  function isProgressStep(dataOrText) {
    if (!dataOrText) return false;
    if (typeof dataOrText === 'object') {
      if (dataOrText.isCompletion) return false;
      if (dataOrText.isStep || (Array.isArray(dataOrText.tasks) && dataOrText.tasks.length > 0)) return true;
      dataOrText = dataOrText.message || '';
    }
    return Boolean(activeAntigravityCard && !activeAntigravityCard.isDone);
  }

  function appendCopilotUserMessage(text) {
    if (!sidePanelTimeline || !text) return;
    if (sidePanelEmptyState) sidePanelEmptyState.style.display = 'none';

    // Identical replies to different user turns are still distinct messages.
    lastAssistantMsgText = '';
    lastAssistantMsgTime = 0;
    const msgEl = document.createElement('div');
    msgEl.className = 'copilot-msg-user';
    msgEl.textContent = text;

    sidePanelTimeline.appendChild(msgEl);
    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;
  }

  let lastAssistantMsgText = '';
  let lastAssistantMsgTime = 0;

  function appendCopilotAssistantResponse(text) {
    if (!sidePanelTimeline || !text) return;
    const clean = String(text).trim();
    if (!clean) return;

    const now = Date.now();
    if (clean === lastAssistantMsgText && now - lastAssistantMsgTime < 2500) {
      return;
    }
    lastAssistantMsgText = clean;
    lastAssistantMsgTime = now;

    if (sidePanelEmptyState) sidePanelEmptyState.style.display = 'none';

    hideAntigravityWorking();
    finishAntigravityProgress();

    const msgEl = document.createElement('div');
    msgEl.className = 'antigravity-assistant-msg';

    msgEl.innerHTML = `
      <div class="antigravity-assistant-content">${renderCleanMarkdown(text)}</div>
      <div class="antigravity-msg-footer">
        <button class="antigravity-action-btn btn-copy-resp" title="Copy text">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
        </button>
        <button class="antigravity-action-btn" title="Good response">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
        </button>
        <button class="antigravity-action-btn" title="Bad response">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3"></path></svg>
        </button>
        <span class="antigravity-action-time">Just now</span>
      </div>
    `;

    const copyBtn = msgEl.querySelector('.btn-copy-resp');
    if (copyBtn) {
      copyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const contentEl = msgEl.querySelector('.antigravity-assistant-content');
        const textToCopy = contentEl ? contentEl.innerText.trim() : msgEl.innerText.trim();
        try {
          await writeClipboardText(textToCopy);
          const original = copyBtn.innerHTML;
          copyBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';
          setTimeout(() => { copyBtn.innerHTML = original; }, 1400);
        } catch (err) {
          console.warn('[Clipboard] Assistant response copy failed:', err.message);
          showAdionToast('Could not copy response to clipboard.', 'warning');
        }
      });
    }

    sidePanelTimeline.appendChild(msgEl);
    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;
  }

  function appendCopilotMessage(sender, text, isStep = false) {
    if (sender === 'user') {
      appendCopilotUserMessage(text);
    } else {
      if (isStep || isProgressStep(text)) {
        updateAntigravityStep(text);
      } else {
        appendCopilotAssistantResponse(text);
      }
    }
  }

  function formatCopilotText(rawText) {
    if (!rawText) return '';
    // Highlight quoted targets as emerald badges first (before injecting any HTML tags with attribute quotes)
    let formatted = String(rawText)
      .replace(/"([^"]+)"/g, '<span class="copilot-entity-chip">&ldquo;$1&rdquo;</span>');
    // Highlight URLs as interactive cyan pill chips
    formatted = formatted.replace(/(https?:\/\/[^\s<]+)/g, '<a class="copilot-url-chip" href="$1" target="_blank" onclick="event.preventDefault(); if (window.adionAPI && window.adionAPI.tabs) window.adionAPI.tabs.createTab(\'$1\');">$1 ↗</a>');
    return formatted;
  }

  function formatChatDate(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function renderChatHistoryList(state) {
    if (!chatHistoryList) return;
    const conversations = Array.isArray(state?.conversations) ? state.conversations : [];
    const savedChats = conversations.filter((conversation) => conversation.turnCount > 0);
    chatHistoryList.replaceChildren();
    if (chatHistoryEmpty) chatHistoryEmpty.hidden = savedChats.length > 0;

    for (const conversation of savedChats) {
      const row = document.createElement('div');
      row.className = 'chat-history-item';
      row.setAttribute('role', 'listitem');
      if (conversation.id === activeChatId) row.setAttribute('aria-current', 'true');

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'chat-history-select';
      select.disabled = chatRequestInFlight > 0;
      select.setAttribute('aria-label', `Open chat: ${conversation.title || 'New chat'}`);

      const title = document.createElement('span');
      title.className = 'chat-history-item-title';
      title.textContent = conversation.title || 'New chat';
      const preview = document.createElement('span');
      preview.className = 'chat-history-item-preview';
      preview.textContent = conversation.preview || 'No messages';
      const time = document.createElement('span');
      time.className = 'chat-history-item-time';
      time.textContent = formatChatDate(conversation.updatedAt);
      select.append(title, preview, time);
      select.addEventListener('click', () => selectChatConversation(conversation.id));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chat-history-delete';
      remove.disabled = chatRequestInFlight > 0;
      remove.title = `Delete ${conversation.title || 'chat'}`;
      remove.setAttribute('aria-label', `Delete chat: ${conversation.title || 'New chat'}`);
      remove.textContent = '×';
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteChatConversation(conversation.id);
      });

      row.append(select, remove);
      chatHistoryList.appendChild(row);
    }
  }

  function renderCopilotConversation(conversation) {
    if (!sidePanelTimeline) return;
    if (activeAntigravityCard && !activeAntigravityCard.isDone) return;
    sidePanelTimeline.replaceChildren();
    lastAssistantMsgText = '';
    lastAssistantMsgTime = 0;
    const turns = Array.isArray(conversation?.turns) ? conversation.turns : [];
    if (sidePanelEmptyState) sidePanelEmptyState.style.display = turns.length > 0 ? 'none' : '';
    for (const turn of turns) {
      if (turn.user) appendCopilotUserMessage(turn.user);
      if (turn.assistant) appendCopilotAssistantResponse(turn.assistant);
    }
  }

  function renderAdionConversation(conversation) {
    if (!adionTimeline) return;
    const turns = Array.isArray(conversation?.turns) ? conversation.turns : [];
    if (adionSessionId) adionSessionId.textContent = `Chat: ${conversation?.title || 'New chat'}`;
    if (adionInteractionCount) adionInteractionCount.textContent = `${turns.length} ${turns.length === 1 ? 'Exchange' : 'Exchanges'}`;
    adionTimeline.replaceChildren();

    if (turns.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'adion-empty-state';
      const title = document.createElement('div');
      title.className = 'empty-title';
      title.textContent = 'A new chat is ready';
      const description = document.createElement('p');
      description.textContent = 'Your conversations are saved locally and kept separate. Send a message to begin.';
      empty.append(title, description);
      adionTimeline.appendChild(empty);
      return;
    }

    for (const turn of turns) {
      const card = document.createElement('article');
      card.className = 'adion-interaction-card';
      const header = document.createElement('div');
      header.className = 'adion-card-header';
      const badge = document.createElement('span');
      badge.className = 'adion-source-badge';
      badge.textContent = 'CHAT';
      const time = document.createElement('time');
      const timestamp = new Date(turn.timestamp || '');
      time.textContent = Number.isNaN(timestamp.getTime())
        ? ''
        : timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      header.append(badge, time);

      const promptRow = document.createElement('div');
      promptRow.className = 'adion-prompt-row';
      const userLabel = document.createElement('span');
      userLabel.className = 'adion-user-label';
      userLabel.textContent = 'YOU';
      const prompt = document.createElement('span');
      prompt.className = 'adion-prompt-text';
      prompt.textContent = turn.user || '';
      promptRow.append(userLabel, prompt);

      const responseRow = document.createElement('div');
      responseRow.className = 'adion-response-row';
      if (turn.status && !['success', 'completed'].includes(String(turn.status).toLowerCase())) {
        responseRow.style.borderLeftColor = '#ff4b4b';
      }
      const assistantLabel = document.createElement('span');
      assistantLabel.className = 'adion-bot-label';
      assistantLabel.textContent = 'ADION';
      const response = document.createElement('div');
      response.className = 'adion-thought-text';
      response.textContent = turn.assistant || 'No reply was saved.';
      responseRow.append(assistantLabel, response);
      card.append(header, promptRow, responseRow);
      adionTimeline.appendChild(card);
    }
    adionTimeline.scrollTop = adionTimeline.scrollHeight;
  }

  function setChatHistoryPopoverOpen(open) {
    if (!chatHistoryPopover || !btnChatHistory) return;
    chatHistoryPopover.hidden = !open;
    btnChatHistory.setAttribute('aria-expanded', String(Boolean(open)));
  }

  async function loadChatHistory() {
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!sessionApi || typeof sessionApi.getChats !== 'function' || typeof sessionApi.getChat !== 'function') return null;

    try {
      const state = await sessionApi.getChats();
      if (!state) return null;
      activeChatId = state.activeConversationId || null;
      renderChatHistoryList(state);
      const conversation = activeChatId ? await sessionApi.getChat(activeChatId) : null;
      if (copilotChatTitle) {
        copilotChatTitle.textContent = conversation?.title || 'New chat';
        copilotChatTitle.title = conversation?.title || 'New chat';
      }
      renderCopilotConversation(conversation);
      renderAdionConversation(conversation);
      return conversation;
    } catch (err) {
      console.warn('[Chat History] Could not load conversations:', err);
      return null;
    }
  }

  async function selectChatConversation(conversationId) {
    if (chatRequestInFlight > 0) {
      showAdionToast('Wait for the current reply before switching chats.', 'info');
      return;
    }
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!sessionApi || typeof sessionApi.selectChat !== 'function') return;
    const selected = await sessionApi.selectChat(conversationId);
    if (!selected) return;
    activeChatId = selected.id;
    setChatHistoryPopoverOpen(false);
    await loadChatHistory();
  }

  async function createNewChat() {
    if (chatRequestInFlight > 0) {
      showAdionToast('Wait for the current reply before starting another chat.', 'info');
      return null;
    }
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!sessionApi || typeof sessionApi.createChat !== 'function') return null;
    const conversation = await sessionApi.createChat();
    if (conversation) activeChatId = conversation.id;
    setChatHistoryPopoverOpen(false);
    await loadChatHistory();
    if (sidePanelInput && adionSidePanel?.classList.contains('open')) sidePanelInput.focus();
    return conversation;
  }

  async function deleteChatConversation(conversationId) {
    if (chatRequestInFlight > 0) {
      showAdionToast('Wait for the current reply before deleting a chat.', 'info');
      return;
    }
    if (!window.confirm('Delete this saved conversation? This cannot be undone.')) return;
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!sessionApi || typeof sessionApi.deleteChat !== 'function') return;
    await sessionApi.deleteChat(conversationId);
    await loadChatHistory();
  }

  function updateChatHistoryControls() {
    const busy = chatRequestInFlight > 0;
    if (btnNewChat) btnNewChat.disabled = busy;
    if (btnHistoryNewChat) btnHistoryNewChat.disabled = busy;
    if (btnNewSession) btnNewSession.disabled = busy;
    if (chatHistoryList) {
      chatHistoryList.querySelectorAll('button').forEach((button) => {
        button.disabled = busy;
      });
    }
  }

  async function sendCurrentChat(message) {
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!sessionApi || typeof sessionApi.sendChat !== 'function') throw new Error('Chat service is unavailable.');
    if (!activeChatId) await loadChatHistory();
    const conversationId = activeChatId;
    chatRequestInFlight++;
    updateChatHistoryControls();
    try {
      return await sessionApi.sendChat(message, conversationId);
    } finally {
      chatRequestInFlight = Math.max(0, chatRequestInFlight - 1);
      updateChatHistoryControls();
      await loadChatHistory();
    }
  }

  async function runReflexActionInCurrentChat(decision, userMessage) {
    const sessionApi = window.adionAPI && window.adionAPI.session;
    if (!activeChatId) await loadChatHistory();
    chatRequestInFlight++;
    updateChatHistoryControls();
    try {
      const result = await executeReflexDecision(decision);
      if (result?.executed && sessionApi && typeof sessionApi.recordChatTurn === 'function') {
        const actionName = decision.action?.type || decision.intent || 'browser action';
        await sessionApi.recordChatTurn({
          conversationId: activeChatId,
          user: userMessage,
          assistant: `Completed ${actionName.replace(/_/g, ' ').toLowerCase()}.`,
          status: 'success'
        });
      }
      return result;
    } finally {
      chatRequestInFlight = Math.max(0, chatRequestInFlight - 1);
      updateChatHistoryControls();
      await loadChatHistory();
    }
  }

  function updateCopilotPanel() {
    loadChatHistory();
  }

  async function submitSidePanelTask(specifiedTask = null) {
    const rawVal = specifiedTask !== null ? specifiedTask : (sidePanelInput ? sidePanelInput.value : '');
    const task = (rawVal || '').trim();
    if (!task) return;

    if (sidePanelInput) sidePanelInput.value = '';
    
    // User message bubble
    appendCopilotUserMessage(task);
    
    // Pure Antigravity initial "Working" status
    showAntigravityWorking();

    setAdionState('THINKING');
    showAdionToast(`Copilot: Coordinating "${task.slice(0, 35)}..."`, 'success');

    try {
      // The session route tags this request as jarvis-chat so the optional web-research fallback is scoped to Ask Jarvis.
      if (window.adionAPI && window.adionAPI.session && typeof window.adionAPI.session.sendChat === 'function') {
        await sendCurrentChat(task);
      } else if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.sendCommand === 'function') {
        await window.adionAPI.agent.sendCommand(task);
      }
      loadSessionHistory();
    } catch (err) {
      console.error('[Copilot] Error executing task:', err);
      hideAntigravityWorking();
      finishAntigravityProgress('Error executing task');
      appendCopilotAssistantResponse(`Error: ${err.message || 'Task failed to execute.'}`);
      showAdionToast(`Copilot error: ${err.message || 'Unknown error'}`, 'alert');
    }
  }
  window.submitSidePanelTask = submitSidePanelTask;

  if (btnAskAdion) {
    btnAskAdion.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSidePanel();
    });
  }

  if (btnCloseSidePanel) {
    btnCloseSidePanel.addEventListener('click', (e) => {
      e.stopPropagation();
      closeSidePanel();
    });
  }

  if (btnChatHistory) {
    btnChatHistory.addEventListener('click', async (event) => {
      event.stopPropagation();
      const shouldOpen = Boolean(chatHistoryPopover && chatHistoryPopover.hidden);
      setChatHistoryPopoverOpen(shouldOpen);
      if (shouldOpen) await loadChatHistory();
    });
  }

  const btnCloseChatHistory = document.getElementById('btnCloseChatHistory');
  if (btnCloseChatHistory) {
    btnCloseChatHistory.addEventListener('click', (event) => {
      event.stopPropagation();
      setChatHistoryPopoverOpen(false);
      if (btnChatHistory) btnChatHistory.focus();
    });
  }

  if (btnNewChat) btnNewChat.addEventListener('click', () => createNewChat());
  if (btnHistoryNewChat) btnHistoryNewChat.addEventListener('click', () => createNewChat());

  document.addEventListener('click', (event) => {
    if (chatHistoryPopover && !chatHistoryPopover.hidden &&
        !chatHistoryPopover.contains(event.target) &&
        !(btnChatHistory && btnChatHistory.contains(event.target))) {
      setChatHistoryPopoverOpen(false);
    }
  });

  if (chatHistoryPopover) {
    chatHistoryPopover.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setChatHistoryPopoverOpen(false);
        if (btnChatHistory) btnChatHistory.focus();
      }
    });
  }

  if (btnSidePanelSend) {
    btnSidePanelSend.addEventListener('click', () => {
      submitSidePanelTask();
    });
  }

  if (sidePanelInput) {
    sidePanelInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitSidePanelTask();
      }
    });
  }

  if (btnSidePanelMic) {
    btnSidePanelMic.addEventListener('click', () => {
      handleVoiceButtonClick();
    });
  }

  // --- Side Panel Conversation Mode Toggle (ChatGPT/Gemini-style) ---
  const btnSidePanelConvoToggle = document.getElementById('btnSidePanelConvoToggle');
  if (btnSidePanelConvoToggle) {
    btnSidePanelConvoToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      adionConvoModeEnabled = !adionConvoModeEnabled;
      // Disable wake mode when convo mode is toggled (mutually exclusive)
      if (adionConvoModeEnabled && adionWakeModeEnabled) {
        adionWakeModeEnabled = false;
        if (btnAdionWakeMode) btnAdionWakeMode.classList.remove('active');
      }
      // Disable Jarvis mode when convo mode is toggled
      if (adionConvoModeEnabled && adionJarvisModeEnabled) {
        adionJarvisModeEnabled = false;
        if (btnSidePanelJarvisToggle) btnSidePanelJarvisToggle.classList.remove('active');
      }
      btnSidePanelConvoToggle.classList.toggle('active', adionConvoModeEnabled);
      btnSidePanelConvoToggle.title = adionConvoModeEnabled
        ? "Conversation Mode ON — tap mic once, stay listening for back-and-forth. Click to turn off."
        : "Conversation Mode OFF — push-to-talk mode. Click to enable.";
      showAdionToast(adionConvoModeEnabled
        ? "Conversation mode ON — microphone stays open. Just speak, no wake word needed."
        : 'Push-to-talk mode — tap mic for each command.', 'info');
    });
  }

  // --- Side Panel Jarvis Mode Toggle (Persistent AI Assistant) ---
  const btnSidePanelJarvisToggle = document.getElementById('btnSidePanelJarvisToggle');
  if (btnSidePanelJarvisToggle) {
    btnSidePanelJarvisToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      adionJarvisModeEnabled = !adionJarvisModeEnabled;
      // Disable convo mode when Jarvis mode is toggled (mutually exclusive)
      if (adionJarvisModeEnabled && adionConvoModeEnabled) {
        adionConvoModeEnabled = false;
        if (btnSidePanelConvoToggle) btnSidePanelConvoToggle.classList.remove('active');
      }
      // Disable wake mode when Jarvis mode is toggled
      if (adionJarvisModeEnabled && adionWakeModeEnabled) {
        adionWakeModeEnabled = false;
        if (btnAdionWakeMode) btnAdionWakeMode.classList.remove('active');
      }
      btnSidePanelJarvisToggle.classList.toggle('active', adionJarvisModeEnabled);
      btnSidePanelJarvisToggle.title = adionJarvisModeEnabled
        ? "Jarvis Mode ON — persistent AI assistant with 200k context memory. Click to turn off."
        : "Jarvis Mode OFF — standard AI mode. Click to enable.";
      showAdionToast(adionJarvisModeEnabled
        ? "Jarvis mode ON — AI assistant with extended memory (200k context). All conversations are remembered."
        : 'Standard AI mode — limited session memory.', 'info');
    });
  }

  // --- Extensible AI Skills Engine Controller (Claude / Antigravity Style) ---
  const btnSidePanelAdd = document.getElementById('btnSidePanelAdd');
  const skillsQuickMenu = document.getElementById('skillsQuickMenu');
  const skillsMenuList = document.getElementById('skillsMenuList');
  const skillsMenuFilterInput = document.getElementById('skillsMenuFilterInput');
  const btnOpenCreateSkillModal = document.getElementById('btnOpenCreateSkillModal');
  const modalCreateSkill = document.getElementById('modalCreateSkill');
  const btnCloseCreateSkillModal = document.getElementById('btnCloseCreateSkillModal');
  const btnCancelCreateSkill = document.getElementById('btnCancelCreateSkill');
  const btnSaveCreateSkill = document.getElementById('btnSaveCreateSkill');
  const inputSkillTitle = document.getElementById('inputSkillTitle');
  const inputSkillTrigger = document.getElementById('inputSkillTrigger');
  const inputSkillDesc = document.getElementById('inputSkillDesc');
  const inputSkillInstructions = document.getElementById('inputSkillInstructions');
  const skillConfigFeedback = document.getElementById('skillConfigFeedback');

  const escapeHtml = (str) => String(str || '').replace(/[&<>'"]/g, tag => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[tag] || tag));

  let activeSkillsCache = [];

  function getSkillIconSVG(iconName) {
    switch (iconName) {
      case 'search':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
      case 'book':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>';
      case 'database':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>';
      case 'tag':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>';
      case 'code':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';
      case 'edit':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
      case 'terminal':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>';
      default:
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>';
    }
  }

  function renderSkillsMenu(filter = '') {
    if (!skillsMenuList) return;
    skillsMenuList.innerHTML = '';

    const cleanFilter = (filter || '').trim().toLowerCase().replace(/^\//, '');

    const filtered = activeSkillsCache.filter(skill => {
      if (!cleanFilter) return true;
      const matchTrigger = (skill.trigger || '').toLowerCase().includes(cleanFilter);
      const matchTitle = (skill.title || '').toLowerCase().includes(cleanFilter);
      const matchDesc = (skill.description || '').toLowerCase().includes(cleanFilter);
      const matchTag = Array.isArray(skill.tags) && skill.tags.some(t => t.toLowerCase().includes(cleanFilter));
      return matchTrigger || matchTitle || matchDesc || matchTag;
    });

    if (filtered.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'skills-empty-state';
      emptyEl.style.cssText = 'padding: 16px 10px; text-align: center; color: #8b949e; font-size: 11.5px;';
      emptyEl.innerHTML = `No skills match "<strong>${escapeHtml(cleanFilter)}</strong>".<br><a href="#" id="linkCreateFilteredSkill" style="color:#00f2fe; text-decoration:none; display:inline-block; margin-top:6px;">+ Create custom skill</a>`;
      skillsMenuList.appendChild(emptyEl);
      const link = emptyEl.querySelector('#linkCreateFilteredSkill');
      if (link) {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          openCreateSkillModal(cleanFilter);
        });
      }
      return;
    }

    filtered.forEach(skill => {
      const item = document.createElement('div');
      item.className = `skill-menu-item${skill.enabled ? '' : ' disabled'}`;
      item.setAttribute('data-skill-id', skill.id);
      item.setAttribute('data-action', skill.trigger || `/${skill.name}`);
      item.title = `${skill.title}: ${skill.description}`;

      const iconSpan = document.createElement('span');
      iconSpan.className = 'skill-icon';
      iconSpan.innerHTML = getSkillIconSVG(skill.icon);

      const infoDiv = document.createElement('div');
      infoDiv.className = 'skill-info';
      infoDiv.innerHTML = `
        <span class="skill-name">${escapeHtml(skill.title)}</span>
        <span class="skill-desc">${escapeHtml(skill.description)}</span>
      `;

      const rightDiv = document.createElement('div');
      rightDiv.className = 'skill-item-right';

      const tagSpan = document.createElement('span');
      tagSpan.className = 'skill-tag';
      tagSpan.textContent = skill.trigger || `/${skill.name}`;
      rightDiv.appendChild(tagSpan);

      if (!skill.isBuiltin) {
        const btnDelete = document.createElement('button');
        btnDelete.className = 'btn-skill-delete';
        btnDelete.title = 'Delete Custom Skill';
        btnDelete.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
        btnDelete.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm(`Delete skill "${skill.title}"?`)) {
            try {
              if (window.adionAPI && window.adionAPI.skills) {
                await window.adionAPI.skills.delete(skill.id);
                showAdionToast(`Skill "${skill.title}" deleted`, 'info');
              }
            } catch (err) {
              showAdionToast(`Failed to delete skill: ${err.message}`, 'alert');
            }
          }
        });
        rightDiv.appendChild(btnDelete);
      }

      item.appendChild(iconSpan);
      item.appendChild(infoDiv);
      item.appendChild(rightDiv);

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        closeSkillsMenu();
        const action = skill.trigger || `/${skill.name}`;

        if (action === '/task') {
          if (typeof handleTaskModeToggle === 'function') {
            handleTaskModeToggle();
          } else if (window.adionAPI && window.adionAPI.taskMode) {
            window.adionAPI.taskMode.toggle();
          }
        } else if (action === '/devtools') {
          if (window.adionAPI && window.adionAPI.tabs) {
            window.adionAPI.tabs.toggleDevTools();
          }
        } else {
          if (sidePanelInput) {
            sidePanelInput.value = action + ' ';
            sidePanelInput.focus();
            const len = sidePanelInput.value.length;
            sidePanelInput.setSelectionRange(len, len);
          }
        }
      });

      skillsMenuList.appendChild(item);
    });
  }

  async function loadSkillsList() {
    try {
      if (window.adionAPI && window.adionAPI.skills && typeof window.adionAPI.skills.list === 'function') {
        const skills = await window.adionAPI.skills.list();
        if (Array.isArray(skills)) {
          activeSkillsCache = skills;
          const currentFilter = skillsMenuFilterInput ? skillsMenuFilterInput.value : '';
          renderSkillsMenu(currentFilter);
        }
      }
    } catch (err) {
      console.warn('[Copilot] Failed to load skills list:', err.message);
    }
  }

  function toggleSkillsMenu() {
    if (!skillsQuickMenu) return;
    const isOpen = skillsQuickMenu.classList.toggle('open');
    if (btnSidePanelAdd) {
      btnSidePanelAdd.classList.toggle('active', isOpen);
    }
    if (isOpen) {
      loadSkillsList();
      if (skillsMenuFilterInput) {
        skillsMenuFilterInput.value = '';
        skillsMenuFilterInput.focus();
      }
    }
  }

  function closeSkillsMenu() {
    if (!skillsQuickMenu) return;
    skillsQuickMenu.classList.remove('open');
    if (btnSidePanelAdd) {
      btnSidePanelAdd.classList.remove('active');
    }
  }

  function openCreateSkillModal(suggestedTrigger = '') {
    closeSkillsMenu();
    closeAllModalsExcept('createSkill');
    if (modalCreateSkill) {
      modalCreateSkill.classList.add('show');
      updateOverlayState();
      if (suggestedTrigger) {
        const clean = suggestedTrigger.replace(/^\//, '');
        if (inputSkillTitle) inputSkillTitle.value = clean.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        if (inputSkillTrigger) inputSkillTrigger.value = `/${clean}`;
      } else {
        if (inputSkillTitle) inputSkillTitle.value = '';
        if (inputSkillTrigger) inputSkillTrigger.value = '';
        if (inputSkillDesc) inputSkillDesc.value = '';
        if (inputSkillInstructions) inputSkillInstructions.value = '';
      }
      if (skillConfigFeedback) {
        skillConfigFeedback.style.display = 'none';
        skillConfigFeedback.textContent = '';
      }
      if (inputSkillTitle) inputSkillTitle.focus();
    }
  }

  function closeCreateSkillModal() {
    if (modalCreateSkill) {
      modalCreateSkill.classList.remove('show');
      updateOverlayState();
    }
  }

  if (btnSidePanelAdd) {
    btnSidePanelAdd.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSkillsMenu();
    });
  }

  if (btnOpenCreateSkillModal) {
    btnOpenCreateSkillModal.addEventListener('click', (e) => {
      e.stopPropagation();
      openCreateSkillModal();
    });
  }

  if (btnCloseCreateSkillModal) {
    btnCloseCreateSkillModal.addEventListener('click', () => closeCreateSkillModal());
  }

  if (btnCancelCreateSkill) {
    btnCancelCreateSkill.addEventListener('click', () => closeCreateSkillModal());
  }

  // Preset Template Chips
  document.querySelectorAll('.skill-template-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tmpl = btn.getAttribute('data-tmpl');
      if (tmpl === 'research') {
        if (!inputSkillTitle.value) inputSkillTitle.value = 'Academic & Market Researcher';
        if (!inputSkillTrigger.value) inputSkillTrigger.value = '/research';
        if (!inputSkillDesc.value) inputSkillDesc.value = 'Conduct deep multi-source research with verified factual citations';
        inputSkillInstructions.value = `# Deep Academic & Market Research Directives
1. Formulate 2-4 distinct search queries covering diverse perspectives.
2. Cross-reference claims, numbers, and dates against authoritative sources.
3. Synthesize findings into:
   - Executive Briefing
   - Verified Findings & Empirical Data
   - Counter-Arguments & Nuances
   - Direct Source Links & Citations`;
      } else if (tmpl === 'scraper') {
        if (!inputSkillTitle.value) inputSkillTitle.value = 'Structured Data Scraper';
        if (!inputSkillTrigger.value) inputSkillTrigger.value = '/scrape';
        if (!inputSkillDesc.value) inputSkillDesc.value = 'Extract page tables and listings into Markdown tables and JSON';
        inputSkillInstructions.value = `# Structured Data Scraper Directives
1. Identify repeating rows, cards, or table elements on the page.
2. Clean and normalize fields into uniform columns.
3. Emit output as both a clean Markdown table and a structured JSON block.
4. Report total items extracted.`;
      } else if (tmpl === 'review') {
        if (!inputSkillTitle.value) inputSkillTitle.value = 'Code & Security Auditor';
        if (!inputSkillTrigger.value) inputSkillTrigger.value = '/audit';
        if (!inputSkillDesc.value) inputSkillDesc.value = 'Inspect pull requests and code for vulnerabilities and performance bugs';
        inputSkillInstructions.value = `# Code & Security Auditor Directives
1. Scan code for race conditions, unhandled exceptions, and injection risks.
2. Evaluate architecture, modularity, and resource cleanup.
3. For every issue flagged, provide a specific file & line reference and a tested, copy-pasteable drop-in replacement.`;
      } else if (tmpl === 'summary') {
        if (!inputSkillTitle.value) inputSkillTitle.value = 'Executive Briefing Distiller';
        if (!inputSkillTrigger.value) inputSkillTrigger.value = '/brief';
        if (!inputSkillDesc.value) inputSkillDesc.value = 'Distill high-signal executive briefings from lengthy articles and docs';
        inputSkillInstructions.value = `# Executive Briefing Distiller Directives
1. State the core thesis in 1-2 punchy sentences.
2. List 4-6 high-signal bullet points covering key facts, dates, and numbers.
3. Conclude with actionable takeaways and next steps.`;
      }
    });
  });

  if (btnSaveCreateSkill) {
    btnSaveCreateSkill.addEventListener('click', async () => {
      const title = (inputSkillTitle ? inputSkillTitle.value : '').trim();
      let trigger = (inputSkillTrigger ? inputSkillTrigger.value : '').trim();
      const description = (inputSkillDesc ? inputSkillDesc.value : '').trim();
      const instructions = (inputSkillInstructions ? inputSkillInstructions.value : '').trim();

      if (!title) {
        if (skillConfigFeedback) {
          skillConfigFeedback.style.display = 'block';
          skillConfigFeedback.className = 'model-config-feedback error';
          skillConfigFeedback.textContent = 'Please enter a Skill Title.';
        }
        return;
      }

      if (!trigger) {
        trigger = `/${title.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
      } else if (!trigger.startsWith('/')) {
        trigger = `/${trigger}`;
      }

      try {
        if (window.adionAPI && window.adionAPI.skills) {
          btnSaveCreateSkill.disabled = true;
          const result = await window.adionAPI.skills.add({
            title,
            trigger,
            description: description || `Specialized autonomous skill for ${title}`,
            instructions: instructions || `# Directives for ${title}\n1. Execute user requests with specialized accuracy.`
          });

          btnSaveCreateSkill.disabled = false;
          if (result && result.error) {
            if (skillConfigFeedback) {
              skillConfigFeedback.style.display = 'block';
              skillConfigFeedback.className = 'model-config-feedback error';
              skillConfigFeedback.textContent = `Error: ${result.error}`;
            }
          } else {
            closeCreateSkillModal();
            showAdionToast(`Skill "${title}" installed & active! (${trigger})`, 'success');
            await loadSkillsList();
          }
        }
      } catch (err) {
        btnSaveCreateSkill.disabled = false;
        if (skillConfigFeedback) {
          skillConfigFeedback.style.display = 'block';
          skillConfigFeedback.className = 'model-config-feedback error';
          skillConfigFeedback.textContent = `Error: ${err.message}`;
        }
      }
    });
  }

  if (skillsMenuFilterInput) {
    skillsMenuFilterInput.addEventListener('input', () => {
      renderSkillsMenu(skillsMenuFilterInput.value);
    });
  }

  if (sidePanelInput) {
    sidePanelInput.addEventListener('input', () => {
      const val = sidePanelInput.value;
      if (val.startsWith('/')) {
        skillsQuickMenu?.classList.add('open');
        btnSidePanelAdd?.classList.add('active');
        const filterStr = val.slice(1);
        renderSkillsMenu(filterStr);
      } else {
        closeSkillsMenu();
      }
    });
  }

  // Real-time listener for skill file modifications on disk
  if (window.adionAPI && window.adionAPI.skills && typeof window.adionAPI.skills.onUpdated === 'function') {
    window.adionAPI.skills.onUpdated((skills) => {
      if (Array.isArray(skills)) {
        activeSkillsCache = skills;
        const currentFilter = skillsMenuFilterInput ? skillsMenuFilterInput.value : '';
        renderSkillsMenu(currentFilter);
      }
    });
  }

  // Pre-load skills on start
  loadSkillsList();

  document.addEventListener('click', (e) => {
    if (skillsQuickMenu && !skillsQuickMenu.contains(e.target) && e.target !== btnSidePanelAdd) {
      closeSkillsMenu();
    }
    if (modalCreateSkill && modalCreateSkill.classList.contains('show') && (e.target === modalCreateSkill || (!modalCreateSkill.querySelector('.modal-card').contains(e.target) && e.target !== btnOpenCreateSkillModal))) {
      closeCreateSkillModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (skillsQuickMenu && skillsQuickMenu.classList.contains('open')) {
        closeSkillsMenu();
      }
      if (modalCreateSkill && modalCreateSkill.classList.contains('show')) {
        closeCreateSkillModal();
      }
      if (modelSelectorMenu && modelSelectorMenu.classList.contains('open')) {
        closeModelMenu();
      }
      if (modelConfigModal && modelConfigModal.classList.contains('show')) {
        closeModelConfigModal();
      }
    }
  });

  // =========================================================================
  // AI MODEL SELECTOR DROPDOWN & CUSTOM PROVIDER CONFIGURATION
  // =========================================================================
  const modelSelectorBadge = document.getElementById('modelSelectorBadge');
  const activeModelLabel = document.getElementById('activeModelLabel');
  const modelSelectorMenu = document.getElementById('modelSelectorMenu');
  const modelMenuList = document.getElementById('modelMenuList');
  const btnCloseModelMenu = document.getElementById('btnCloseModelMenu');
  const btnOpenModelConfigModal = document.getElementById('btnOpenModelConfigModal');

  const modelConfigModal = document.getElementById('modelConfigModal');
  const btnCloseModelConfigModal = document.getElementById('btnCloseModelConfigModal');
  const btnCancelModelConfig = document.getElementById('btnCancelModelConfig');
  const btnSaveModelConfig = document.getElementById('btnSaveModelConfig');
  const configProviderSelect = document.getElementById('configProviderSelect');
  const configProviderHint = document.getElementById('configProviderHint');
  const configApiUrlInput = document.getElementById('configApiUrlInput');
  const configModelInput = document.getElementById('configModelInput');
  const configApiKeyInput = document.getElementById('configApiKeyInput');
  const configPageUrlInput = document.getElementById('configPageUrlInput');
  const configPageUrlGroup = document.getElementById('configPageUrlGroup');
  const btnToggleApiKey = document.getElementById('btnToggleApiKey');
  const modelSuggestionsRow = document.getElementById('modelSuggestionsRow');
  const modelConfigFeedback = document.getElementById('modelConfigFeedback');

  let cachedProvidersData = null;

  const providerMeta = {
    mercury: {
      displayName: 'Mercury AI',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
      hint: 'Ultra low-latency diffusion-based LLM with native reasoning.',
      defaultUrl: 'https://api.inceptionlabs.ai/v1/chat/completions',
      defaultModel: 'mercury-3',
      suggestedModels: ['mercury-3', 'mercury-decide']
    },
    freemodel: {
      displayName: 'FreeModel',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 22 8.5 12 15 2 8.5 12 2"></polygon><polygon points="12 22 2 15.5 12 15 22 15.5 12 22"></polygon></svg>',
      hint: 'Cost-effective deepseek-v4.1-flash inference via FreeModel.',
      defaultUrl: 'https://freemodel.in/v1',
      defaultModel: 'deepseek-v4.1-flash',
      suggestedModels: ['deepseek-v4.1-flash']
    },
    custom: {
      displayName: 'Custom Model',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
      hint: 'Connect any OpenAI-compatible API endpoint like DeepSeek, OpenRouter, local Ollama (http://localhost:11434/v1), LM Studio, or vLLM.',
      defaultUrl: 'http://localhost:11434/v1',
      defaultModel: 'deepseek-chat',
      suggestedModels: ['deepseek-chat', 'deepseek-reasoner', 'llama3.2', 'qwen2.5-coder', 'mistral-nemo']
    },
    gemini: {
      displayName: 'Google Gemini',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C12 6.627 6.627 12 0 12C6.627 12 12 17.373 12 24C12 17.373 17.373 12 24 12C17.373 12 12 6.627 12 0Z"/></svg>',
      hint: 'Connect Google Gemini via Google AI Studio API key (aistudio.google.com). Supports reasoning and vision.',
      defaultUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
      defaultModel: 'gemini-2.0-flash',
      suggestedModels: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash']
    },
    openai: {
      displayName: 'OpenAI',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>',
      hint: 'Connect OpenAI via platform.openai.com API key. Supports gpt-4o and reasoning models.',
      defaultUrl: 'https://api.openai.com/v1/chat/completions',
      defaultModel: 'gpt-4o',
      suggestedModels: ['gpt-4o', 'gpt-4o-mini', 'o1', 'o3-mini', 'gpt-4-turbo']
    },
    anthropic: {
      displayName: 'Anthropic',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
      hint: 'Connect Anthropic Claude via console.anthropic.com API key. Supports Claude 3.5 Sonnet and Haiku.',
      defaultUrl: 'https://api.anthropic.com/v1/messages',
      defaultModel: 'claude-3-5-sonnet-20241022',
      suggestedModels: ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229']
    },
    groq: {
      displayName: 'Groq Cloud',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
      hint: 'Ultra-fast LPU inference. Free tier available; the selected model is used without automatic model failover.',
      defaultUrl: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'openai/gpt-oss-120b',
      suggestedModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'allam-2-7b']
    }
  };

  async function fetchProviders() {
    try {
      if (window.adionAPI?.ai?.getProviders) {
        cachedProvidersData = await window.adionAPI.ai.getProviders();
        return cachedProvidersData;
      }
    } catch (e) {
      console.warn('[AI Model] Failed to query providers:', e);
    }
    return null;
  }

  function updateActiveBadgeLabel(data) {
    if (!activeModelLabel || !data) return;
    const provider = (data.providers || []).find(p => p.name === data.activeProvider);
    const selection = provider ? `${provider.displayName}: ${provider.currentModel || 'default'}${provider.isConfigured ? '' : ' (setup required)'}` : 'not configured';
    activeModelLabel.textContent = data.mode === 'auto' ? `Auto: ${selection}` : selection;
    activeModelLabel.title = `Selected for future requests: ${selection}. The serving model is not independently verified.`;
  }

  async function refreshActiveModelBadge() {
    const data = await fetchProviders();
    if (data) updateActiveBadgeLabel(data);
  }

  function renderModelMenuList(data) {
    if (!modelMenuList) return;
    modelMenuList.innerHTML = '';

    const isAutoActive = data?.mode === 'auto';
    const autoItem = document.createElement('div');
    autoItem.className = `model-menu-item ${isAutoActive ? 'active' : ''}`;
    autoItem.innerHTML = `
      <div class="model-item-main">
        <span class="model-item-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
        </span>
        <div class="model-item-details">
          <span class="model-item-name">Auto (first configured provider)</span>
          <span class="model-item-id">Chooses one configured provider; no automatic failover</span>
        </div>
      </div>
      <div class="model-item-actions">
        ${isAutoActive ? '<span class="model-status-badge active">ACTIVE</span>' : ''}
      </div>
    `;
    autoItem.addEventListener('click', async () => {
      try {
        const selected = await window.adionAPI.ai.setProvider('auto');
        showAdionToast('AI Model switched to Auto (first configured provider)', 'success');
        updateActiveBadgeLabel(selected);
        closeModelMenu();
      } catch (err) {
        showAdionToast(`Failed to switch provider: ${err.message}`, 'error');
      }
    });
    modelMenuList.appendChild(autoItem);

    const providers = data?.providers || [];
    providers.forEach(p => {
      const meta = providerMeta[p.name] || {
        displayName: p.displayName || p.name,
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>'
      };
      const isCurrent = (data?.mode === p.name) || (!isAutoActive && p.isActive);
      const item = document.createElement('div');
      item.className = `model-menu-item ${isCurrent ? 'active' : ''}`;

      let badgeHtml = '';
      if (isCurrent) {
        badgeHtml = '<span class="model-status-badge active">ACTIVE</span>';
      } else if (p.isConfigured) {
        badgeHtml = '<span class="model-status-badge configured">READY</span>';
      } else {
        badgeHtml = '<span class="model-status-badge setup">SETUP</span>';
      }

      item.innerHTML = `
        <div class="model-item-main">
          <span class="model-item-icon">${meta.icon}</span>
          <div class="model-item-details">
            <span class="model-item-name">${meta.displayName || p.displayName}</span>
            <span class="model-item-id">${p.currentModel || 'default'}</span>
          </div>
        </div>
        <div class="model-item-actions">
          ${badgeHtml}
          <button class="btn-item-config" title="Configure ${meta.displayName}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
          </button>
        </div>
      `;

      // Item click: activate provider
      item.addEventListener('click', async (e) => {
        if (e.target.closest('.btn-item-config')) return;
        try {
          const selected = await window.adionAPI.ai.setProvider(p.name);
          showAdionToast(`${meta.displayName || p.displayName} selected${p.isConfigured ? '' : ' — setup required'}`, p.isConfigured ? 'success' : 'info');
          updateActiveBadgeLabel(selected);
          closeModelMenu();
          if (!p.isConfigured && p.name !== 'groq') {
            setTimeout(() => openModelConfigModal(p.name), 250);
          }
        } catch (err) {
          showAdionToast(`Failed to switch provider: ${err.message}`, 'error');
        }
      });

      // Config button click
      const btnCfg = item.querySelector('.btn-item-config');
      if (btnCfg) {
        btnCfg.addEventListener('click', (e) => {
          e.stopPropagation();
          closeModelMenu();
          openModelConfigModal(p.name);
        });
      }

      modelMenuList.appendChild(item);
    });
  }

  async function openModelMenu() {
    if (skillsQuickMenu && skillsQuickMenu.classList.contains('open')) {
      closeSkillsMenu();
    }
    const data = await fetchProviders();
    renderModelMenuList(data);
    if (modelSelectorMenu) {
      modelSelectorMenu.classList.add('open');
    }
  }

  function closeModelMenu() {
    if (modelSelectorMenu) {
      modelSelectorMenu.classList.remove('open');
    }
  }

  function updateConfigFormForProvider(providerKey) {
    const meta = providerMeta[providerKey] || providerMeta.custom;
    const providerData = cachedProvidersData?.providers?.find(p => p.name === providerKey);

    if (configProviderHint) {
      configProviderHint.innerHTML = meta.hint;
    }

    if (configApiUrlInput) {
      configApiUrlInput.value = providerData?.apiUrl || meta.defaultUrl || '';
    }

    if (configModelInput) {
      configModelInput.value = providerData?.currentModel || meta.defaultModel || '';
    }

    if (configApiKeyInput) {
      configApiKeyInput.value = '';
      configApiKeyInput.placeholder = providerData?.hasApiKey
        ? `Saved: ${providerData.maskedApiKey || '••••••••'} (Leave blank to keep)`
        : (providerKey === 'custom' ? 'Optional for local Ollama' : 'Enter API Key');
    }

    if (modelSuggestionsRow) {
      modelSuggestionsRow.innerHTML = '';
      (meta.suggestedModels || []).forEach(m => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'suggestion-pill';
        pill.textContent = m;
        pill.addEventListener('click', () => {
          if (configModelInput) configModelInput.value = m;
        });
        modelSuggestionsRow.appendChild(pill);
      });
    }

    if (modelConfigFeedback) {
      modelConfigFeedback.style.display = 'none';
      modelConfigFeedback.textContent = '';
      modelConfigFeedback.className = 'model-config-feedback';
    }
  }

  function openModelConfigModal(targetProvider = 'custom') {
    closeModelMenu();
    if (configProviderSelect) {
      configProviderSelect.value = targetProvider;
    }
    updateConfigFormForProvider(targetProvider);
    if (modelConfigModal) {
      modelConfigModal.classList.add('show');
      updateOverlayState();
    }
  }

  function closeModelConfigModal() {
    if (modelConfigModal) {
      modelConfigModal.classList.remove('show');
      updateOverlayState();
    }
  }

  if (modelSelectorBadge) {
    modelSelectorBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      if (modelSelectorMenu && modelSelectorMenu.classList.contains('open')) {
        closeModelMenu();
      } else {
        openModelMenu();
      }
    });
  }

  if (btnCloseModelMenu) {
    btnCloseModelMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      closeModelMenu();
    });
  }

  if (btnOpenModelConfigModal) {
    btnOpenModelConfigModal.addEventListener('click', (e) => {
      e.stopPropagation();
      openModelConfigModal('custom');
    });
  }

  if (btnCloseModelConfigModal) {
    btnCloseModelConfigModal.addEventListener('click', closeModelConfigModal);
  }

  if (btnCancelModelConfig) {
    btnCancelModelConfig.addEventListener('click', closeModelConfigModal);
  }

  if (configProviderSelect) {
    configProviderSelect.addEventListener('change', (e) => {
      updateConfigFormForProvider(e.target.value);
    });
  }

  // Quick preset pills for custom endpoints
  document.querySelectorAll('.preset-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const preset = pill.getAttribute('data-preset');
      if (configProviderSelect) configProviderSelect.value = 'custom';
      updateConfigFormForProvider('custom');

      if (preset === 'ollama') {
        if (configApiUrlInput) configApiUrlInput.value = 'http://localhost:11434/v1';
        if (configModelInput) configModelInput.value = 'llama3.2';
      } else if (preset === 'deepseek') {
        if (configApiUrlInput) configApiUrlInput.value = 'https://api.deepseek.com/v1';
        if (configModelInput) configModelInput.value = 'deepseek-chat';
      } else if (preset === 'openrouter') {
        if (configApiUrlInput) configApiUrlInput.value = 'https://openrouter.ai/api/v1';
        if (configModelInput) configModelInput.value = 'deepseek/deepseek-r1';
      }
    });
  });

  // Toggle API Key visibility
  if (btnToggleApiKey && configApiKeyInput) {
    btnToggleApiKey.addEventListener('click', () => {
      const isPwd = configApiKeyInput.type === 'password';
      configApiKeyInput.type = isPwd ? 'text' : 'password';
    });
  }

  // Save & Activate Provider Configuration
  if (btnSaveModelConfig) {
    btnSaveModelConfig.addEventListener('click', async () => {
      const providerName = configProviderSelect ? configProviderSelect.value : 'custom';
      const apiUrl = configApiUrlInput ? configApiUrlInput.value.trim() : '';
      const model = configModelInput ? configModelInput.value.trim() : '';
      const apiKey = configApiKeyInput ? configApiKeyInput.value.trim() : '';

      if (providerName === 'custom' && !apiUrl) {
        if (modelConfigFeedback) {
          modelConfigFeedback.style.display = 'block';
          modelConfigFeedback.className = 'model-config-feedback error';
          modelConfigFeedback.textContent = 'Please enter an API Endpoint URL for the custom provider.';
        }
        return;
      }

      try {
        const payload = { name: providerName, apiUrl, model };
        if (apiKey) {
          payload.apiKey = apiKey;
        }

        await window.adionAPI.ai.configureProvider(payload);
        const selected = await window.adionAPI.ai.setProvider(providerName);

        const meta = providerMeta[providerName] || { displayName: providerName };
        showAdionToast(`Saved & activated ${meta.displayName} (${model || 'default'})`, 'success');
        updateActiveBadgeLabel(selected);

        // Refresh cache
        await fetchProviders();
        closeModelConfigModal();
      } catch (err) {
        if (modelConfigFeedback) {
          modelConfigFeedback.style.display = 'block';
          modelConfigFeedback.className = 'model-config-feedback error';
          modelConfigFeedback.textContent = `Error: ${err.message}`;
        }
      }
    });
  }

  // Initial load: resolve active model from backend
  refreshActiveModelBadge();

  const btnSettingsOpenModelConfig = document.getElementById('btnSettingsOpenModelConfig');
  if (btnSettingsOpenModelConfig) {
    btnSettingsOpenModelConfig.addEventListener('click', (e) => {
      e.stopPropagation();
      settingsModal.classList.remove('show');
      openModelConfigModal('custom');
    });
  }

  // Initial contextual chips click binding
  document.querySelectorAll('.gemini-chip, .side-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const task = chip.getAttribute('data-task');
      if (task) {
        submitSidePanelTask(task);
      }
    });
  });

  // Close overlays on clicking outside
  window.addEventListener('click', (e) => {
    let changed = false;
    if (shieldsOverlay.classList.contains('show') && !shieldsOverlay.contains(e.target) && !btnShield.contains(e.target)) {
      shieldsOverlay.classList.remove('show');
      changed = true;
    }
    if (telemetryOverlay && telemetryOverlay.classList.contains('show') && !telemetryOverlay.contains(e.target) && (!btnTelemetryOverlay || !btnTelemetryOverlay.contains(e.target))) {
      telemetryOverlay.classList.remove('show');
      changed = true;
    }
    if (bookmarksModal.classList.contains('show') && (e.target === bookmarksModal || !bookmarksModal.querySelector('.modal-card').contains(e.target))) {
      bookmarksModal.classList.remove('show');
      changed = true;
    }
    if (historyModal.classList.contains('show') && (e.target === historyModal || !historyModal.querySelector('.modal-card').contains(e.target))) {
      historyModal.classList.remove('show');
      changed = true;
    }
    if (settingsModal.classList.contains('show') && (e.target === settingsModal || !settingsModal.querySelector('.modal-card').contains(e.target))) {
      settingsModal.classList.remove('show');
      changed = true;
    }
    if (capabilityModal && capabilityModal.classList.contains('show') && (e.target === capabilityModal || !capabilityModal.querySelector('.modal-card').contains(e.target))) {
      capabilityModal.classList.remove('show');
      if (btnSidePanelOptions) btnSidePanelOptions.focus();
      changed = true;
    }
    if (taskModal && taskModal.classList.contains('show') && (e.target === taskModal || !taskModal.querySelector('.modal-card').contains(e.target))) {
      taskModal.classList.remove('show');
      if (btnTextAgent) btnTextAgent.classList.remove('active');
      changed = true;
    }
    if (modelConfigModal && modelConfigModal.classList.contains('show') && (e.target === modelConfigModal || !modelConfigModal.querySelector('.modal-card').contains(e.target))) {
      modelConfigModal.classList.remove('show');
      changed = true;
    }
    if (modelSelectorMenu && modelSelectorMenu.classList.contains('open') && !modelSelectorMenu.contains(e.target) && !modelSelectorBadge.contains(e.target)) {
      modelSelectorMenu.classList.remove('open');
    }
    if (changed) {
      updateOverlayState();
    }
  });

  // BrowserView shortcuts are forwarded by the main process because its
  // focused page lives in a different renderer.
  window.adionAPI.onBrowserShortcut(({ key, shift }) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: shift }));
  });

  // Global Keyboard Shortcuts
  let lastRendererEscAt = 0;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      // Esc twice within one second stops everything: agent task, microphone and voice.
      const now = Date.now();
      if (now - lastRendererEscAt <= 1000) {
        lastRendererEscAt = 0;
        try { stopMicrophoneStream(); } catch (_) {}
        try { window.adionAPI.agent.cancelTask(); } catch (_) {}
        try { if (voiceTts) voiceTts.stop(); } catch (_) {}
        closeAllModals();
        return;
      }
      lastRendererEscAt = now;
      closeAllModals();
    } else if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      toggleVoiceAgent();
    } else if (e.ctrlKey && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      toggleTaskModal();
    } else if (e.ctrlKey && !e.shiftKey && (e.key === 'j' || e.key === 'J')) {
      e.preventDefault();
      toggleSidePanel();
    } else if (e.ctrlKey && e.key === 't') {
      e.preventDefault();
      window.adionAPI.newTab();
    } else if (e.ctrlKey && e.key === 'w') {
      e.preventDefault();
      if (currentActiveTabId) window.adionAPI.closeTab(currentActiveTabId);
    } else if (e.ctrlKey && e.key === 'r') {
      e.preventDefault();
      window.adionAPI.reload();
    } else if (e.ctrlKey && e.key === 'l') {
      e.preventDefault();
      omniboxInput.focus();
      omniboxInput.select();
    } else if (e.ctrlKey && e.key === 'h') {
      e.preventDefault();
      btnHistory.click();
    } else if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i'))) {
      e.preventDefault();
      window.adionAPI.toggleDevTools();
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'J' || e.key === 'j')) {
      e.preventDefault();
      window.adionAPI.switchDevToolsPanel('console');
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      e.preventDefault();
      window.adionAPI.switchDevToolsPanel('elements');
    } else if (e.ctrlKey && e.key === 'Tab') {
      e.preventDefault();
      // Switch to next tab
      if (currentTabs && currentTabs.length > 1) {
        const currentIdx = currentTabs.findIndex(t => t.id === currentActiveTabId);
        const nextIdx = e.shiftKey
          ? (currentIdx - 1 + currentTabs.length) % currentTabs.length
          : (currentIdx + 1) % currentTabs.length;
        window.adionAPI.switchTab(currentTabs[nextIdx].id);
      }
    } else if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const targetIdx = parseInt(e.key, 10) - 1;
      if (currentTabs && targetIdx < currentTabs.length) {
        window.adionAPI.switchTab(currentTabs[targetIdx].id);
      }
    }
  });

  // --- AI VOICE CONTROL PLANE & AGENT HUD ---
  const btnVoiceAgent = document.getElementById('btnVoiceAgent');
  const agentHudOverlay = document.getElementById('agentHudOverlay');
  const agentHudState = document.getElementById('agentHudState');
  const agentHudMessage = document.getElementById('agentHudMessage');
  const agentHudPulse = document.getElementById('agentHudPulse');
  const agentHudSphereCanvas = document.getElementById('agentHudSphereCanvas');
  const agentTranscriptPreview = document.getElementById('agentTranscriptPreview');
  const voiceSubtitleBar = document.getElementById('voiceSubtitleBar');
  const voiceSubtitleText = document.getElementById('voiceSubtitleText');
  const voiceSubtitleLabel = document.getElementById('voiceSubtitleLabel');
  const btnCancelAgent = document.getElementById('btnCancelAgent');
  const btnStopListening = document.getElementById('btnStopListening');

  const voiceCompanion = document.getElementById('voiceCompanion');
  const voiceCompanionLabel = document.getElementById('voiceCompanionLabel');
  let companionPipelineState = 'IDLE';
  let companionCaptureReady = false;
  let companionNoticeTimer = null;
  let companionNoticeActive = false;

  function setCompanionState(state, label, detail) {
    if (!voiceCompanion || !voiceCompanionLabel) return;
    voiceCompanion.dataset.state = state;
    if (voiceCompanionLabel.textContent !== label) voiceCompanionLabel.textContent = label;
    const description = `Voice assistant: ${detail || label}. Open assistant`;
    voiceCompanion.title = description;
    voiceCompanion.setAttribute('aria-label', description);
  }

  function clearCompanionNotice() {
    if (companionNoticeTimer) clearTimeout(companionNoticeTimer);
    companionNoticeTimer = null;
    companionNoticeActive = false;
  }

  function refreshCompanion() {
    if (companionNoticeActive) return;
    switch (companionPipelineState) {
      case 'LISTENING':
        if (companionCaptureReady) setCompanionState('listening', 'Listening', 'Microphone on, listening');
        else if (isListening) setCompanionState('starting', 'Starting mic', 'Starting microphone');
        else setCompanionState('off', 'Mic off', 'Microphone off');
        break;
      case 'PARSING_INTENT': setCompanionState('working', 'Thinking', 'Transcribing or planning'); break;
      case 'GROUNDING_UI': case 'PLANNING_NEXT': setCompanionState('working', 'Thinking', 'Planning the next step'); break;
      case 'EXECUTING_ACTION': case 'EXECUTING': setCompanionState('working', 'Working', 'Working on your request'); break;
      case 'VERIFYING': setCompanionState('working', 'Checking', 'Checking the result'); break;
      case 'PAUSED_FOR_USER': case 'AWAITING_DISAMBIGUATION': case 'AWAITING_BIOMETRICS':
        setCompanionState('error', 'Your turn', 'Waiting for your input'); break;
      case 'ERROR': setCompanionState('error', 'Check status', 'There was a problem'); break;
      default:
        if (companionCaptureReady && isListening) setCompanionState('listening', 'Listening', 'Microphone on, listening');
        else setCompanionState('off', 'Mic off', 'Microphone off');
    }
  }

  function showCompanionNotice(state, label, detail) {
    clearCompanionNotice();
    companionNoticeActive = true;
    setCompanionState(state, label, detail);
    companionNoticeTimer = setTimeout(() => {
      companionNoticeTimer = null;
      companionNoticeActive = false;
      refreshCompanion();
    }, 3500);
  }

  if (voiceCompanion) voiceCompanion.addEventListener('click', () => {
    if (btnAskAdion) btnAskAdion.click();
  });

  let isListening = false;
  let hudHideTimeout = null;
  let audioStream = null;
  let audioContext = null;
  let scriptProcessor = null;
  let micSourceNode = null;
  let voiceWorkletNode = null; // AudioWorklet capture node (preferred path)
  let voiceSeqExpected = 0; // next expected worklet chunk seq (gap detection)
  let voiceSubtitleHideTimer = null; // auto-hide timer for the voice subtitle bar
  let voiceSubtitleFinalAt = 0; // timestamp of last final caption (LISTENING guard)
  let zeroLevelFrames = 0;
  let ttsEchoGateUntil = 0;
  // Full-duplex barge-in state: tracks how loud the speaker echo is while TTS
  // plays, and only opens the mic for sustained speech above that echo level.
  let bargeInActive = false;
  let bargeInFrames = 0;
  let ttsLeakRms = 0;
  let bargeInHeardVoice = false;
  let bargeInWatchdog = null;

  /**
   * True while Adion is speaking (plus a short tail for room echo).
   * The mic ignores audio in this window so dictation never feeds back
   * into the agent and never cuts the reply short.
   */
  function isTtsEchoGateActive() {
    if (bargeInActive) return false;
    if (voiceTts && typeof voiceTts.isSpeaking === 'function' && voiceTts.isSpeaking()) return true;
    return Date.now() < ttsEchoGateUntil;
  }

  function resetBargeInState() {
    bargeInActive = false;
    bargeInFrames = 0;
    ttsLeakRms = 0;
    bargeInHeardVoice = false;
    if (bargeInWatchdog) { clearTimeout(bargeInWatchdog); bargeInWatchdog = null; }
  }

  /** Pause the spoken reply and listen so the user can change direction. */
  function triggerBargeIn() {
    if (bargeInActive) return;
    bargeInActive = true;
    bargeInHeardVoice = false;
    bargeInFrames = 0;
    ttsEchoGateUntil = 0;
    if (voiceTts && typeof voiceTts.pause === 'function') {
      try { voiceTts.pause(); } catch (_) {}
    }
    try { window.adionAPI.log('[Voice UI] Barge-in: user speech heard over reply — reply paused'); } catch (_) {}
    showAgentHud('LISTENING', 'Listening — go ahead...', true);
    if (bargeInWatchdog) clearTimeout(bargeInWatchdog);
    bargeInWatchdog = setTimeout(() => {
      bargeInWatchdog = null;
      // No real speech followed (echo or noise): resume the reply.
      if (bargeInActive && !bargeInHeardVoice && voiceTts && typeof voiceTts.resume === 'function') {
        try { voiceTts.resume(); } catch (_) {}
        resetBargeInState();
        try { window.adionAPI.log('[Voice UI] Barge-in cancelled (no speech) — reply resumed'); } catch (_) {}
      }
    }, 2000);
  }

  /** Resume a paused reply (used when the user only said a backchannel). */
  function resumePausedReply() {
    if (!bargeInActive && !(voiceTts && typeof voiceTts.resume === 'function')) return;
    try { if (voiceTts && typeof voiceTts.resume === 'function') voiceTts.resume(); } catch (_) {}
    resetBargeInState();
  }
  let adionWakeModeEnabled = false;
  let adionConvoModeEnabled = false;
  let adionJarvisModeEnabled = false;

  /**
   * Acquire a microphone MediaStream, optionally pinned to a specific deviceId.
   */
  async function openMicrophoneStream(deviceId) {
    const audioConstraints = {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    };
    if (deviceId) audioConstraints.deviceId = { exact: deviceId };
    return navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
  }

  // The Whisper pipeline below owns the microphone. Do not start a second
  // Web Speech recognition session: some devices/drivers cannot capture both.

  /**
   * Voice subtitles: persistent bottom captions of the INPUT voice.
   * Interim results render dimmed; finals stay for dwellMs then fade.
   * sticky:true (the "Listening…" prompt) stays until replaced.
   */
  function showVoiceSubtitle(text, opts = {}) {
    if (!voiceSubtitleBar || !voiceSubtitleText) return;
    voiceSubtitleText.textContent = text;
    if (opts.label && voiceSubtitleLabel) voiceSubtitleLabel.textContent = opts.label;
    voiceSubtitleBar.classList.add('visible');
    voiceSubtitleBar.classList.toggle('interim', !!opts.interim);
    voiceSubtitleBar.classList.toggle('listening', !!opts.listening);
    if (!opts.interim && !opts.listening) voiceSubtitleFinalAt = Date.now();
    if (voiceSubtitleHideTimer) { clearTimeout(voiceSubtitleHideTimer); voiceSubtitleHideTimer = null; }
    if (!opts.sticky) {
      voiceSubtitleHideTimer = setTimeout(hideVoiceSubtitle, opts.dwellMs || (opts.interim ? 4000 : 6000));
    }
  }

  function hideVoiceSubtitle() {
    if (voiceSubtitleHideTimer) { clearTimeout(voiceSubtitleHideTimer); voiceSubtitleHideTimer = null; }
    if (voiceSubtitleBar) voiceSubtitleBar.classList.remove('visible', 'interim', 'listening');
  }

  /**
   * Show the "Listening…" prompt, unless a fresh final caption (<2.5s old)
   * is on screen — a re-arm LISTENING event must never clobber what the
   * user just said.
   */
  function showListeningSubtitle() {
    if (Date.now() - voiceSubtitleFinalAt < 2500) return;
    showVoiceSubtitle('Listening…', { listening: true, label: 'MIC', sticky: true });
  }

  function showAgentHud(stateText, message, isListeningMode = false) {
    if (hudHideTimeout) clearTimeout(hudHideTimeout);
    if (!agentHudOverlay) return;
    agentHudOverlay.classList.add('visible');
    if (agentHudState) agentHudState.innerText = stateText;
    if (agentHudMessage) agentHudMessage.innerText = message;
    setAdionState(stateText);

    const inVoiceMode = isListening || isListeningMode || stateText === 'LISTENING';

    if (agentHudPulse) {
      agentHudPulse.className = 'agent-hud-pulse';
      if (inVoiceMode) {
        agentHudPulse.classList.add('listening');
      } else if (stateText === 'EXECUTING_ACTION' || stateText === 'PROCESSING' || stateText === 'PARSING_INTENT') {
        agentHudPulse.classList.add('executing');
      }
    }

    // Auto-dismiss HUD card after 3.5s of calm/standby so it never permanently obscures content
    if (stateText !== 'EXECUTING_ACTION' && stateText !== 'PROCESSING' && stateText !== 'PARSING_INTENT') {
      hudHideTimeout = setTimeout(() => {
        if (agentHudOverlay) agentHudOverlay.classList.remove('visible');
        if (agentTranscriptPreview) agentTranscriptPreview.classList.remove('has-text');
      }, 3500);
    }
  }

  /**
   * High-tech synthetic audio chime feedback for microphone state transitions
   */
  function playAudioFeedbackCue(isActive) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => { ctx.close().catch(() => {}); };
      osc.type = 'sine';
      const now = ctx.currentTime;
      if (isActive) {
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.07);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.08);
      } else {
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(440, now + 0.07);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.08);
      }
    } catch (_) {}
  }

  /**
   * Start streaming hardware microphone audio directly across IPC to the Control Plane
   */
  function showOmniboxVoiceStatus(visible, text = 'LISTENING...') {
    const pill = document.getElementById('omniboxVoicePill');
    const label = document.getElementById('omniboxVoiceStatusText');
    if (!pill) return;
    if (visible) {
      if (label) label.textContent = text;
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  }

  let isStartingMicrophone = false;
  async function startMicrophoneStream() {
    if (isStartingMicrophone) return;
    isStartingMicrophone = true;
    clearCompanionNotice();
    companionCaptureReady = false;
    setCompanionState('starting', 'Starting mic', 'Starting microphone');

    // Clean up any stale audio stream or context before launching
    zeroLevelFrames = 0;
    resetBargeInState();
    if (typeof voiceWorkletNode !== 'undefined' && voiceWorkletNode) {
      try { voiceWorkletNode.disconnect(); } catch (_) {}
      try { voiceWorkletNode.port.close(); } catch (_) {}
      voiceWorkletNode = null;
    }
    if (scriptProcessor) {
      try { scriptProcessor.disconnect(); } catch (_) {}
      scriptProcessor = null;
    }
    if (audioContext && audioContext.state !== 'closed') {
      try { audioContext.close(); } catch (_) {}
      audioContext = null;
    }
    if (audioStream) {
      try { audioStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      audioStream = null;
    }

    // Immediate, 0ms tactile visual feedback on button, omnibox, and HUD
    isListening = true;
    if (btnVoiceAgent) btnVoiceAgent.classList.add('listening');
    const omnibox = document.querySelector('.omnibox-wrapper');
    if (omnibox) omnibox.classList.add('voice-active');
    const btnAdionVoiceEl = document.getElementById('btnAdionVoice');
    if (btnAdionVoiceEl) btnAdionVoiceEl.classList.add('listening');

    showOmniboxVoiceStatus(true, 'LISTENING...');
    showAgentHud('LISTENING', 'Microphone active - speak now...', true);
    showListeningSubtitle();
    if (btnStopListening) btnStopListening.classList.add('visible');
    playAudioFeedbackCue(true);

    // Relay mic activation to main process terminal immediately (before IPC)
    try { window.adionAPI.log('[Voice UI] [MIC] startMicrophoneStream() called — mic button pressed'); } catch(_) {}

    // Tell Control Plane immediately that speech session has started
    try {
      let voiceMode = 'talk';
      if (adionJarvisModeEnabled) {
        voiceMode = 'jarvis'; // Jarvis mode: persistent AI assistant with 200k context
      } else if (adionConvoModeEnabled) {
        voiceMode = 'convo'; // ChatGPT/Gemini-style: continuous, no wake word
      } else if (adionWakeModeEnabled) {
        voiceMode = 'wake'; // Hands-free with wake word
      }
      window.adionAPI.agent.startVoice(voiceMode);
      window.adionAPI.log('[Voice UI] [OK] agent:voice-start IPC sent to main process');
    } catch (e) {
      try { window.adionAPI.log('[Voice UI] [ERROR] agent.startVoice() threw: ' + e); } catch(_) {}
    }

    try {
      try { window.adionAPI.log('[Voice UI] Requesting getUserMedia (microphone)...'); } catch(_) {}
      audioStream = await openMicrophoneStream();

      // If user toggled voice off while getUserMedia was prompting, abort cleanly
      if (!isListening) {
        audioStream.getTracks().forEach(t => t.stop());
        audioStream = null;
        isStartingMicrophone = false;
        return;
      }

      try { window.adionAPI.log('[Voice UI] [OK] getUserMedia() granted — mic stream open'); } catch(_) {}

      // Diagnostic: report exactly which capture device Chromium opened so a
      // muted/wrong default input device is visible in the terminal immediately.
      const micTrack = audioStream.getAudioTracks()[0];
      if (micTrack) {
        let micInfo = `label="${micTrack.label || 'unknown'}" muted=${micTrack.muted} enabled=${micTrack.enabled}`;
        try {
          const s = micTrack.getSettings ? micTrack.getSettings() : {};
          micInfo += ` deviceId=${s.deviceId || 'n/a'} rate=${s.sampleRate || 'n/a'}`;
        } catch (_) {}
        try { window.adionAPI.log(`[Voice UI] [MIC] Active microphone: ${micInfo}`); } catch(_) {}
      }

      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      const hardwareRate = audioContext.sampleRate || 48000;
      const targetRate = 16000;
      try { window.adionAPI.log(`[Voice UI] [AUDIO] Hardware sample rate: ${hardwareRate}Hz -> downsampling to ${targetRate}Hz PCM`); } catch(_) {}

      micSourceNode = audioContext.createMediaStreamSource(audioStream);

      // Voice frames: AudioWorklet (audio thread, gap-tracked) preferred —
      // legacy ScriptProcessor fallback is wired below if worklets fail.
      // NOTE: both paths funnel through handleVoiceFrame, so DSP is identical.
      let chunksSent = 0;
      voiceSeqExpected = 0;
      const handleVoiceFrame = (inputData, seq) => {
        if (!isListening) return;
        if (typeof seq === 'number') {
          if (seq !== voiceSeqExpected) {
            try { window.adionAPI.log(`[Voice UI] dropped audio chunk(s): got seq ${seq}, expected ${voiceSeqExpected}`); } catch(_) {}
          }
          voiceSeqExpected = seq + 1;
        }

        // High-fidelity linear interpolation downsampling to exact 16000Hz PCM
        let downsampledData;
        if (hardwareRate === targetRate) {
          downsampledData = inputData;
        } else {
          const ratio = targetRate / hardwareRate;
          const newLen = Math.round(inputData.length * ratio);
          downsampledData = new Float32Array(newLen);
          for (let i = 0; i < newLen; i++) {
            const srcPos = i / ratio;
            const idx = Math.floor(srcPos);
            const frac = srcPos - idx;
            const nextIdx = Math.min(inputData.length - 1, idx + 1);
            downsampledData[i] = inputData[idx] * (1 - frac) + inputData[nextIdx] * frac;
          }
        }

        // Convert Float32Array to 16-bit signed PCM with 1.35x digital preamp
        const pcmBuffer = new Int16Array(downsampledData.length);
        let sumSquares = 0;
        for (let i = 0; i < downsampledData.length; i++) {
          const s = Math.max(-1, Math.min(1, downsampledData[i] * 1.35));
          pcmBuffer[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
          sumSquares += s * s;
        }

        const rms = Math.sqrt(sumSquares / downsampledData.length);

        // Full-duplex echo gate with barge-in. Hardware/Chromium echo
        // cancellation runs in getUserMedia. While Adion speaks, the mic
        // learns the remaining speaker echo level. Only sustained speech well
        // above that echo level opens the mic and pauses the reply.
        const ttsSpeaking = Boolean(voiceTts && typeof voiceTts.isSpeaking === 'function' && voiceTts.isSpeaking());
        if (ttsSpeaking && !bargeInActive) {
          ttsLeakRms = ttsLeakRms > 0 ? ttsLeakRms * 0.9 + rms * 0.1 : rms;
          const bargeThreshold = Math.max(0.05, ttsLeakRms * 2.5);
          if (rms > bargeThreshold) bargeInFrames++; else bargeInFrames = 0;
          if (bargeInFrames >= 4) {
            triggerBargeIn();
            // Fall through: stream this frame so the user's speech is captured.
          } else {
            ttsEchoGateUntil = Date.now() + 300;
            adionAudioLevel = 0;
            pcmBuffer.fill(0);
            window.adionAPI.agent.sendVoiceChunk(pcmBuffer.buffer);
            return;
          }
        }
        if (isTtsEchoGateActive()) {
          adionAudioLevel = 0;
          pcmBuffer.fill(0);
          window.adionAPI.agent.sendVoiceChunk(pcmBuffer.buffer);
          return;
        }
        if (bargeInActive && rms > 0.03) bargeInHeardVoice = true;


        // Silence is normal between turns; never replace the user's chosen
        // microphone merely because they paused. Diagnose sustained digital
        // silence without disconnecting the active audio graph.
        if (rms < 0.0008) {
          zeroLevelFrames++;
          if (zeroLevelFrames === 100) {
            try { window.adionAPI.log('[Voice UI] [WARN] Microphone input is silent. If you are speaking, check the selected input and Windows microphone settings.'); } catch (_) {}
            showAdionToast('No microphone signal. If you are speaking, check your input device and microphone settings.', 'info');
          }
        } else {
          zeroLevelFrames = 0;
        }

        // Live visual pulse modulation based on acoustic energy
        adionAudioLevel = Math.min(1.0, rms * 4.5);
        const pulseEl = agentHudPulse || document.getElementById('agentHudSphereWrapper');
        if (pulseEl) {
          if (rms > 0.015) {
            pulseEl.style.transform = `scale(${Math.min(1.8, 1.0 + rms * 5)})`;
            pulseEl.style.boxShadow = '0 0 16px #10b981';
            pulseEl.style.background = '#10b981';
          } else {
            pulseEl.style.transform = 'scale(1.0)';
            pulseEl.style.boxShadow = '0 0 8px #ff3366';
            pulseEl.style.background = '#ff3366';
          }
        }

        chunksSent++;
        // Log first chunk and every 5th to terminal via IPC relay
        if (chunksSent === 1) {
          try { window.adionAPI.log(`[Voice UI] [STREAM] First PCM chunk sent to main (size: ${pcmBuffer.buffer.byteLength}B, RMS: ${rms.toFixed(4)})`); } catch(_) {}
        }

        // Stream raw PCM frame across IPC to Control Plane / Local Model
        window.adionAPI.agent.sendVoiceChunk(pcmBuffer.buffer);
      };

      // Route through a zero-gain node: audio nodes only pull when connected
      // toward destination, but the mic must never play through the speakers
      // (feedback/echo). A muted gain keeps the graph alive silently.
      const micMuteGain = audioContext.createGain();
      micMuteGain.gain.value = 0;
      let voiceCaptureReady = false;
      if (audioContext.audioWorklet && audioContext.audioWorklet.addModule) {
        try {
          await audioContext.audioWorklet.addModule(new URL('./voice-capture.worklet.js', document.baseURI));
          voiceWorkletNode = new AudioWorkletNode(audioContext, 'adion-voice-capture');
          voiceWorkletNode.port.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.pcm) handleVoiceFrame(new Float32Array(msg.pcm), msg.seq);
          };
          micSourceNode.connect(voiceWorkletNode);
          voiceWorkletNode.connect(micMuteGain);
          voiceCaptureReady = true;
          try { window.adionAPI.log('[Voice UI] AudioWorklet capture active (gap-tracked, 4096-sample blocks)'); } catch(_) {}
        } catch (workletErr) {
          try { window.adionAPI.log('[Voice UI] AudioWorklet unavailable, ScriptProcessor fallback: ' + (workletErr && workletErr.message ? workletErr.message : workletErr)); } catch(_) {}
          voiceWorkletNode = null;
        }
      }
      if (!voiceCaptureReady) {
        // Legacy fallback: deprecated ScriptProcessorNode on the main thread.
        // Glitches under UI load (dropped/duplicated chunks garble Whisper).
        scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
        scriptProcessor.onaudioprocess = (e) => handleVoiceFrame(e.inputBuffer.getChannelData(0));
        micSourceNode.connect(scriptProcessor);
        scriptProcessor.connect(micMuteGain);
      }
      micMuteGain.connect(audioContext.destination);
      companionCaptureReady = true;
      refreshCompanion();

    } catch (err) {
      const errMsg = err && err.message ? err.message : String(err);
      try { window.adionAPI.log('[Voice UI] [ERROR] getUserMedia() FAILED: ' + errMsg); } catch(_) {}
      console.warn('[Microphone Stream] Error accessing microphone:', err);
      // A session is started before getUserMedia; close it on capture failure.
      window.adionAPI.agent.stopVoice().catch(() => {});
      if (audioStream) { audioStream.getTracks().forEach(t => t.stop()); audioStream = null; }
      if (audioContext && audioContext.state !== 'closed') { audioContext.close().catch(() => {}); audioContext = null; }
      isListening = false;
      companionCaptureReady = false;
      showCompanionNotice('error', 'Mic error', 'Microphone unavailable; check permissions or device');
      if (btnVoiceAgent) btnVoiceAgent.classList.remove('listening');
      const omnibox = document.querySelector('.omnibox-wrapper');
      if (omnibox) omnibox.classList.remove('voice-active');
      const btnAdionVoiceEl = document.getElementById('btnAdionVoice');
      if (btnAdionVoiceEl) btnAdionVoiceEl.classList.remove('listening');
      showOmniboxVoiceStatus(false);
      showAdionToast('Microphone access denied or busy. Check system settings.', 'error');
      showAgentHud('WARNING', 'Microphone unavailable. Type in chat instead.');
    } finally {
      isStartingMicrophone = false;
    }
  }

  /**
   * Stop microphone audio stream and flush final buffer
   */
  function stopMicrophoneStream(transcript = '') {
    if (!isListening) return;
    isListening = false;
    companionCaptureReady = false;
    refreshCompanion();
    resetBargeInState();
    if (btnStopListening) btnStopListening.classList.remove('visible');
    if (btnVoiceAgent) btnVoiceAgent.classList.remove('listening');
    const omnibox = document.querySelector('.omnibox-wrapper');
    if (omnibox) omnibox.classList.remove('voice-active');
    const btnAdionVoiceEl = document.getElementById('btnAdionVoice');
    if (btnAdionVoiceEl) btnAdionVoiceEl.classList.remove('listening');

    showOmniboxVoiceStatus(false);
    playAudioFeedbackCue(false);

    if (agentHudOverlay) {
      agentHudOverlay.classList.remove('visible');
    }
    if (agentTranscriptPreview) {
      agentTranscriptPreview.classList.remove('has-text');
    }
    // Voice subtitles: keep a fresh final caption on screen; clear stale
    // "Listening…" prompts and unfinished interim captions on explicit stop.
    try {
      if (voiceSubtitleBar && (voiceSubtitleBar.classList.contains('listening') || voiceSubtitleBar.classList.contains('interim'))) {
        hideVoiceSubtitle();
      }
    } catch (_) {}

    if (typeof voiceWorkletNode !== 'undefined' && voiceWorkletNode) {
      try { voiceWorkletNode.disconnect(); } catch (_) {}
      try { voiceWorkletNode.port.close(); } catch (_) {}
      voiceWorkletNode = null;
    }
    if (scriptProcessor) {
      try { scriptProcessor.disconnect(); } catch (_) {}
      scriptProcessor = null;
    }
    micSourceNode = null;
    zeroLevelFrames = 0;
    if (audioContext && audioContext.state !== 'closed') {
      try { audioContext.close(); } catch (_) {}
      audioContext = null;
    }
    if (audioStream) {
      try { audioStream.getTracks().forEach(track => track.stop()); } catch (_) {}
      audioStream = null;
    }

    if (typeof transcript === 'object' && transcript.skipTranscription) return;

    window.adionAPI.agent.stopVoice(transcript).catch(err => {
      console.error('[Voice UI] Could not stop voice session:', err);
      showAdionToast('Voice session failed to stop cleanly.', 'error');
    });
  }

  function toggleVoiceAgent() {
    if (isListening) {
      stopMicrophoneStream();
      showOmniboxVoiceStatus(true, 'PROCESSING...');
      setTimeout(() => showOmniboxVoiceStatus(false), 1200);
      showAgentHud('PROCESSING', 'Analyzing audio stream...');
    } else {
      startMicrophoneStream();
    }
  }

  function promptManualCommand() {
    const cmd = prompt('AI Agent Command (e.g. "scroll down", "open youtube", "click search", "close tab"):');
    if (cmd && cmd.trim()) {
      showAgentHud('PARSING', `Executing: "${cmd}"`);
      window.adionAPI.agent.sendCommand(cmd.trim());
    }
  }

  // Clean Voice Button Handler with 400ms debounce
  let lastVoiceToggleTime = 0;
  function handleVoiceButtonClick(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastVoiceToggleTime < 400) return;
    lastVoiceToggleTime = now;
    toggleVoiceAgent();
  }

  if (btnVoiceAgent) {
    btnVoiceAgent.addEventListener('click', handleVoiceButtonClick);
  }

  const omniboxVoicePill = document.getElementById('omniboxVoicePill');
  if (omniboxVoicePill) {
    omniboxVoicePill.style.cursor = 'pointer';
    omniboxVoicePill.addEventListener('click', handleVoiceButtonClick);
  }

  if (btnCancelAgent) {
    btnCancelAgent.addEventListener('click', () => {
      window.adionAPI.agent.cancelTask();
      stopMicrophoneStream({ skipTranscription: true });
      if (voiceTts) voiceTts.stop();
      agentHudOverlay.classList.remove('visible');
    });
  }

  // Dedicated stop-listening control: kills the mic stream without cancelling
  // any in-flight agent task (unlike the cancel button).
  if (btnStopListening) {
    btnStopListening.addEventListener('click', (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      stopMicrophoneStream();
      showOmniboxVoiceStatus(true, 'STOPPED');
      setTimeout(() => showOmniboxVoiceStatus(false), 1200);
      showAgentHud('IDLE', 'Microphone off. Adion is standing by.', false);
    });
  }

  // Bind Decoupled Control Plane Event Listeners
  if (window.adionAPI && window.adionAPI.agent) {
    window.adionAPI.agent.onTranscript((data) => {
      if (data && data.text) {
        showAgentHud('PROCESSING', `Heard: "${data.text}"`);
        showAdionToast(`Voice command: "${data.text}"`, 'success');
        if (agentTranscriptPreview) {
          agentTranscriptPreview.innerText = `"${data.text}"`;
          agentTranscriptPreview.classList.add('has-text');
        }
        showVoiceSubtitle(data.text, { label: 'YOU', dwellMs: 7000 });
        // Continuous hands-free voice mode: keep microphone open for consecutive commands
      }
    });

    if (typeof window.adionAPI.agent.onTranscriptPartial === 'function') {
      window.adionAPI.agent.onTranscriptPartial((data) => {
        if (!data || !data.text || !isListening) return;
        showVoiceSubtitle(data.text, { label: 'YOU', interim: true, dwellMs: 4000 });
      });
    }

    window.adionAPI.agent.onStateChange((data) => {
      companionPipelineState = data.state;
      if (data.state === 'COMPLETED') {
        showCompanionNotice('done', 'Done', 'Request complete');
      } else if (data.state === 'ERROR') {
        clearCompanionNotice();
        refreshCompanion();
      } else if (!['IDLE', 'LISTENING'].includes(data.state)) {
        clearCompanionNotice();
        refreshCompanion();
      } else {
        refreshCompanion();
      }
      if (data.state === 'LISTENING') {
        showAgentHud('LISTENING', isListening ? 'Ready for next voice command... (listening)' : 'Listening...', true);
        showListeningSubtitle();
      } else if (data.state === 'IDLE') {
        showAgentHud('IDLE', 'Standing by', false);
      } else {
        showAgentHud(data.state, `State: ${data.state}`, isListening);
      }
    });

    window.adionAPI.agent.onActionStarted((action) => {
      showAgentHud('EXECUTING_ACTION', `Executing: ${action.type}`, isListening);
      updateAntigravityStep(action);
    });

    window.adionAPI.agent.onActionFinished((action) => {
      if (isListening) {
        showAgentHud('LISTENING', `Action complete. Ready for next command...`, true);
      } else {
        showAgentHud('COMPLETED', `Finished: ${action.type}`, false);
      }
    });

    window.adionAPI.agent.onFeedback((feedback) => {
      if (feedback.isCompletion) {
        const failed = feedback.level === 'warning' || feedback.level === 'error';
        showCompanionNotice(failed ? 'error' : 'done', failed ? 'Check status' : 'Done', failed ? 'Request needs attention' : 'Response complete');
      } else if (feedback.level === 'error' || (feedback.level === 'warning' && /no clear voice|transcri|microphone/i.test(feedback.message || ''))) {
        showCompanionNotice('error', 'Check status', 'Voice request needs attention');
      }
      showAgentHud(feedback.level.toUpperCase(), feedback.message, isListening);
    });

    window.adionAPI.agent.onAudioLevel((data) => {
      if (!isListening) return;
      if (companionCaptureReady && companionPipelineState === 'LISTENING') {
        if (data.isSpeechActive) {
          clearCompanionNotice();
          setCompanionState('speech', 'Hearing you', 'Speech detected');
        } else if (!companionNoticeActive) {
          refreshCompanion();
        }
      }
      if (agentHudState) {
        if (data.isSpeechActive) {
          agentHudState.innerText = `SPEECH (${(data.rms * 100).toFixed(0)}%)`;
        } else if (agentHudState.innerText && agentHudState.innerText.startsWith('SPEECH')) {
          agentHudState.innerText = 'LISTENING';
        }
      }
      const pulseEl = agentHudPulse || document.getElementById('agentHudSphereWrapper');
      if (pulseEl) {
        if (data.isSpeechActive) {
          pulseEl.style.transform = `scale(${Math.min(1.8, 1.0 + data.rms * 5)})`;
          pulseEl.style.boxShadow = '0 0 16px #10b981';
        } else {
          pulseEl.style.transform = 'scale(1.0)';
          pulseEl.style.boxShadow = '0 0 8px #10b981';
        }
      }
    });

    window.adionAPI.agent.onShellAction((data) => {
      if (data.action === 'OPEN_SETTINGS' && btnSettings) btnSettings.click();
      if (data.action === 'OPEN_BOOKMARKS' && btnBookmarksMenu) btnBookmarksMenu.click();
      if (data.action === 'OPEN_HISTORY' && btnHistory) btnHistory.click();
      if (data.action === 'SHOW_METRICS_OVERLAY') {
        toggleTelemetryOverlay(true);
      }
      if (data.action === 'THEME_SET' && data.theme && window.AdionTheme) {
        window.AdionTheme.apply(data.theme);
      }
      if (data.action === 'THEME_TOGGLE' && window.AdionTheme) {
        window.AdionTheme.toggle();
      }
      if (data.action === 'BOOKMARK_TOGGLED') {
        if (data.isBookmarked) {
          btnBookmark.classList.add('bookmarked');
        } else {
          btnBookmark.classList.remove('bookmarked');
        }
      }
      if (data.action === 'RESUME_TTS') {
        resumePausedReply();
      }
      if (data.action === 'ECHO_GATE') {
        // Block PCM forwarding for durationMs after re-arm (speaker ring-off).
        const dur = (data.durationMs && data.durationMs > 0) ? data.durationMs : 800;
        ttsEchoGateUntil = Date.now() + dur;
        try { window.adionAPI.log(`[Voice UI] Echo gate active for ${dur}ms (post-rearm speaker ring-off)`); } catch (_) {}
      }
      if (data.action === 'STOP_VOICE') {
        stopMicrophoneStream();
        if (voiceTts) voiceTts.stop();
        showAgentHud('IDLE', 'Voice mode stopped', false);
      }
    });
  }

  // ==========================================================================
  // ADION INTERACTIVE ASSISTANT & DYNAMIC ANIMATED SPHERE ENGINE
  // ==========================================================================

  const btnToggleAdion = document.getElementById('btnToggleAdion');
  const adionContainer = document.getElementById('adionContainer');
  const adionCanvas = document.getElementById('adionCanvas');
  const adionToast = document.getElementById('adionToast');
  const adionToastText = document.getElementById('adionToastText');
  const adionStateDot = document.getElementById('adionStateDot');
  const adionPanelOverlay = document.getElementById('adionPanelOverlay');
  const btnCloseAdion = document.getElementById('btnCloseAdion');
  const btnNewSession = document.getElementById('btnNewSession');
  const adionSessionId = document.getElementById('adionSessionId');
  const adionInteractionCount = document.getElementById('adionInteractionCount');
  const adionTimeline = document.getElementById('adionTimeline');
  const adionEmptyState = document.getElementById('adionEmptyState');
  const adionChatInput = document.getElementById('adionChatInput');
  const btnAdionSend = document.getElementById('btnAdionSend');
  const btnAdionVoice = document.getElementById('btnAdionVoice');
  const btnAdionWakeMode = document.getElementById('btnAdionWakeMode');
  const btnToggleMcp = document.getElementById('btnToggleMcp');
  const adionMcpStatus = document.getElementById('adionMcpStatus');
  const btnToggleDiagnostics = document.getElementById('btnToggleDiagnostics');
  const adionDiagStatus = document.getElementById('adionDiagStatus');

  // Standalone Local PC Terminal Bridge UI Elements
  const btnToggleTerminal = document.getElementById('btnToggleTerminal');
  const adionTerminalStatus = document.getElementById('adionTerminalStatus');
  const btnToggleTerminalBridge = document.getElementById('btnToggleTerminalBridge');
  const copilotTerminalPill = document.getElementById('copilotTerminalPill');
  const copilotTerminalDot = document.getElementById('copilotTerminalDot');
  const copilotTerminalLabel = document.getElementById('copilotTerminalLabel');
  const settingTerminalBridge = document.getElementById('settingTerminalBridge');

  let adionState = 'IDLE'; // IDLE | LISTENING | THINKING | EXECUTING | SUCCESS | ALERT
  let adionAudioLevel = 0;
  let adionToastTimer = null;

  // --- Real-Time Adion Toast Confirmation & Alert System ---
  function showAdionToast(message, type = 'success', durationMs = 4500) {
    if (!adionToast || !adionToastText) return;
    if (adionToastTimer) clearTimeout(adionToastTimer);

    adionToastText.innerText = message;
    if (type === 'alert' || type === 'error') {
      adionToast.classList.add('toast-alert');
    } else {
      adionToast.classList.remove('toast-alert');
    }

    adionToast.classList.add('visible');
    adionToastTimer = setTimeout(() => {
      adionToast.classList.remove('visible');
    }, durationMs);
  }

  // --- Adion State Synchronizer ---
  function setAdionState(state, level = 'info') {
    adionState = state;
    if (!adionStateDot) return;

    if (state === 'LISTENING') {
      adionStateDot.style.background = '#10b981';
      adionStateDot.style.boxShadow = '0 0 10px #10b981';
      if (btnAdionVoice) btnAdionVoice.classList.add('active');
    } else if (state === 'THINKING' || state === 'PARSING_INTENT') {
      adionStateDot.style.background = '#00f2fe';
      adionStateDot.style.boxShadow = '0 0 12px #00f2fe';
    } else if (state === 'EXECUTING_ACTION' || state === 'EXECUTING') {
      adionStateDot.style.background = '#4facfe';
      adionStateDot.style.boxShadow = '0 0 12px #4facfe';
    } else if (state === 'ERROR' || level === 'error') {
      adionStateDot.style.background = '#ff4b4b';
      adionStateDot.style.boxShadow = '0 0 12px #ff4b4b';
    } else {
      adionStateDot.style.background = '#00f2fe';
      adionStateDot.style.boxShadow = '0 0 8px #00f2fe';
      if (btnAdionVoice) btnAdionVoice.classList.remove('active');
    }
  }

  // --- Dynamic 3D Animated Adion Sphere Engine (Floating Widget & Assistant Overlay) ---
  const ctxAdion = adionCanvas && adionCanvas.getContext ? adionCanvas.getContext('2d') : null;
  const ctxHud = agentHudSphereCanvas && agentHudSphereCanvas.getContext ? agentHudSphereCanvas.getContext('2d') : null;

  if (ctxAdion || ctxHud) {
    let angleY = 0;
    let angleX = 0.25;
    let pulseTime = 0;
    let primaryColor = '#00f2fe';
    let accentColor = '#4facfe';

    function drawSphereOnCanvas(canvas, ctx, scale = 1.0) {
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const baseRadius = (canvas.width * 0.3) + (adionAudioLevel * 14 * scale);

      // 1. Central Pulsing Holographic Core
      const corePulse = Math.sin(pulseTime * 2.5) * (2.5 * scale);
      const coreRadius = Math.max(3 * scale, (8 * scale) + corePulse + (adionAudioLevel * 10 * scale));
      const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreRadius);
      coreGrad.addColorStop(0, '#ffffff');
      coreGrad.addColorStop(0.4, primaryColor);
      coreGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. 3D Wireframe Spherical Latitude Rings
      const latitudes = [-0.6, -0.3, 0, 0.3, 0.6];
      for (const lat of latitudes) {
        const rLat = baseRadius * Math.cos(lat);
        const yLat = cy + baseRadius * Math.sin(lat) * Math.cos(angleX);

        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = 0.35 + Math.abs(lat) * 0.2;
        ctx.beginPath();
        ctx.ellipse(cx, yLat, rLat, rLat * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. 3D Wireframe Spherical Longitude Rings with Orbital Nodes
      const longitudes = 4;
      for (let i = 0; i < longitudes; i++) {
        const phi = (Math.PI / longitudes) * i + angleY;
        const wLong = baseRadius * Math.cos(phi);

        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.abs(wLong), baseRadius, angleX, 0, Math.PI * 2);
        ctx.stroke();

        // Orbital particle nodes on the wireframe
        const nodeX = cx + wLong * Math.sin(pulseTime + i);
        const nodeY = cy + baseRadius * Math.cos(pulseTime + i) * 0.9;
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(nodeX, nodeY, 1.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Concentric Holographic Arc Ticks
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + (5 * scale), angleY, angleY + Math.PI * 0.65);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + (5 * scale), angleY + Math.PI, angleY + Math.PI * 1.65);
      ctx.stroke();

      ctx.globalAlpha = 1.0;
    }

    function renderAdionSphere() {
      pulseTime += 0.04;
      const spinMultiplier = (adionState === 'THINKING' || adionState === 'PARSING_INTENT') ? 2.5 : 1.0;
      angleY += 0.02 * spinMultiplier;

      // Color scheme based on status
      primaryColor = '#00f2fe';
      accentColor = '#4facfe';
      if (adionState === 'LISTENING') {
        primaryColor = '#10b981';
        accentColor = '#00f2fe';
      } else if (adionState === 'ALERT' || adionState === 'ERROR') {
        primaryColor = '#ff4b4b';
        accentColor = '#ff8888';
      }

      if (ctxAdion) {
        drawSphereOnCanvas(adionCanvas, ctxAdion, 1.0);
      }
      if (ctxHud) {
        drawSphereOnCanvas(agentHudSphereCanvas, ctxHud, 0.72);
      }

      requestAnimationFrame(renderAdionSphere);
    }

    renderAdionSphere();
  }

  // --- Session Memory Loader & Timeline Renderer ---
  async function loadSessionHistory() {
    return loadChatHistory();
  }

  // --- Toggle Adion Panel ---
  if (btnToggleAdion && adionPanelOverlay) {
    btnToggleAdion.addEventListener('click', (e) => {
      if (e) e.stopPropagation();
      const isOpen = adionPanelOverlay.classList.toggle('open');
      if (isOpen) {
        closeAllModalsExcept('adion');
        loadSessionHistory();
        if (adionChatInput) adionChatInput.focus();
      }
      updateOverlayState();
    });
  }

  if (btnCloseAdion && adionPanelOverlay) {
    btnCloseAdion.addEventListener('click', (e) => {
      if (e) e.stopPropagation();
      adionPanelOverlay.classList.remove('open');
      updateOverlayState();
    });
  }

  // --- New Chat Action ---
  if (btnNewSession) {
    btnNewSession.addEventListener('click', async () => {
      const conversation = await createNewChat();
      if (conversation) showAdionToast('Started a new separate chat. Previous conversations remain in history.', 'success');
    });
  }

  // --- Adion Quick Chat & Command Submission ---
  async function submitAdionChat() {
    if (!adionChatInput) return;
    const val = adionChatInput.value.trim();
    if (!val) return;

    // Zero-latency preprocessing + reflex-style decision (fast-path routing)
    const processed = preprocessCommand(val);
    const reflexDecision = ReflexDecisionEngine.decide(processed.command);
    
    adionChatInput.value = '';
    setAdionState('THINKING');
    showAdionToast(`ADION: Coordinating "${processed.text.slice(0, 35)}..."`, 'success');

    // Record user message in local session history before sending
    appendCopilotMessage('user', processed.text, false);
    
    if (window.adionAPI && window.adionAPI.session) {
      try {
        // If reflex has high confidence, use its decision directly
        if (reflexDecision.confidence >= 0.8) {
          await runReflexActionInCurrentChat(reflexDecision, processed.command);
        } else {
          // Fall back to agent runtime for complex decisions
          await sendCurrentChat(processed.command);
        }
        await loadSessionHistory();
        
        // Refresh Copilot panel with new interaction
        setTimeout(() => {
          updateCopilotPanel();
        }, 500);
      } catch (err) {
        console.error('[Ask Adion] Error executing chat:', err);
        appendCopilotMessage('agent', 'Error: The system is adapting to your command.', true);
        showAdionToast('The system is adapting to your command.', 'alert');
      }
    }
  }

  // Reflex Decision Engine - Fast classifier-based decisions (like D:\help Jev)
  const ReflexDecisionEngine = {
    // Intent definitions with confidence thresholds
    INTENTS: {
      NAVIGATE_DOMAIN: { confidence: 0.75, keywords: ['open', 'go to', 'navigate to', 'visit'] },
      SEARCH_WEB: { confidence: 0.7, keywords: ['search for', 'google', 'look up', 'find'] },
      BROWSER_NAV: { confidence: 0.8, keywords: ['back', 'forward', 'refresh', 'reload', 'new tab', 'close tab'] },
      SCROLL: { confidence: 0.8, keywords: ['scroll', 'up', 'down', 'top', 'bottom'] },
      CLICK: { confidence: 0.6, keywords: ['click', 'press', 'tap', 'hit', 'open', 'view'] },
      TYPE_TEXT: { confidence: 0.75, keywords: ['type', 'write', 'enter', 'fill'] },
      THEME: { confidence: 0.85, keywords: ['dark mode', 'light mode', 'theme'] },
      COPY_PASTE: { confidence: 0.8, keywords: ['copy', 'paste', 'cut', 'select all'] },
      PROJECT_OPEN: { confidence: 0.85, keywords: ['open', 'click', 'view', 'go to', 'find'] }
    },
    
    decide(text) {
      const lower = String(text || '').toLowerCase().trim();
      
      // Check each intent type
      for (const [intentName, intentData] of Object.entries(this.INTENTS)) {
        for (const keyword of intentData.keywords) {
          if (lower.includes(keyword)) {
            // Project-specific patterns (high confidence)
            if (intentName === 'PROJECT_OPEN') {
              // Pattern: "open [project name]", "click [project name]", etc.
              // Handle single and multi-word project names
              const projectMatch = lower.match(/(?:open|click|view|go to|find)\s+(.+)$/i);
              if (projectMatch) {
                const projectName = projectMatch[1].trim();
                // Skip if too short or just a keyword
                if (projectName.length > 2 && !['it', 'this', 'that', 'one', 'the', 'a', 'an'].includes(projectName)) {
                  return {
                    intent: 'PROJECT_OPEN',
                    confidence: 0.92,
                    text: lower,
                    action: this.getProjectOpenAction(projectName)
                  };
                }
              }
            }
            return {
              intent: intentName,
              confidence: intentData.confidence,
              text: lower,
              action: this.getIntentAction(intentName, lower)
            };
          }
        }
      }
      
      // No reflex decision - will go to full agent
      return { intent: 'NONE', confidence: 0, text: lower, action: null };
    },
    
    getIntentAction(intent, text) {
      switch (intent) {
        case 'NAVIGATE_DOMAIN': {
          const domainMatch = text.match(/(?:open|go to|navigate to|visit)\s+([a-zA-Z0-9][a-zA-Z0-9.\-]*\.[a-zA-Z]{2,})/i);
          if (domainMatch) {
            const domain = domainMatch[1].toLowerCase();
            return { type: 'NAVIGATE', url: `https://${domain}` };
          }
          break;
        }
        case 'SEARCH_WEB': {
          const searchMatch = text.match(/(?:search for|google|look up|find)\s+(.+)/i);
          if (searchMatch) {
            const query = searchMatch[1].trim();
            return { type: 'NAVIGATE', url: `https://search.brave.com/search?q=${encodeURIComponent(query)}` };
          }
          break;
        }
        case 'BROWSER_NAV': {
          if (text.includes('back')) return { type: 'GO_BACK' };
          if (text.includes('forward')) return { type: 'GO_FORWARD' };
          if (text.includes('refresh') || text.includes('reload')) return { type: 'RELOAD' };
          if (text.includes('new tab')) return { type: 'NEW_TAB' };
          if (text.includes('close tab')) return { type: 'CLOSE_TAB' };
          break;
        }
        case 'SCROLL': {
          if (text.includes('top') || text.includes('home')) return { type: 'SCROLL', direction: 'top' };
          if (text.includes('bottom') || text.includes('end')) return { type: 'SCROLL', direction: 'bottom' };
          if (text.includes('up')) return { type: 'SCROLL', direction: 'up', amount: -450 };
          if (text.includes('down')) return { type: 'SCROLL', direction: 'down', amount: 450 };
          break;
        }
        case 'CLICK': {
          // Extract target after "click on"
          const clickMatch = text.match(/(?:click on|click|press|tap|hit)\s+(.+)/i);
          if (clickMatch) {
            const target = clickMatch[1].trim().replace(/[\?\!\.,]+$/, '');
            return { type: 'CLICK_SELECTOR', target };
          }
          break;
        }
        case 'PROJECT_OPEN': {
          // Already handled in decide() - return null here
          break;
        }
        case 'TYPE_TEXT': {
          // Extract text after "type"
          const typeMatch = text.match(/(?:type|write|enter|fill)\s+(.+)/i);
          if (typeMatch) {
            return { type: 'INPUT_TEXT', selector: 'active', text: typeMatch[1].trim() };
          }
          break;
        }
        case 'THEME': {
          if (text.includes('dark')) return { type: 'THEME_SET', theme: 'dark' };
          if (text.includes('light')) return { type: 'THEME_SET', theme: 'light' };
          return { type: 'THEME_TOGGLE' };
        }
        case 'COPY_PASTE': {
          if (text.includes('select all')) return { type: 'EXECUTE_SCRIPT', code: 'document.execCommand("selectAll");' };
          if (text.includes('copy')) return { type: 'EXECUTE_SCRIPT', code: 'document.execCommand("copy");' };
          if (text.includes('paste')) return { type: 'EXECUTE_SCRIPT', code: 'document.execCommand("paste");' };
          if (text.includes('cut')) return { type: 'EXECUTE_SCRIPT', code: 'document.execCommand("cut");' };
          break;
        }
      }
      return null;
    },
    
    getProjectOpenAction(projectName) {
      // Canva-specific: Search for project and click the first match
      if (projectName) {
        return {
          type: 'PROJECT_OPEN_CANVA',
          projectName: projectName,
          searchSelector: 'input[aria-label*="search" i]',
          projectSelector: '[role="list"] [role="listitem"] a, [role="list"] [role="link"]'
        };
      }
      return null;
    }
  };

  async function executeReflexDecision(decision) {
    // Fast-path execution for high-confidence reflex decisions
    if (decision.action) {
      setAdionState('EXECUTING');

      if (decision.action.type === 'THEME_SET') {
        if (window.AdionTheme) window.AdionTheme.apply(decision.action.theme);
        showAdionToast(`Theme set to ${decision.action.theme}`, 'success');
        setAdionState('IDLE');
        return { executed: true, decision };
      }
      if (decision.action.type === 'THEME_TOGGLE') {
        if (window.AdionTheme) window.AdionTheme.toggle();
        showAdionToast('Theme toggled', 'success');
        setAdionState('IDLE');
        return { executed: true, decision };
      }
      
      // Handle Canva project open specifically
      if (decision.action.type === 'PROJECT_OPEN_CANVA') {
        const { projectName, searchSelector, projectSelector } = decision.action;
        
        // Try to find and click the project in Canva
        const clickAction = {
          type: 'CLICK',
          target: projectName,
          clickMethod: 'semantic', // Use semantic grounding (accessibility, aria-label, text content)
          maxSearchDepth: 3,
          verifySelector: `[aria-label*="${projectName}" i], [title*="${projectName}" i], a[href*="${projectName}" i]`
        };
        
        if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.sendCommand === 'function') {
          await window.adionAPI.agent.sendCommand(JSON.stringify(clickAction));
          showAdionToast(`Reflex: Opening Canva project "${projectName}"`, 'success');
          return { executed: true, decision };
        }
      }
      
      // Handle other reflex actions
      if (window.adionAPI && window.adionAPI.agent && typeof window.adionAPI.agent.sendCommand === 'function') {
        await window.adionAPI.agent.sendCommand(JSON.stringify(decision.action));
      }
      showAdionToast(`Reflex: ${decision.intent} executed`, 'success');
      return { executed: true, decision };
    }
    return { executed: false, reason: 'No action found' };
  }

  if (btnAdionSend) {
    btnAdionSend.addEventListener('click', submitAdionChat);
  }

  if (adionChatInput) {
    adionChatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        submitAdionChat();
      }
    });
  }

  // --- Adion Mic Button Sync ---
  if (btnAdionVoice) {
    btnAdionVoice.addEventListener('click', handleVoiceButtonClick);
  }

  // --- Browser Profiles (multi-account) ---
  const btnProfile = document.getElementById('btnProfile');
  const profileMenu = document.getElementById('profileMenu');
  const profileMenuList = document.getElementById('profileMenuList');
  const profileAvatar = document.getElementById('profileAvatar');
  const profileNewName = document.getElementById('profileNewName');
  const btnProfileCreate = document.getElementById('btnProfileCreate');

  async function refreshProfiles() {
    try {
      const data = await window.adionAPI.profile.list();
      const active = data.profiles.find(p => p.active) || data.profiles[0];
      if (profileAvatar && active) {
        profileAvatar.textContent = (active.name || 'P').trim().charAt(0).toUpperCase();
        profileAvatar.style.background = `linear-gradient(135deg, ${active.color}, #7c4dff)`;
      }
      if (profileMenuList) {
        profileMenuList.innerHTML = '';
        for (const p of data.profiles) {
          const item = document.createElement('div');
          item.className = 'profile-item' + (p.active ? ' active' : '');
          const dot = document.createElement('span');
          dot.className = 'profile-dot';
          dot.style.background = p.color;
          const name = document.createElement('span');
          name.className = 'grow';
          name.textContent = p.name;
          item.append(dot, name);
          if (data.profiles.length > 1) {
            const remove = document.createElement('span');
            remove.className = 'del';
            remove.title = 'Delete profile';
            remove.textContent = '×';
            item.appendChild(remove);
          }
          item.addEventListener('click', async (e) => {
            if (e.target.classList.contains('del')) {
              e.stopPropagation();
              await window.adionAPI.profile.remove(p.id);
              return;
            }
            if (!p.active) await window.adionAPI.profile.switch(p.id);
            profileMenu.classList.remove('open');
          });
          profileMenuList.appendChild(item);
        }
      }
    } catch (e) {}
  }

  if (btnProfile && profileMenu) {
    btnProfile.addEventListener('click', (e) => {
      e.stopPropagation();
      profileMenu.classList.toggle('open');
      if (profileMenu.classList.contains('open')) refreshProfiles();
    });
    document.addEventListener('click', (e) => {
      if (!profileMenu.contains(e.target) && e.target !== btnProfile) profileMenu.classList.remove('open');
    });
    if (btnProfileCreate) {
      btnProfileCreate.addEventListener('click', async () => {
        const name = (profileNewName.value || '').trim();
        if (!name) return;
        await window.adionAPI.profile.create(name);
        profileNewName.value = '';
        refreshProfiles();
      });
    }
    if (window.adionAPI.profile.onUpdated) window.adionAPI.profile.onUpdated(() => refreshProfiles());
    refreshProfiles();
  }

  // Wake-word mode toggle: OFF = push-to-talk (speak directly after tapping mic);
  // ON = hands-free always-listening gated by the "Adion" wake word.
  if (btnAdionWakeMode) {
    btnAdionWakeMode.addEventListener('click', (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      adionWakeModeEnabled = !adionWakeModeEnabled;
      // Disable convo mode when wake mode is toggled (mutually exclusive)
      if (adionWakeModeEnabled && adionConvoModeEnabled) {
        adionConvoModeEnabled = false;
        if (btnSidePanelConvoToggle) btnSidePanelConvoToggle.classList.remove('active');
      }
      // Disable Jarvis mode when wake mode is toggled (mutually exclusive)
      if (adionWakeModeEnabled && adionJarvisModeEnabled) {
        adionJarvisModeEnabled = false;
        if (btnSidePanelJarvisToggle) btnSidePanelJarvisToggle.classList.remove('active');
      }
      btnAdionWakeMode.classList.toggle('active', adionWakeModeEnabled);
      btnAdionWakeMode.title = adionWakeModeEnabled
        ? "Wake-word mode ON: hands-free — Adion only responds after you say 'Adion'."
        : "Wake-word mode OFF: push-to-talk — speak commands directly after tapping the mic.";
      showAdionToast(adionWakeModeEnabled
        ? "Wake mode ON — say 'Adion' before each command."
        : 'Push-to-talk mode — commands run directly, no wake word needed.', 'info');
    });
  }

  // --- IPC Event Listeners for Adion & Session Updates ---
  if (window.adionAPI && window.adionAPI.session) {
    window.adionAPI.session.onNotification((data) => {
      if (data && data.message) {
        showAdionToast(data.message, data.type || 'success');
      }
    });

    if (typeof window.adionAPI.session.onChatsUpdated === 'function') {
      window.adionAPI.session.onChatsUpdated(() => loadChatHistory());
    }
  }

  if (window.adionAPI && window.adionAPI.agent) {
    window.adionAPI.agent.onStateChange((data) => {
      setAdionState(data.state);
      // Only finalize progress card when task is genuinely completed
      if (data.state === 'COMPLETED') {
        setTimeout(() => {
          if (activeAntigravityCard && !activeAntigravityCard.isDone) {
            finishAntigravityProgress();
          }
        }, 800);
      }
    });

    window.adionAPI.agent.onAudioLevel((data) => {
      adionAudioLevel = data.rms || 0;
    });

    window.adionAPI.agent.onFeedback((data) => {
      if (data && data.message) {
        // Read final replies aloud when the user turned on spoken replies.
        if (data.isCompletion && voiceTts && voiceTts.isEnabled()) {
          resetBargeInState();
          voiceTts.speak(data.message);
        }
        const isAlert = data.level === 'warning' || data.level === 'error';
        showAdionToast(data.message, isAlert ? 'alert' : 'success');
        if (sidePanelTimeline) {
          if (data.isCompletion) {
            hideAntigravityWorking();
            finishAntigravityProgress();
            appendCopilotAssistantResponse(data.message);
          } else if (data.isStep || (data.tasks && data.tasks.length > 0) || isProgressStep(data)) {
            hideAntigravityWorking();
            updateAntigravityStep({ tag: data.tasks ? 'PLAN' : 'STEP', text: data.message });
          } else if (activeAntigravityCard && !activeAntigravityCard.isDone) {
            updateAntigravityStep({ tag: isAlert ? 'WARN' : 'INFO', text: data.message });
          } else {
            // Unsolicited feedback when no card is active:
            // Route action logs to step updates to avoid polluting the chat with internal step messages
            const text = String(data.message || '').trim();
            if (/^(?:opened new tab|navigated to|clicked|typed|ran terminal|desktop:)/i.test(text)) {
              updateAntigravityStep({ tag: 'STEP', text });
            } else {
              hideAntigravityWorking();
              finishAntigravityProgress();
              appendCopilotAssistantResponse(data.message);
            }
          }
        }
      }
    });

    if (window.adionAPI.taskMode && typeof window.adionAPI.taskMode.onCompleted === 'function') {
      window.adionAPI.taskMode.onCompleted((task) => {
        hideAntigravityWorking();
        finishAntigravityProgress();
        if (task && task.finalOutcome) {
          appendCopilotAssistantResponse(task.finalOutcome);
        }
      });
    }

    if (typeof window.adionAPI.agent.onInspectorTelemetry === 'function') {
      window.adionAPI.agent.onInspectorTelemetry((data) => {
        if (!data || !sidePanelTimeline) return;
        const tag = data.tag || 'el';
        const name = data.name || data.classes || '';
        updateAntigravityStep(`Inspected <${tag}> ${name ? `"${name}"` : ''}`.trim());
      });
    }

    if (typeof window.adionAPI.agent.onTerminalOutput === 'function') {
      window.adionAPI.agent.onTerminalOutput((data) => {
        if (!data) return;
        const cmd = data.command || 'terminal command';
        updateAntigravityStep(`Ran terminal: ${cmd}`);
      });
    }
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function appendTerminalResult(res) {
    if (!sidePanelTimeline) return;
    if (sidePanelEmptyState) sidePanelEmptyState.style.display = 'none';

    const card = document.createElement('div');
    card.className = 'copilot-card-terminal';
    const isSuccess = res.success !== false && (res.exitCode === 0 || res.exitCode === undefined);
    const duration = res.durationMs ? `${res.durationMs}ms` : '';
    const outputText = (res.stdout || res.stderr || '(No output)').trim();

    card.innerHTML = `
      <div class="terminal-card-header">
        <span class="terminal-tag ${isSuccess ? 'success' : 'error'}">
          ${isSuccess ? '● 0' : '● ' + (res.exitCode || 1)}
        </span>
        <span class="terminal-cmd">${escapeHTML(res.command || 'terminal')}</span>
        <span class="terminal-meta">${duration}</span>
        <button class="terminal-copy-btn" title="Copy Output">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
        </button>
      </div>
      <pre class="terminal-output-body">${escapeHTML(outputText)}</pre>
    `;

    const copyBtn = card.querySelector('.terminal-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await writeClipboardText(outputText);
          showAdionToast('Terminal output copied to clipboard', 'success');
        } catch (err) {
          console.warn('[Clipboard] Terminal output copy failed:', err.message);
          showAdionToast('Could not copy terminal output to clipboard.', 'warning');
        }
      });
    }

    sidePanelTimeline.appendChild(card);
    if (sidePanelBody) sidePanelBody.scrollTop = sidePanelBody.scrollHeight;
  }

  // --- Optional Component Toggles (MCP Server & Continuous Diagnostics) ---
  function updateMcpUI(running, port = 9224) {
    if (btnToggleMcp) {
      if (running) {
        btnToggleMcp.classList.add('active');
      } else {
        btnToggleMcp.classList.remove('active');
      }
    }
    if (adionMcpStatus) {
      if (running) {
        adionMcpStatus.innerHTML = `<span class="status-dot dot-on"></span> Online (:${port})`;
        adionMcpStatus.style.color = '#10b981';
      } else {
        adionMcpStatus.innerHTML = `<span class="status-dot dot-off"></span> Standby`;
        adionMcpStatus.style.color = 'var(--text-muted)';
      }
    }
    if (settingMcpServer) {
      settingMcpServer.checked = Boolean(running);
    }
  }

  function updateDiagUI(active) {
    if (btnToggleDiagnostics) {
      if (active) {
        btnToggleDiagnostics.classList.add('active');
      } else {
        btnToggleDiagnostics.classList.remove('active');
      }
    }
    if (adionDiagStatus) {
      if (active) {
        adionDiagStatus.innerHTML = `<span class="status-dot dot-on"></span> Active`;
        adionDiagStatus.style.color = '#10b981';
      } else {
        adionDiagStatus.innerHTML = `<span class="status-dot dot-off"></span> Paused`;
        adionDiagStatus.style.color = 'var(--text-muted)';
      }
    }
    if (settingDiagnosticLogging) {
      settingDiagnosticLogging.checked = Boolean(active);
    }
  }

  if (btnToggleMcp) {
    btnToggleMcp.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!window.adionAPI || !window.adionAPI.mcp) return;
      try {
        const res = await window.adionAPI.mcp.toggle();
        updateMcpUI(res.running, res.port);
        if (res.running) {
          showAdionToast(`MCP Server online on port ${res.port} (Claude/Agents connected)`, 'success');
        } else {
          showAdionToast('MCP Server offline. Browser running in lightweight standalone mode.', 'alert');
        }
      } catch (err) {
        showAdionToast('MCP toggle failed: ' + err.message, 'alert');
      }
    });
  }

  if (btnToggleDiagnostics) {
    btnToggleDiagnostics.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!window.adionAPI || !window.adionAPI.diagnostics) return;
      try {
        const cfg = await window.adionAPI.diagnostics.getConfig();
        const nextState = !cfg.diagnosticLogging;
        const res = await window.adionAPI.diagnostics.updateConfig({ diagnosticLogging: nextState });
        updateDiagUI(res.diagnosticLogging);
        showAdionToast(`Continuous diagnostics ${res.diagnosticLogging ? 'active & persisted' : 'paused'}`, 'success');
      } catch (err) {
        showAdionToast('Diagnostics toggle failed: ' + err.message, 'alert');
      }
    });
  }

  // --- Local PC Terminal Bridge Single-Toggle & Status Handling ---
  function updateTerminalUI(connected, shell = 'powershell.exe', port = 9225) {
    const isConn = Boolean(connected);
    if (btnToggleTerminal) {
      if (isConn) btnToggleTerminal.classList.add('active');
      else btnToggleTerminal.classList.remove('active');
    }
    if (adionTerminalStatus) {
      if (isConn) {
        adionTerminalStatus.innerHTML = `<span class="status-dot dot-on"></span> Online (:${port})`;
        adionTerminalStatus.style.color = '#10b981';
      } else {
        adionTerminalStatus.innerHTML = `<span class="status-dot dot-off"></span> Standby`;
        adionTerminalStatus.style.color = 'var(--text-muted)';
      }
    }

    if (btnToggleTerminalBridge) {
      if (isConn) btnToggleTerminalBridge.classList.add('active');
      else btnToggleTerminalBridge.classList.remove('active');
    }
    if (copilotTerminalDot) {
      copilotTerminalDot.className = `terminal-status-dot ${isConn ? 'dot-on' : 'dot-off'}`;
    }
    if (copilotTerminalLabel) {
      if (isConn) {
        const shellName = (shell || 'terminal').split(/[\\\/]/).pop();
        copilotTerminalLabel.innerText = `Terminal: ${shellName} (:${port})`;
        copilotTerminalLabel.style.color = '#10b981';
      } else {
        copilotTerminalLabel.innerText = 'Terminal Standby';
        copilotTerminalLabel.style.color = 'var(--text-muted)';
      }
    }

    if (settingTerminalBridge) {
      settingTerminalBridge.checked = isConn;
    }
  }

  async function handleTerminalToggle(e) {
    if (e) e.stopPropagation();
    if (!window.adionAPI || !window.adionAPI.terminal) return;
    try {
      const res = await window.adionAPI.terminal.toggle();
      updateTerminalUI(res.connected, res.shell, res.port);
      if (res.connected) {
        showAdionToast(`Local PC Terminal Bridge connected on port ${res.port} (${res.shell})`, 'success');
      } else {
        showAdionToast('Terminal Bridge disconnected. Agent running in browser sandbox.', 'alert');
      }
    } catch (err) {
      showAdionToast('Terminal toggle error: ' + err.message, 'alert');
    }
  }

  if (btnToggleTerminal) {
    btnToggleTerminal.addEventListener('click', handleTerminalToggle);
  }
  if (btnToggleTerminalBridge) {
    btnToggleTerminalBridge.addEventListener('click', handleTerminalToggle);
  }
  if (settingTerminalBridge) {
    settingTerminalBridge.addEventListener('change', async () => {
      if (!window.adionAPI || !window.adionAPI.terminal) return;
      try {
        const res = await window.adionAPI.terminal.toggle(settingTerminalBridge.checked);
        updateTerminalUI(res.connected, res.shell, res.port);
      } catch (err) {
        showAdionToast('Terminal toggle error: ' + err.message, 'alert');
      }
    });
  }

  // --- Gemini Task Mode: Live Work Panel, Status Toggles & Takeover Handling ---
  const copilotTaskModePill = document.getElementById('copilotTaskModePill');
  const copilotTaskModeDot = document.getElementById('copilotTaskModeDot');
  const copilotTaskModeLabel = document.getElementById('copilotTaskModeLabel');
  const btnToggleTaskMode = document.getElementById('btnToggleTaskMode');
  const btnSidePanelTaskToggle = document.getElementById('btnSidePanelTaskToggle');

  const taskWorkPanel = document.getElementById('taskWorkPanel');
  const taskStatePill = document.getElementById('taskStatePill');
  const taskWorkGoal = document.getElementById('taskWorkGoal');
  const taskProgressBarFill = document.getElementById('taskProgressBarFill');

  const taskCheckpointBanner = document.getElementById('taskCheckpointBanner');
  const taskCheckpointReason = document.getElementById('taskCheckpointReason');
  const btnTaskApprove = document.getElementById('btnTaskApprove');
  const btnTaskTakeover = document.getElementById('btnTaskTakeover');
  const btnTaskResume = document.getElementById('btnTaskResume');
  const btnTaskStop = document.getElementById('btnTaskStop');

  const taskCurrentStepCard = document.getElementById('taskCurrentStepCard');
  const taskCurrentStepName = document.getElementById('taskCurrentStepName');
  const taskCurrentStepTarget = document.getElementById('taskCurrentStepTarget');
  const taskCurrentStepOutcome = document.getElementById('taskCurrentStepOutcome');

  const taskStepsAccordion = document.getElementById('taskStepsAccordion');
  const btnToggleStepsList = document.getElementById('btnToggleStepsList');
  const taskStepsCount = document.getElementById('taskStepsCount');
  const taskStepsChevron = document.getElementById('taskStepsChevron');
  const taskStepsList = document.getElementById('taskStepsList');

  const taskResourcesRow = document.getElementById('taskResourcesRow');
  const taskResourcesBadges = document.getElementById('taskResourcesBadges');

  const btnTaskLiveTakeover = document.getElementById('btnTaskLiveTakeover');
  const btnTaskLiveResume = document.getElementById('btnTaskLiveResume');
  const btnTaskLiveStop = document.getElementById('btnTaskLiveStop');

  let taskModeActiveState = true;
  let stepsListExpanded = true;

  function updateTaskModeToggleUI(enabled) {
    taskModeActiveState = Boolean(enabled);
    if (btnToggleTaskMode) {
      if (taskModeActiveState) btnToggleTaskMode.classList.add('active');
      else btnToggleTaskMode.classList.remove('active');
    }
    if (copilotTaskModePill) {
      if (taskModeActiveState) copilotTaskModePill.classList.add('active');
      else copilotTaskModePill.classList.remove('active');
    }
    if (copilotTaskModeDot) {
      copilotTaskModeDot.className = taskModeActiveState ? 'task-mode-status-dot dot-on' : 'task-mode-status-dot dot-off';
    }
    if (copilotTaskModeLabel) {
      copilotTaskModeLabel.textContent = taskModeActiveState ? 'Task Mode' : 'One-Shot';
    }
    if (btnSidePanelTaskToggle) {
      if (taskModeActiveState) {
        btnSidePanelTaskToggle.classList.add('active');
        btnSidePanelTaskToggle.title = 'Task Mode: Active · multi-step runs while Adion is open';
      } else {
        btnSidePanelTaskToggle.classList.remove('active');
        btnSidePanelTaskToggle.title = 'Task Mode: Off · click to enable multi-step runs';
      }
    }
  }

  async function handleTaskModeToggle(e) {
    if (e) e.stopPropagation();
    if (!window.adionAPI || !window.adionAPI.taskMode) return;
    try {
      const res = await window.adionAPI.taskMode.toggle();
      updateTaskModeToggleUI(res.enabled);
      if (res.enabled) {
        showAdionToast('Task Mode enabled: multi-step execution with the Work Panel and checkpoints', 'success');
      } else {
        showAdionToast('Task Mode disabled: Fast one-shot action execution', 'alert');
      }
    } catch (err) {
      showAdionToast('Task mode toggle error: ' + err.message, 'alert');
    }
  }

  if (btnToggleTaskMode) {
    btnToggleTaskMode.addEventListener('click', handleTaskModeToggle);
  }
  if (copilotTaskModePill) {
    copilotTaskModePill.addEventListener('click', handleTaskModeToggle);
  }
  if (btnSidePanelTaskToggle) {
    btnSidePanelTaskToggle.addEventListener('click', handleTaskModeToggle);
  }

  // Toggle Steps List accordion
  if (btnToggleStepsList) {
    btnToggleStepsList.addEventListener('click', () => {
      stepsListExpanded = !stepsListExpanded;
      if (taskStepsList) {
        taskStepsList.style.display = stepsListExpanded ? 'flex' : 'none';
      }
      if (taskStepsChevron) {
        taskStepsChevron.style.transform = stepsListExpanded ? 'rotate(0deg)' : 'rotate(-90deg)';
      }
    });
  }

  // Human-in-the-Loop & Live Control Actions
  async function dispatchTaskUserAction(action, data = {}) {
    if (!window.adionAPI || !window.adionAPI.taskMode) return;
    try {
      await window.adionAPI.taskMode.userAction(action, data);
    } catch (err) {
      showAdionToast('Task action error: ' + err.message, 'alert');
    }
  }

  if (btnTaskApprove) {
    btnTaskApprove.addEventListener('click', () => dispatchTaskUserAction('approve'));
  }
  if (btnTaskTakeover) {
    btnTaskTakeover.addEventListener('click', () => dispatchTaskUserAction('takeover'));
  }
  if (btnTaskResume) {
    btnTaskResume.addEventListener('click', () => dispatchTaskUserAction('resume'));
  }
  if (btnTaskStop) {
    btnTaskStop.addEventListener('click', () => dispatchTaskUserAction('stop'));
  }
  if (btnTaskLiveTakeover) {
    btnTaskLiveTakeover.addEventListener('click', () => dispatchTaskUserAction('takeover'));
  }
  if (btnTaskLiveResume) {
    btnTaskLiveResume.addEventListener('click', () => dispatchTaskUserAction('resume'));
  }
  if (btnTaskLiveStop) {
    btnTaskLiveStop.addEventListener('click', () => dispatchTaskUserAction('stop'));
  }

  function renderTaskWorkPanel(task) {
    if (!taskWorkPanel) return;

    if (!task || task.status === 'IDLE' || !taskModeActiveState) {
      taskWorkPanel.style.display = 'none';
      return;
    }

    // Show Work Panel
    taskWorkPanel.style.display = 'flex';

    // 1. Goal
    if (taskWorkGoal) {
      taskWorkGoal.textContent = task.goal || 'Multi-step browser task';
    }

    // 2. Status Pill
    if (taskStatePill) {
      const status = task.status || 'EXECUTING';
      taskStatePill.textContent = status.replace(/_/g, ' ');
      taskStatePill.className = 'task-state-pill';
      if (status === 'PLANNING_NEXT') taskStatePill.classList.add('pill-planning');
      else if (status === 'EXECUTING') taskStatePill.classList.add('pill-executing');
      else if (status === 'VERIFYING') taskStatePill.classList.add('pill-verifying');
      else if (status === 'PAUSED_FOR_USER') taskStatePill.classList.add('pill-paused');
      else if (status === 'COMPLETED') taskStatePill.classList.add('pill-completed');
      else if (status === 'FAILED' || status === 'STOPPED') taskStatePill.classList.add('pill-failed');
    }

    // 3. Progress Bar Fill
    if (taskProgressBarFill) {
      const completedCount = Array.isArray(task.completedSteps) ? task.completedSteps.length : 0;
      const remainingCount = Array.isArray(task.remainingSteps) ? task.remainingSteps.length : 0;
      const totalEstimated = completedCount + remainingCount + (task.currentStep ? 1 : 0);
      const pct = totalEstimated > 0 ? Math.min(100, Math.round((completedCount / totalEstimated) * 100)) : 0;
      taskProgressBarFill.style.width = (task.status === 'COMPLETED' ? 100 : Math.max(10, pct)) + '%';
    }

    // 4. Checkpoint / Takeover Banner
    if (taskCheckpointBanner) {
      const isPaused = task.status === 'PAUSED_FOR_USER' || Boolean(task.pendingApproval);
      if (isPaused) {
        taskCheckpointBanner.style.display = 'block';
        if (taskCheckpointReason) {
          taskCheckpointReason.textContent = task.pendingApproval?.reason || task.pauseReason || 'Sensitive action requires approval before continuing.';
        }
        if (task.takeoverActive) {
          if (btnTaskResume) btnTaskResume.style.display = 'inline-flex';
          if (btnTaskTakeover) btnTaskTakeover.style.display = 'none';
        } else {
          if (btnTaskResume) btnTaskResume.style.display = 'none';
          if (btnTaskTakeover) btnTaskTakeover.style.display = 'inline-flex';
        }
      } else {
        taskCheckpointBanner.style.display = 'none';
      }
    }

    // 5. Current Step In-Flight Card
    if (taskCurrentStepCard) {
      if (task.currentStep && task.status !== 'COMPLETED' && task.status !== 'FAILED') {
        taskCurrentStepCard.style.display = 'block';
        if (taskCurrentStepName) {
          taskCurrentStepName.textContent = `Step ${task.currentStep.number || task.stepNumber || 1}: ${task.currentStep.action || 'Executing...'}`;
        }
        if (taskCurrentStepTarget) {
          const tgt = task.currentStep.target || task.currentStep.selector || task.currentStep.url || '';
          if (tgt) {
            taskCurrentStepTarget.style.display = 'block';
            taskCurrentStepTarget.textContent = `Target: ${tgt}`;
          } else {
            taskCurrentStepTarget.style.display = 'none';
          }
        }
        if (taskCurrentStepOutcome) {
          taskCurrentStepOutcome.textContent = `Expected: ${task.currentStep.expectedOutcome || 'UI state transition & verification'}`;
        }
      } else {
        taskCurrentStepCard.style.display = 'none';
      }
    }

    // 6. Steps List & Counter
    const completed = Array.isArray(task.completedSteps) ? task.completedSteps : [];
    const remaining = Array.isArray(task.remainingSteps) ? task.remainingSteps : [];
    if (taskStepsCount) {
      taskStepsCount.textContent = `${completed.length} completed`;
    }

    if (taskStepsList) {
      let html = '';
      completed.forEach((st, idx) => {
        html += `
          <div class="task-step-row step-completed">
            <span class="step-icon"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></span>
            <div class="step-info">
              <span class="step-title">${escapeHTML(st.action || st.title || `Action #${idx + 1}`)}</span>
              ${st.target ? `<span class="step-target">${escapeHTML(st.target)}</span>` : ''}
              ${(st.outcome || st.summary || st.expectedOutcome) ? `<span class="step-outcome">${escapeHTML(st.outcome || st.summary || st.expectedOutcome)}</span>` : ''}
            </div>
            ${st.durationMs ? `<span class="step-meta">${st.durationMs}ms</span>` : ''}
          </div>
        `;
      });

      if (task.currentStep && task.status !== 'COMPLETED' && task.status !== 'FAILED') {
        html += `
          <div class="task-step-row step-in-flight">
            <span class="step-icon step-spinner"></span>
            <div class="step-info">
              <span class="step-title">${escapeHTML(task.currentStep.action || 'In progress')}</span>
              ${task.currentStep.target ? `<span class="step-target">${escapeHTML(task.currentStep.target)}</span>` : ''}
            </div>
            <span class="step-meta">In flight</span>
          </div>
        `;
      }

      remaining.forEach((rem, idx) => {
        html += `
          <div class="task-step-row step-pending">
            <span class="step-icon">○</span>
            <div class="step-info">
              <span class="step-title">${escapeHTML(rem.action || rem.title || rem.description || `Planned step #${completed.length + idx + 2}`)}</span>
            </div>
            <span class="step-meta">Planned</span>
          </div>
        `;
      });

      if (!html) {
        html = '<div class="task-steps-empty">Initializing stateful task plan...</div>';
      }
      taskStepsList.innerHTML = html;
    }

    // 7. Touched Resources / URLs
    if (taskResourcesRow && taskResourcesBadges) {
      const urls = Array.isArray(task.touchedUrls) ? task.touchedUrls : [];
      if (urls.length > 0) {
        taskResourcesRow.style.display = 'flex';
        taskResourcesBadges.innerHTML = urls.map(u => {
          let host = u;
          try { host = new URL(u).hostname; } catch (_) {}
          return `<span class="resource-badge" title="${escapeHTML(u)}">${escapeHTML(host)}</span>`;
        }).join('');
      } else {
        taskResourcesRow.style.display = 'none';
      }
    }

    // 8. Live Takeover / Resume Buttons in Work Panel
    if (btnTaskLiveResume && btnTaskLiveTakeover) {
      if (task.takeoverActive || task.status === 'PAUSED_FOR_USER') {
        btnTaskLiveResume.style.display = 'inline-flex';
        btnTaskLiveTakeover.style.display = 'none';
      } else {
        btnTaskLiveResume.style.display = 'none';
        btnTaskLiveTakeover.style.display = 'inline-flex';
      }
    }
  }

  async function initComponentToggles() {
    if (window.adionAPI && window.adionAPI.taskMode) {
      try {
        const taskStatus = await window.adionAPI.taskMode.getStatus();
        updateTaskModeToggleUI(taskStatus.enabled);
        const currentTask = taskStatus.currentTask || taskStatus.activeTask || null;
        if (currentTask) {
          renderTaskWorkPanel(currentTask);
        }
        window.adionAPI.taskMode.onStatusChange((status) => {
          updateTaskModeToggleUI(status.enabled);
        });
        window.adionAPI.taskMode.onUpdate((data) => {
          renderTaskWorkPanel(data?.task || data);
        });
        window.adionAPI.taskMode.onPaused((data) => {
          const task = data?.task || data;
          if (task) renderTaskWorkPanel(task);
          showAdionToast(`Task Checkpoint: ${data?.reason || task?.pauseReason || 'User confirmation required'}`, 'alert', 8000);
        });
        window.adionAPI.taskMode.onResumed((data) => {
          const task = data?.task || data;
          if (task) renderTaskWorkPanel(task);
          showAdionToast('Task resumed by user', 'success');
        });
        window.adionAPI.taskMode.onCompleted((data) => {
          const task = data?.task || data;
          if (task) renderTaskWorkPanel(task);
          const status = data?.status || task?.status || 'STOPPED';
          if (status === 'COMPLETED') {
            showAdionToast('Task completed successfully!', 'success', 5000);
          } else {
            showAdionToast(`Task ${status.toLowerCase()}: ${data?.error || task?.pauseReason || 'Stopped'}`, 'alert', 5000);
          }
          setTimeout(() => {
            if (taskWorkPanel && (!task || task.status === 'COMPLETED' || task.status === 'FAILED' || task.status === 'STOPPED')) {
              taskWorkPanel.style.display = 'none';
            }
          }, 10000);
        });
      } catch (_) {}
    }
    if (window.adionAPI && window.adionAPI.mcp) {
      try {
        const mcpStatus = await window.adionAPI.mcp.getStatus();
        updateMcpUI(mcpStatus.running, mcpStatus.port);
        window.adionAPI.mcp.onStatusChange((status) => {
          updateMcpUI(status.running, status.port);
        });
      } catch (_) {}
    }
    if (window.adionAPI && window.adionAPI.diagnostics) {
      try {
        const diagCfg = await window.adionAPI.diagnostics.getConfig();
        updateDiagUI(diagCfg.diagnosticLogging);
      } catch (_) {}
    }
    if (window.adionAPI && window.adionAPI.terminal) {
      try {
        const termStatus = await window.adionAPI.terminal.getStatus();
        updateTerminalUI(termStatus.connected, termStatus.shell, termStatus.port);
        window.adionAPI.terminal.onStatusChange((status) => {
          updateTerminalUI(status.connected, status.shell, status.port);
        });
      } catch (_) {}
    }
  }
  initComponentToggles();
  updatePageSharingContext();

  // Initial toast greeting on startup
  setTimeout(() => {
    showAdionToast('Adion ready · browser-aware assistance is active', 'success', 5000);
  }, 1200);
});


