/**
 * Adion Forge Studio & Chrome-style Puzzle Extensions Drawer
 * Connects to window.adionAPI.forge, window.adionAPI.mcp, and window.adionAPI.ai
 */
(function () {
  const api = window.adionAPI;
  if (!api || !api.forge) return;

  const btnExtensions = document.getElementById('btnForgeExtensions');
  const pinnedStrip = document.getElementById('forgePinnedStrip');
  const drawer = document.getElementById('forgeExtensionsDrawer');
  const btnCloseDrawer = document.getElementById('btnCloseForgeDrawer');
  const drawerPowerupToggle = document.getElementById('forgeDrawerPowerupToggle');
  const drawerList = document.getElementById('forgeDrawerList');
  const btnOpenStudio = document.getElementById('btnOpenForgeStudio');

  const quickCard = document.getElementById('forgeExtensionQuickCard');
  const quickCardTitle = document.getElementById('forgeQuickCardTitle');
  const quickCardMeta = document.getElementById('forgeQuickCardMeta');
  const quickCardEnabled = document.getElementById('forgeQuickCardEnabled');
  const quickCardInput = document.getElementById('forgeQuickCardInput');
  const quickCardOutput = document.getElementById('forgeQuickCardOutput');
  const quickForm = document.getElementById('forgeQuickForm');
  const quickDevPanel = document.getElementById('forgeQuickDevPanel');
  const btnQuickDevToggle = document.getElementById('btnForgeQuickDevToggle');
  const btnCloseQuickCard = document.getElementById('btnCloseForgeQuickCard');
  const btnQuickRun = document.getElementById('btnForgeQuickRun');
  const btnQuickTest = document.getElementById('btnForgeQuickTest');
  const btnQuickInspect = document.getElementById('btnForgeQuickInspect');

  const studioOverlay = document.getElementById('forgeStudioOverlay');
  const btnCloseStudio = document.getElementById('btnCloseForgeStudio');
  const modelSelect = document.getElementById('forgeModelSelect');
  const mcpDot = document.getElementById('forgeMcpDot');
  const mcpToggle = document.getElementById('forgeMcpToggle');
  const studioPowerupToggle = document.getElementById('forgeStudioPowerupToggle');
  const goalInput = document.getElementById('forgeGoalInput');
  const runtimeSelect = document.getElementById('forgeRuntimeSelect');
  const btnBuild = document.getElementById('btnForgeBuild');
  const btnNewExtension = document.getElementById('btnForgeNewExtension');
  const codeEditor = document.getElementById('forgeCodeEditor');
  const codeTabs = document.querySelectorAll('.forge-code-tab');
  const activeToolLabel = document.getElementById('forgeActiveToolLabel');
  const studioRunInput = document.getElementById('forgeStudioRunInput');
  const studioExtCount = document.getElementById('forgeStudioExtCount');
  const drawerSubtitle = document.getElementById('forgeDrawerSubtitle');
  const btnRunSelected = document.getElementById('btnForgeRunSelected');
  const btnSaveTest = document.getElementById('btnForgeSaveTest');
  const liveLog = document.getElementById('forgeLiveLog');
  const btnClearLog = document.getElementById('btnForgeClearLog');
  const extSearch = document.getElementById('forgeExtSearch');
  const studioExtList = document.getElementById('forgeStudioExtensionsList');

  const PIN_STORAGE_KEY = 'adion_forge_pinned_tools';
  let toolsCache = [];
  let forgeEnabled = false;
  let selectedTool = null;
  let quickToolId = null;
  let activeCodeTab = 'code';

  function getPinnedIds() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PIN_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function togglePinId(id) {
    const pins = new Set(getPinnedIds());
    if (pins.has(id)) pins.delete(id);
    else pins.add(id);
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(Array.from(pins)));
    renderPinnedStrip();
    renderDrawerList();
  }

  function appendLog(line) {
    if (!liveLog) return;
    const ts = new Date().toLocaleTimeString();
    liveLog.textContent += `[${ts}] ${line}\n`;
    liveLog.scrollTop = liveLog.scrollHeight;
  }

  function renderPinnedStrip() {
    if (!pinnedStrip) return;
    pinnedStrip.innerHTML = '';
    const pins = getPinnedIds();
    for (const id of pins) {
      const tool = toolsCache.find((t) => t.id === id);
      if (!tool) continue;
      const btn = document.createElement('button');
      btn.className = 'forge-pinned-btn';
      btn.title = `${tool.name} (${tool.id})`;
      btn.textContent = (tool.name || tool.id).slice(0, 2).toUpperCase();
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        drawer?.classList.add('open');
        openQuickCard(tool.id);
      });
      pinnedStrip.appendChild(btn);
    }
  }

  let quickFormValues = {};

  function syncQuickJsonFromForm() {
    if (quickCardInput) {
      quickCardInput.value = JSON.stringify(quickFormValues, null, 2);
    }
  }

  function renderQuickForm(tool) {
    if (!quickForm) return;
    quickForm.innerHTML = '';
    quickFormValues = {};

    const schema = tool.inputSchema || {};
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    const keys = Object.keys(props);

    if (keys.length === 0) {
      quickForm.innerHTML = '<div class="forge-ext-meta">No input parameters required — click Apply to run.</div>';
      syncQuickJsonFromForm();
      return;
    }

    for (const key of keys) {
      const prop = props[key] || {};
      const field = document.createElement('div');
      field.className = 'forge-field';
      const labelText = prop.title || key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

      if (prop.type === 'number' || prop.type === 'integer') {
        const isSpeedLike = /speed|rate|playback|scale|zoom/i.test(key);
        const min = prop.minimum ?? (isSpeedLike ? 0.25 : 0);
        const max = prop.maximum ?? (isSpeedLike ? 4 : 100);
        const step = prop.multipleOf ?? (prop.type === 'integer' ? 1 : (isSpeedLike ? 0.25 : 0.1));
        const defVal = prop.default ?? (isSpeedLike ? 1.5 : min);
        quickFormValues[key] = defVal;

        const row = document.createElement('div');
        row.className = 'forge-field-row';
        const lbl = document.createElement('span');
        lbl.className = 'forge-field-label';
        lbl.textContent = labelText;
        const valSpan = document.createElement('span');
        valSpan.className = 'forge-field-val';
        valSpan.textContent = isSpeedLike ? `${defVal}×` : String(defVal);
        row.appendChild(lbl);
        row.appendChild(valSpan);

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'forge-range';
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(step);
        slider.value = String(defVal);
        slider.addEventListener('input', () => {
          const num = Number(slider.value);
          quickFormValues[key] = num;
          valSpan.textContent = isSpeedLike ? `${num}×` : String(num);
          syncQuickJsonFromForm();
        });

        field.appendChild(row);
        field.appendChild(slider);

        if (isSpeedLike) {
          const presets = document.createElement('div');
          presets.className = 'forge-preset-row';
          for (const p of [1, 1.25, 1.5, 2, 2.5, 3]) {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = `forge-preset-pill${p === defVal ? ' active' : ''}`;
            pill.textContent = `${p}×`;
            pill.addEventListener('click', () => {
              quickFormValues[key] = p;
              slider.value = String(p);
              valSpan.textContent = `${p}×`;
              presets.querySelectorAll('.forge-preset-pill').forEach((el) => el.classList.remove('active'));
              pill.classList.add('active');
              syncQuickJsonFromForm();
              btnQuickRun?.click();
            });
            presets.appendChild(pill);
          }
          field.appendChild(presets);
        }
      } else if (prop.type === 'boolean') {
        const defVal = Boolean(prop.default);
        quickFormValues[key] = defVal;
        const sw = document.createElement('label');
        sw.className = 'forge-switch';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = defVal;
        cb.addEventListener('change', () => {
          quickFormValues[key] = cb.checked;
          syncQuickJsonFromForm();
        });
        const track = document.createElement('span');
        track.className = 'forge-switch-track';
        const txt = document.createElement('span');
        txt.className = 'forge-switch-text';
        txt.textContent = labelText;
        sw.appendChild(cb);
        sw.appendChild(track);
        sw.appendChild(txt);
        field.appendChild(sw);
      } else {
        const defVal = prop.default !== undefined ? String(prop.default) : (key === 'selector' ? 'video' : '');
        quickFormValues[key] = defVal;
        const lbl = document.createElement('span');
        lbl.className = 'forge-field-label';
        lbl.textContent = labelText;
        const useTextarea = /csv|html|css|text|body|content/i.test(key);
        const inp = document.createElement(useTextarea ? 'textarea' : 'input');
        if (!useTextarea) inp.type = 'text';
        else inp.rows = 3;
        inp.className = useTextarea ? 'forge-quick-input' : 'forge-field-input';
        inp.placeholder = prop.description || labelText;
        inp.value = defVal;
        inp.addEventListener('input', () => {
          quickFormValues[key] = inp.value;
          syncQuickJsonFromForm();
        });
        field.appendChild(lbl);
        field.appendChild(inp);
      }

      quickForm.appendChild(field);
    }

    syncQuickJsonFromForm();
  }

  function openQuickCard(id) {
    const tool = toolsCache.find((t) => t.id === id);
    if (!tool || !quickCard) return;
    quickToolId = id;
    quickCard.hidden = false;
    quickCardTitle.textContent = tool.name || tool.id;
    quickCardMeta.textContent = tool.description || `${tool.id} • ${tool.runtime}`;
    quickCardEnabled.checked = Boolean(tool.enabled);
    if (quickDevPanel) quickDevPanel.hidden = true;
    if (quickCardOutput) {
      quickCardOutput.hidden = true;
      quickCardOutput.textContent = '';
    }
    renderQuickForm(tool);
  }

  function renderDrawerList() {
    if (!drawerList) return;
    drawerList.innerHTML = '';
    if (toolsCache.length === 0) {
      drawerList.innerHTML = '<div style="padding:14px; text-align:center; font-size:12px; color:#8b949e;">No compiled extensions yet.<br/>Open Forge Studio to build one.</div>';
      return;
    }

    const pins = new Set(getPinnedIds());
    for (const tool of toolsCache) {
      const row = document.createElement('div');
      row.className = 'forge-drawer-item';

      const info = document.createElement('div');
      info.className = 'forge-drawer-item-info';
      const avatar = document.createElement('span');
      avatar.className = 'forge-ext-avatar';
      avatar.textContent = (tool.name || tool.id).slice(0, 2).toUpperCase();

      const textWrap = document.createElement('div');
      textWrap.style.minWidth = '0';
      const nameEl = document.createElement('div');
      nameEl.className = 'forge-ext-name';
      nameEl.textContent = tool.name || tool.id;
      const metaEl = document.createElement('div');
      metaEl.className = 'forge-ext-meta';
      metaEl.textContent = `${tool.runtime} • ${tool.testStatus}${tool.enabled ? '' : ' • off'}`;
      textWrap.appendChild(nameEl);
      textWrap.appendChild(metaEl);

      info.appendChild(avatar);
      info.appendChild(textWrap);
      info.addEventListener('click', () => openQuickCard(tool.id));

      const actions = document.createElement('div');
      actions.className = 'forge-drawer-item-actions';

      const pinBtn = document.createElement('button');
      pinBtn.className = `forge-icon-btn${pins.has(tool.id) ? ' pinned' : ''}`;
      pinBtn.title = pins.has(tool.id) ? 'Unpin from toolbar' : 'Pin to toolbar';
      pinBtn.textContent = '📌';
      pinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePinId(tool.id);
      });

      const studioBtn = document.createElement('button');
      studioBtn.className = 'forge-icon-btn';
      studioBtn.title = 'Inspect in Forge Studio';
      studioBtn.textContent = '⋮';
      studioBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await openStudioWithTool(tool.id);
      });

      actions.appendChild(pinBtn);
      actions.appendChild(studioBtn);
      row.appendChild(info);
      row.appendChild(actions);
      drawerList.appendChild(row);
    }
  }

  function renderCodeEditor() {
    if (!codeEditor) return;
    if (!selectedTool) {
      activeToolLabel.textContent = 'No tool selected';
      if (btnBuild) btnBuild.textContent = 'Build New';
      if (btnNewExtension) btnNewExtension.hidden = true;
      if (goalInput) goalInput.placeholder = 'Describe the extension you want Adion to research, build, and test...';
      codeEditor.value = '';
      return;
    }
    if (btnBuild) btnBuild.textContent = `Update ${selectedTool.name || selectedTool.id}`;
    if (btnNewExtension) btnNewExtension.hidden = false;
    if (goalInput) goalInput.placeholder = `Describe changes to apply to "${selectedTool.name || selectedTool.id}"...`;
    activeToolLabel.textContent = `${selectedTool.id} (${selectedTool.testStatus})`;
    if (activeCodeTab === 'code') {
      codeEditor.value = selectedTool.code || '';
    } else if (activeCodeTab === 'test') {
      codeEditor.value = selectedTool.testCode || '';
    } else {
      const { code, testCode, ...manifestOnly } = selectedTool;
      codeEditor.value = JSON.stringify(manifestOnly, null, 2);
    }
  }

  async function selectToolInStudio(id) {
    selectedTool = await api.forge.getTool(id);
    renderCodeEditor();
    renderStudioExtensions();
  }

  function renderStudioExtensions() {
    if (!studioExtList) return;
    studioExtList.innerHTML = '';
    const q = (extSearch?.value || '').trim().toLowerCase();
    const list = toolsCache.filter((t) => {
      if (!q) return true;
      return (t.name || '').toLowerCase().includes(q)
        || (t.id || '').toLowerCase().includes(q)
        || (t.description || '').toLowerCase().includes(q);
    });

    if (studioExtCount) studioExtCount.textContent = String(toolsCache.length);
    if (drawerSubtitle) drawerSubtitle.textContent = `${toolsCache.length} compiled extension(s)`;

    if (list.length === 0) {
      studioExtList.innerHTML = '<div style="padding:14px; font-size:12px; color:#94a3b8; line-height:1.5;">No compiled extensions match.</div>';
      return;
    }

    for (const tool of list) {
      const card = document.createElement('div');
      card.className = `forge-ext-card${selectedTool && selectedTool.id === tool.id ? ' selected' : ''}`;
      card.addEventListener('click', () => selectToolInStudio(tool.id));

      const top = document.createElement('div');
      top.className = 'forge-ext-card-top';
      const title = document.createElement('span');
      title.className = 'forge-ext-card-title';
      title.textContent = tool.name || tool.id;
      const pill = document.createElement('span');
      pill.className = `forge-status-pill ${tool.testStatus || ''}`;
      pill.textContent = tool.testStatus || 'untested';
      top.appendChild(title);
      top.appendChild(pill);

      const desc = document.createElement('div');
      desc.className = 'forge-ext-card-desc';
      desc.textContent = tool.description || tool.id;

      const actions = document.createElement('div');
      actions.className = 'forge-ext-card-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'forge-btn forge-btn-ghost';
      toggleBtn.textContent = tool.enabled ? 'Disable' : 'Enable';
      toggleBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await api.forge.toggleTool(tool.id, !tool.enabled);
        await refreshForgeState();
      });

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'forge-btn forge-btn-ghost';
      testBtn.textContent = 'Test';
      testBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        appendLog(`Running tests for ${tool.id}...`);
        const res = await api.forge.testTool(tool.id);
        appendLog(res.success ? `PASS ${tool.id} (${res.durationMs}ms)` : `FAIL ${tool.id}: ${res.stderr || res.reason}`);
        await refreshForgeState();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'forge-btn forge-btn-ghost forge-btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await api.forge.deleteTool(tool.id);
        if (selectedTool && selectedTool.id === tool.id) selectedTool = null;
        await refreshForgeState();
      });

      actions.appendChild(toggleBtn);
      actions.appendChild(testBtn);
      actions.appendChild(delBtn);

      card.appendChild(top);
      card.appendChild(desc);
      card.appendChild(actions);
      studioExtList.appendChild(card);
    }
  }

  async function refreshConnections() {
    if (api.mcp && typeof api.mcp.getStatus === 'function') {
      try {
        const mcpStatus = await api.mcp.getStatus();
        const isOn = Boolean(mcpStatus?.running ?? mcpStatus?.enabled);
        if (mcpDot) mcpDot.classList.toggle('online', isOn);
        if (mcpToggle) mcpToggle.checked = isOn;
      } catch (_) {}
    }

    const getProvFn = api.ai && (api.ai.getProviders || api.ai.listProviders);
    if (typeof getProvFn === 'function' && modelSelect) {
      try {
        const res = await getProvFn();
        const providers = Array.isArray(res) ? res : (res?.providers || []);
        modelSelect.innerHTML = '';
        for (const p of providers) {
          const opt = document.createElement('option');
          opt.value = p.name;
          const modelName = p.currentModel || p.model || '';
          const configured = p.isConfigured !== undefined ? p.isConfigured : p.configured;
          const active = Boolean(p.isActive ?? p.active);
          opt.textContent = `${p.displayName || p.name}${modelName ? ` (${modelName})` : ''}${configured === false ? ' [No Key]' : ''}`;
          if (active) opt.selected = true;
          modelSelect.appendChild(opt);
        }
      } catch (_) {}
    }
  }

  function dedupeTools(list) {
    const seen = new Map();
    for (const t of Array.isArray(list) ? list : []) {
      if (t && t.id) seen.set(t.id, t);
    }
    return Array.from(seen.values());
  }

  async function refreshForgeState() {
    const status = await api.forge.getStatus();
    forgeEnabled = Boolean(status?.enabled);
    toolsCache = dedupeTools(status?.tools);
    if (drawerPowerupToggle) drawerPowerupToggle.checked = forgeEnabled;
    if (studioPowerupToggle) studioPowerupToggle.checked = forgeEnabled;
    renderPinnedStrip();
    renderDrawerList();
    renderStudioExtensions();
    if (selectedTool) {
      const stillExists = toolsCache.find((t) => t.id === selectedTool.id);
      if (stillExists) {
        selectedTool = await api.forge.getTool(selectedTool.id);
      } else {
        selectedTool = null;
      }
      renderCodeEditor();
    }
  }

  function syncNativeOverlayState() {
    const drawerOpen = Boolean(drawer?.classList.contains('open'));
    const sidePanelOpen = Boolean(document.getElementById('adionSidePanel')?.classList.contains('open'));
    if (typeof api.setSidePanelOpen === 'function') {
      if (drawerOpen) {
        api.setSidePanelOpen(true, 384);
      } else if (!sidePanelOpen) {
        api.setSidePanelOpen(false);
      }
    }
    if (typeof window.__adionUpdateOverlayState === 'function') {
      window.__adionUpdateOverlayState();
      return;
    }
    if (typeof api.setOverlayActive === 'function') {
      api.setOverlayActive(Boolean(studioOverlay?.classList.contains('open')));
    }
  }

  async function openStudioWithTool(toolId = null) {
    drawer?.classList.remove('open');
    studioOverlay?.classList.add('open');
    syncNativeOverlayState();
    await refreshConnections();
    await refreshForgeState();
    if (toolId) await selectToolInStudio(toolId);
  }

  btnExtensions?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const willOpen = !drawer?.classList.contains('open');
    drawer?.classList.toggle('open', willOpen);
    syncNativeOverlayState();
    if (willOpen) await refreshForgeState();
  });

  btnCloseDrawer?.addEventListener('click', () => {
    drawer?.classList.remove('open');
    syncNativeOverlayState();
  });
  btnCloseQuickCard?.addEventListener('click', () => {
    if (quickCard) quickCard.hidden = true;
    quickToolId = null;
  });

  btnOpenStudio?.addEventListener('click', () => openStudioWithTool(quickToolId));
  btnCloseStudio?.addEventListener('click', () => {
    studioOverlay?.classList.remove('open');
    syncNativeOverlayState();
  });

  async function handlePowerupToggle(checked) {
    await api.forge.toggle(checked);
    appendLog(`Adion Forge powerup ${checked ? 'enabled' : 'disabled'}.`);
    await refreshForgeState();
  }

  drawerPowerupToggle?.addEventListener('change', (e) => handlePowerupToggle(e.target.checked));
  studioPowerupToggle?.addEventListener('change', (e) => handlePowerupToggle(e.target.checked));

  mcpToggle?.addEventListener('change', async (e) => {
    if (!api.mcp) return;
    await api.mcp.toggle(e.target.checked);
    appendLog(`MCP server ${e.target.checked ? 'started' : 'stopped'}.`);
    await refreshConnections();
  });

  modelSelect?.addEventListener('change', async (e) => {
    if (!api.ai || typeof api.ai.setProvider !== 'function') return;
    await api.ai.setProvider(e.target.value);
    appendLog(`Active model provider switched to ${e.target.value}.`);
  });

  quickCardEnabled?.addEventListener('change', async (e) => {
    if (!quickToolId) return;
    await api.forge.toggleTool(quickToolId, e.target.checked);
    await refreshForgeState();
  });

  btnQuickDevToggle?.addEventListener('click', () => {
    if (quickDevPanel) quickDevPanel.hidden = !quickDevPanel.hidden;
  });

  btnQuickRun?.addEventListener('click', async () => {
    if (!quickToolId) return;
    let input = { ...quickFormValues };
    if (quickDevPanel && !quickDevPanel.hidden && quickCardInput?.value.trim()) {
      try {
        input = JSON.parse(quickCardInput.value);
      } catch (err) {
        if (quickCardOutput) {
          quickCardOutput.hidden = false;
          quickCardOutput.textContent = `Invalid JSON input: ${err.message}`;
        }
        return;
      }
    }
    const res = await api.forge.runTool(quickToolId, input);
    if (quickCardOutput) {
      quickCardOutput.hidden = false;
      if (res.success && res.appliedToPage) {
        quickCardOutput.textContent = `Applied to active page (${res.durationMs}ms).`;
      } else {
        quickCardOutput.textContent = JSON.stringify(res.success ? res.output : res, null, 2);
      }
    }
  });

  btnQuickTest?.addEventListener('click', async () => {
    if (!quickToolId) return;
    const res = await api.forge.testTool(quickToolId);
    quickCardOutput.textContent = res.success
      ? `PASS (${res.durationMs}ms)\n${res.stdout || ''}`
      : `FAIL\n${res.stderr || res.reason || ''}`;
    await refreshForgeState();
  });

  btnQuickInspect?.addEventListener('click', () => {
    if (quickToolId) openStudioWithTool(quickToolId);
  });

  btnNewExtension?.addEventListener('click', () => {
    selectedTool = null;
    if (goalInput) goalInput.value = '';
    renderCodeEditor();
    renderStudioExtensions();
  });

  btnBuild?.addEventListener('click', async () => {
    const goal = (goalInput?.value || '').trim();
    if (!goal) return;
    if (!forgeEnabled) {
      await api.forge.toggle(true);
    }
    const isEditing = Boolean(selectedTool && selectedTool.id);
    const payload = isEditing
      ? { id: selectedTool.id, goal, runtime: selectedTool.runtime }
      : { goal, runtime: runtimeSelect?.value || 'node' };
    appendLog(isEditing ? `Updating ${selectedTool.id}: "${goal}"...` : `Building new extension: "${goal}"...`);
    const res = await api.forge.buildTool(payload);
    if (res.success && res.tool) {
      appendLog(`${isEditing ? 'Updated' : 'Built'} & verified ${res.tool.id} (${res.testResult?.durationMs || 0}ms).`);
      await refreshForgeState();
      await selectToolInStudio(res.tool.id);
    } else {
      appendLog(`${isEditing ? 'Update' : 'Build'} failed: ${res.reason || res.error || res.testResult?.stderr || 'Unknown error'}`);
      await refreshForgeState();
    }
  });

  btnRunSelected?.addEventListener('click', async () => {
    if (!selectedTool) return;
    let input = {};
    const raw = (studioRunInput?.value || '').trim();
    if (raw) {
      try {
        input = JSON.parse(raw);
      } catch (err) {
        appendLog(`Invalid Run JSON: ${err.message}`);
        return;
      }
    }
    appendLog(`Running ${selectedTool.id}...`);
    const res = await api.forge.runTool(selectedTool.id, input);
    appendLog(res.success ? JSON.stringify(res.output, null, 2) : `Error: ${res.reason || res.stderr}`);
  });

  document.addEventListener('click', (e) => {
    if (drawer?.classList.contains('open') && !drawer.contains(e.target) && !btnExtensions?.contains(e.target) && !pinnedStrip?.contains(e.target)) {
      drawer.classList.remove('open');
      syncNativeOverlayState();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (studioOverlay?.classList.contains('open')) {
        studioOverlay.classList.remove('open');
        syncNativeOverlayState();
      } else if (drawer?.classList.contains('open')) {
        drawer.classList.remove('open');
        syncNativeOverlayState();
      }
    }
  });

  btnSaveTest?.addEventListener('click', async () => {
    if (!selectedTool || activeCodeTab === 'manifest') return;
    const payload = {
      id: selectedTool.id,
      name: selectedTool.name,
      goal: selectedTool.description,
      runtime: selectedTool.runtime,
      code: activeCodeTab === 'code' ? codeEditor.value : selectedTool.code,
      testCode: activeCodeTab === 'test' ? codeEditor.value : selectedTool.testCode,
      permissions: selectedTool.permissions
    };
    appendLog(`Saving & testing ${selectedTool.id}...`);
    const res = await api.forge.buildTool(payload);
    appendLog(res.success ? `PASS ${selectedTool.id}` : `FAIL: ${res.testResult?.stderr || res.reason}`);
    await refreshForgeState();
    await selectToolInStudio(selectedTool.id);
  });

  codeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      codeTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      activeCodeTab = tab.getAttribute('data-tab') || 'code';
      renderCodeEditor();
    });
  });

  extSearch?.addEventListener('input', renderStudioExtensions);
  btnClearLog?.addEventListener('click', () => {
    if (liveLog) liveLog.textContent = '';
  });

  api.forge.onUpdated((tools) => {
    toolsCache = dedupeTools(tools);
    renderPinnedStrip();
    renderDrawerList();
    renderStudioExtensions();
  });

  api.forge.onLog((evt) => {
    if (!evt) return;
    appendLog(`[${evt.stage || evt.type}] ${evt.id || evt.goal || (evt.enabled !== undefined ? `enabled=${evt.enabled}` : '')}`);
  });

  refreshForgeState();
})();
