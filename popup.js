(() => {
  const Exporters = window.AppleMusicExporters;
  const STORAGE_THEME_KEY = "am-sync-color-mode";
  const STORAGE_PREFS_KEY = "am-sync-export-prefs";

  // Elements
  const topProgress = document.getElementById("topProgress");
  const tabStatusDot = document.getElementById("tabStatusDot");
  const tabStatusText = document.getElementById("tabStatusText");
  const themeToggle = document.getElementById("themeToggle");
  const themeLabel = document.getElementById("themeLabel");

  const stage = document.getElementById("stage");
  const tabButtons = [...document.querySelectorAll(".tab[data-tab]")];
  const panels = {
    export: document.getElementById("panel-export"),
    import: document.getElementById("panel-import"),
    spec: document.getElementById("panel-spec"),
  };

  // Export controls
  const categoryInputs = [...document.querySelectorAll("#exportCategoryGrid input[type='checkbox']")];
  const selectAllCategoriesBtn = document.getElementById("selectAllCategories");
  const selectUrlsPresetBtn = document.getElementById("selectUrlsPreset");
  const includePlaylistTracksInput = document.getElementById("includePlaylistTracks");
  const playlistTracksToggleWrap = document.getElementById("playlistTracksToggleWrap");
  const extractModeButtons = [...document.querySelectorAll("#extractModeRow .seg-btn")];
  const formatButtons = [...document.querySelectorAll("#formatRow .fmt-btn")];
  const splitModeSelect = document.getElementById("splitModeSelect");
  const arrayShapeSelect = document.getElementById("arrayShapeSelect");
  const arrayShapeWrap = document.getElementById("arrayShapeWrap");
  const dedupeCheck = document.getElementById("dedupeCheck");
  const fallbackUrlCheck = document.getElementById("fallbackUrlCheck");
  const cacheBadge = document.getElementById("cacheBadge");

  const exportDownloadBtn = document.getElementById("exportDownloadBtn");
  const exportDownloadLabel = document.getElementById("exportDownloadLabel");
  const exportCopyBtn = document.getElementById("exportCopyBtn");
  const refetchBtn = document.getElementById("refetchBtn");

  const previewBox = document.getElementById("previewBox");
  const previewMeta = document.getElementById("previewMeta");
  const exportCountStrip = document.getElementById("exportCountStrip");
  const previewCode = document.getElementById("previewCode");

  // Import controls
  const importInputModeBtns = [...document.querySelectorAll("#importInputMode button")];
  const importFileZone = document.getElementById("importFileZone");
  const importPasteZone = document.getElementById("importPasteZone");
  const importFile = document.getElementById("importFile");
  const importFileName = document.getElementById("importFileName");
  const importTextarea = document.getElementById("importTextarea");
  const parsePasteBtn = document.getElementById("parsePasteBtn");
  const importSummaryCard = document.getElementById("importSummaryCard");
  const importSourceKindEl = document.getElementById("importSourceKind");
  const importCountStrip = document.getElementById("importCountStrip");
  const importCategoryInputs = [...document.querySelectorAll("#importCategoryChecks input[type='checkbox']")];
  const importActionBar = document.getElementById("importActionBar");
  const importPrepareBtn = document.getElementById("importPrepareBtn");
  const importConfirmBar = document.getElementById("importConfirmBar");
  const importConfirmBtn = document.getElementById("importConfirmBtn");
  const importCancelBtn = document.getElementById("importCancelBtn");

  // Status footer
  const statusBar = document.getElementById("statusBar");
  const statusTag = document.getElementById("statusTag");
  const statusEl = document.getElementById("status");

  // State
  let busy = false;
  let cachedPayload = null;
  let parsedImportPayload = null;
  const exportState = {
    extractMode: "full",
    format: "json",
  };

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const setStatus = (message, tone = "idle", tagText = null) => {
    statusBar.setAttribute("data-tone", tone);
    statusTag.textContent =
      tagText ||
      (tone === "running" ? "SYNC" : tone === "done" ? "DONE" : tone === "error" ? "ERR" : "IDLE");
    statusEl.textContent = message;
  };

  const setBusy = (nextBusy) => {
    busy = nextBusy;
    topProgress.classList.toggle("is-active", nextBusy);
    exportDownloadBtn.disabled = nextBusy;
    exportCopyBtn.disabled = nextBusy;
    refetchBtn.disabled = nextBusy;
    importPrepareBtn.disabled = nextBusy || !parsedImportPayload;
    importConfirmBtn.disabled = nextBusy;
  };

  const popButton = (btn) => {
    btn.classList.remove("is-popping");
    void btn.offsetWidth;
    btn.classList.add("is-popping");
  };

  // =========================================================================
  // Theme (Light / Dark)
  // =========================================================================
  const applyTheme = (mode) => {
    const isDark = mode === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    themeLabel.textContent = isDark ? "DARK" : "LIGHT";
    try {
      localStorage.setItem(STORAGE_THEME_KEY, mode);
    } catch (_) {}
  };

  const initTheme = () => {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_THEME_KEY);
    } catch (_) {}
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
    } else {
      const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
      applyTheme(prefersDark ? "dark" : "light");
    }
  };

  themeToggle.addEventListener("click", () => {
    const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
    applyTheme(next);
  });

  // =========================================================================
  // Tab Switching with Pink Sweep (chanmai-style)
  // =========================================================================
  const switchTab = (targetTab) => {
    if (stage.getAttribute("data-active-tab") === targetTab) return;

    stage.classList.remove("is-sweeping");
    void stage.offsetWidth;
    stage.classList.add("is-sweeping");

    setTimeout(() => {
      stage.setAttribute("data-active-tab", targetTab);
      for (const btn of tabButtons) {
        const active = btn.dataset.tab === targetTab;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      }
      for (const [key, panel] of Object.entries(panels)) {
        const active = key === targetTab;
        panel.hidden = !active;
        panel.classList.toggle("is-active", active);
      }
    }, 180);

    setTimeout(() => {
      stage.classList.remove("is-sweeping");
    }, 580);
  };

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  }

  // =========================================================================
  // Export Options Persistence & Live Preview
  // =========================================================================
  const getSelectedCategories = () =>
    categoryInputs.filter((input) => input.checked).map((input) => input.value);

  const getExportOptions = () => ({
    categories: getSelectedCategories(),
    includePlaylistTracks: includePlaylistTracksInput.checked,
    extractMode: exportState.extractMode,
    format: exportState.format,
    splitMode: splitModeSelect.value,
    arrayShape: arrayShapeSelect.value,
    dedupe: dedupeCheck.checked,
    fallbackUrl: fallbackUrlCheck.checked,
  });

  const savePrefs = () => {
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(getExportOptions()));
    } catch (_) {}
  };

  const loadPrefs = () => {
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      if (!raw) return;
      const prefs = JSON.parse(raw);
      if (Array.isArray(prefs.categories)) {
        for (const input of categoryInputs) {
          input.checked = prefs.categories.includes(input.value);
        }
      }
      if (typeof prefs.includePlaylistTracks === "boolean") {
        includePlaylistTracksInput.checked = prefs.includePlaylistTracks;
      }
      if (prefs.extractMode) exportState.extractMode = prefs.extractMode;
      if (prefs.format) exportState.format = prefs.format;
      if (prefs.splitMode) splitModeSelect.value = prefs.splitMode;
      if (prefs.arrayShape) arrayShapeSelect.value = prefs.arrayShape;
      if (typeof prefs.dedupe === "boolean") dedupeCheck.checked = prefs.dedupe;
      if (typeof prefs.fallbackUrl === "boolean") fallbackUrlCheck.checked = prefs.fallbackUrl;
    } catch (_) {}
  };

  const cacheCoversSelection = (options) => {
    if (!cachedPayload) return false;
    const fetched = cachedPayload.fetchedCategories || Exporters.CATEGORY_ORDER;
    const allCovered = options.categories.every((cat) => fetched.includes(cat));
    if (!allCovered) return false;
    if (
      options.categories.includes("playlists") &&
      options.includePlaylistTracks &&
      cachedPayload.includePlaylistTracks === false
    ) {
      return false;
    }
    return true;
  };

  const syncControlStates = () => {
    const options = getExportOptions();

    for (const btn of extractModeButtons) {
      btn.classList.toggle("is-active", btn.dataset.value === exportState.extractMode);
    }
    for (const btn of formatButtons) {
      btn.classList.toggle("is-active", btn.dataset.value === exportState.format);
    }

    const isJson = exportState.format === "json";
    arrayShapeWrap.classList.toggle("is-disabled", !isJson);

    const hasPlaylists = options.categories.includes("playlists");
    playlistTracksToggleWrap.style.opacity = hasPlaylists ? "1" : "0.45";
    includePlaylistTracksInput.disabled = !hasPlaylists;

    const covered = cacheCoversSelection(options);
    cacheBadge.hidden = !cachedPayload;
    refetchBtn.hidden = !cachedPayload;
    exportDownloadLabel.textContent = covered
      ? "キャッシュから保存"
      : "取得してファイル保存";

    if (covered) {
      renderExportPreview();
    }
  };

  const renderCountPills = (container, counts) => {
    container.innerHTML = "";
    for (const [key, value] of Object.entries(counts)) {
      if (value === undefined || value === null) continue;
      const pill = document.createElement("span");
      pill.className = "count-pill";
      const label = Exporters.CATEGORY_META[key]?.label || key;
      pill.innerHTML = `<span>${label}</span><strong>${value}</strong>`;
      container.appendChild(pill);
    }
  };

  const renderExportPreview = () => {
    if (!cachedPayload) {
      previewBox.hidden = true;
      return;
    }
    try {
      const options = getExportOptions();
      const built = Exporters.buildExportArtifacts(cachedPayload, options);
      previewBox.hidden = false;
      renderCountPills(exportCountStrip, built.counts);
      const firstFile = built.files[0];
      const fileLabel =
        built.files.length > 1
          ? `${built.files.length} files (${firstFile.fileName} ...)`
          : firstFile.fileName;
      previewMeta.textContent = `${fileLabel} · ${built.totalItems} items`;
      const snippet = firstFile.content.split("\n").slice(0, 14).join("\n");
      previewCode.textContent = snippet.length > 1200 ? `${snippet.slice(0, 1200)}\n…` : snippet;
    } catch (error) {
      previewBox.hidden = false;
      previewMeta.textContent = "PREVIEW ERROR";
      previewCode.textContent = error.message;
    }
  };

  for (const input of categoryInputs) {
    input.addEventListener("change", () => {
      savePrefs();
      syncControlStates();
    });
  }

  selectAllCategoriesBtn.addEventListener("click", () => {
    const allChecked = categoryInputs.every((i) => i.checked);
    for (const input of categoryInputs) input.checked = !allChecked;
    savePrefs();
    syncControlStates();
  });

  selectUrlsPresetBtn.addEventListener("click", () => {
    exportState.extractMode = "urls";
    exportState.format = "txt";
    splitModeSelect.value = "by-category";
    dedupeCheck.checked = true;
    fallbackUrlCheck.checked = true;
    savePrefs();
    syncControlStates();
    setStatus("URL抽出プリセット（URLs / TXT / カテゴリ別分割）を適用しました。", "idle", "PRESET");
  });

  for (const btn of extractModeButtons) {
    btn.addEventListener("click", () => {
      exportState.extractMode = btn.dataset.value;
      savePrefs();
      syncControlStates();
    });
  }

  for (const btn of formatButtons) {
    btn.addEventListener("click", () => {
      exportState.format = btn.dataset.value;
      savePrefs();
      syncControlStates();
    });
  }

  for (const el of [includePlaylistTracksInput, splitModeSelect, arrayShapeSelect, dedupeCheck, fallbackUrlCheck]) {
    el.addEventListener("change", () => {
      savePrefs();
      syncControlStates();
    });
  }

  // =========================================================================
  // Chrome Tabs & Page Bridge
  // =========================================================================
  const isAppleMusicTab = (tab) => tab?.url?.startsWith("https://music.apple.com/");

  const checkAppleMusicTabStatus = async () => {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      let targetTab = isAppleMusicTab(activeTab) ? activeTab : null;
      if (targetTab) {
        tabStatusDot.classList.add("is-connected");
        tabStatusText.textContent = "MUSIC.APPLE.COM / CONNECTED";
      } else {
        const anyTabs = await chrome.tabs.query({ url: "https://music.apple.com/*" });
        if (anyTabs.length) {
          targetTab = anyTabs[0];
          tabStatusDot.classList.add("is-connected");
          tabStatusText.textContent = "MUSIC.APPLE.COM / BACKGROUND TAB";
        } else {
          tabStatusDot.classList.remove("is-connected");
          tabStatusText.textContent = "MUSIC.APPLE.COM / AUTO-OPEN";
          return;
        }
      }

      // Restore cached library payload or detect running job from the Apple Music tab
      const results = await chrome.scripting.executeScript({
        target: { tabId: targetTab.id },
        func: () => {
          if (window.AppleMusicLibraryTransfer?.getState) {
            return window.AppleMusicLibraryTransfer.getState();
          }
          return { ok: true, runningTask: null, payload: window.__appleMusicLibraryCache || null };
        },
        world: "MAIN",
      });
      const state = results?.[0]?.result;
      if (state?.payload) {
        cachedPayload = state.payload;
        syncControlStates();
        setStatus("前回取得したキャッシュをタブから復元しました。形式を変えて即保存・コピーできます。", "done", "CACHED");
      }
      if (state?.runningTask) {
        setStatus(`Apple Musicタブで ${state.runningTask} が進行中です。タブ右下の進捗を確認してください。`, "running");
      }
    } catch (_) {
      tabStatusText.textContent = "PREVIEW MODE";
    }
  };

  const waitForTabComplete = async (tabId) => {
    for (let index = 0; index < 60; index += 1) {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === "complete") return tab;
      await delay(250);
    }
    return chrome.tabs.get(tabId);
  };

  const findOrOpenAppleMusicTab = async () => {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (isAppleMusicTab(activeTab)) return activeTab;

    const existingTabs = await chrome.tabs.query({ url: "https://music.apple.com/*" });
    if (existingTabs.length) {
      const tab = existingTabs[0];
      await chrome.tabs.update(tab.id, { active: true });
      return waitForTabComplete(tab.id);
    }

    setStatus("Apple Musicを開いています。ログイン済みであることを確認してください…", "running");
    const tab = await chrome.tabs.create({
      url: "https://music.apple.com/jp/library",
      active: true,
    });
    return waitForTabComplete(tab.id);
  };

  const runBridge = async (action, payload) => {
    const tab = await findOrOpenAppleMusicTab();

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["exporters.js", "page-bridge.js"],
      world: "MAIN",
    });

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (bridgeAction, bridgePayload) => {
        if (!window.AppleMusicLibraryTransfer) {
          return { ok: false, error: "page bridgeを初期化できませんでした" };
        }
        return window.AppleMusicLibraryTransfer.run(bridgeAction, bridgePayload);
      },
      args: [action, payload ?? null],
      world: "MAIN",
    });

    const result = results?.[0]?.result;
    if (!result) throw new Error("Apple Musicタブから結果を取得できませんでした。");
    if (!result.ok) throw new Error(result.error || "不明なエラー");
    return result;
  };

  const triggerDownload = (fileName, content, mimeType) => {
    const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const executeExport = async ({ mode, forceRefetch = false }) => {
    if (busy) return;
    const options = getExportOptions();
    if (!options.categories.length) {
      setStatus("Export失敗: 取り出すカテゴリを1つ以上選択してください。", "error");
      return;
    }

    setBusy(true);
    try {
      const useCache = !forceRefetch && cacheCoversSelection(options);

      if (useCache) {
        const built = Exporters.buildExportArtifacts(cachedPayload, options);
        renderExportPreview();

        if (mode === "copy") {
          const joined =
            built.files.length === 1
              ? built.files[0].content
              : built.files.map((f) => `### ${f.fileName}\n${f.content}`).join("\n");
          await navigator.clipboard.writeText(joined);
          popButton(exportCopyBtn);
          setStatus(
            `クリップボードにコピーしました（${built.totalItems}件 / ${options.format.toUpperCase()}）`,
            "done",
            "COPIED"
          );
        } else {
          for (let i = 0; i < built.files.length; i += 1) {
            const f = built.files[i];
            triggerDownload(f.fileName, f.content, f.mimeType);
            if (i < built.files.length - 1) await delay(220);
          }
          popButton(exportDownloadBtn);
          const names = built.files.map((f) => f.fileName).join("\n");
          setStatus(
            `Export完了（${built.files.length}ファイル / 計${built.totalItems}件）:\n${names}`,
            "done"
          );
        }
        return;
      }

      // Slow path: run fetch + formatting + delivery inside the Apple Music tab
      // so closing the extension popup mid-fetch will NOT lose downloads or copies.
      setStatus(
        "Apple Musicから取得中…\nポップアップを閉じてもタブ側で継続・保存されます。",
        "running"
      );
      const result = await runBridge("export", {
        ...options,
        deliveryMode: mode,
      });
      cachedPayload = result.payload;
      syncControlStates();

      const delivery = result.delivery || {};
      if (mode === "copy") {
        if (delivery.copied) {
          popButton(exportCopyBtn);
          setStatus(
            `クリップボードにコピーしました（${delivery.totalItems}件 / ${options.format.toUpperCase()}）`,
            "done",
            "COPIED"
          );
        } else {
          // Popup is still open and has focus — try copying from popup context!
          const built = Exporters.buildExportArtifacts(cachedPayload, options);
          const joined =
            built.files.length === 1
              ? built.files[0].content
              : built.files.map((f) => `### ${f.fileName}\n${f.content}`).join("\n");
          try {
            await navigator.clipboard.writeText(joined);
            popButton(exportCopyBtn);
            setStatus(
              `クリップボードにコピーしました（${built.totalItems}件 / ${options.format.toUpperCase()}）`,
              "done",
              "COPIED"
            );
          } catch (_) {
            setStatus(
              `取得完了（${built.totalItems}件）。キャッシュ済みなので「コピー」をもう一度押すか、タブ右下のコピーボタンを使ってください。`,
              "done",
              "CACHED"
            );
          }
        }
      } else {
        popButton(exportDownloadBtn);
        const names = (delivery.fileNames || []).join("\n");
        setStatus(
          `Export完了（${(delivery.fileNames || []).length}ファイル / 計${delivery.totalItems}件）:\n${names}`,
          "done"
        );
      }
    } catch (error) {
      setStatus(`Export失敗: ${error.message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  exportDownloadBtn.addEventListener("click", () => executeExport({ mode: "download" }));
  exportCopyBtn.addEventListener("click", () => executeExport({ mode: "copy" }));
  refetchBtn.addEventListener("click", () => executeExport({ mode: "download", forceRefetch: true }));

  // =========================================================================
  // Import Flow (File or Paste + Inline 2-Step Confirmation)
  // =========================================================================
  for (const btn of importInputModeBtns) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      for (const other of importInputModeBtns) {
        other.classList.toggle("is-active", other === btn);
      }
      importFileZone.hidden = mode !== "file";
      importPasteZone.hidden = mode !== "paste";
    });
  }

  const applyParsedImport = (text, label) => {
    try {
      const { payload, sourceKind } = Exporters.parseImportText(text);
      parsedImportPayload = payload;
      importSummaryCard.hidden = false;
      importSourceKindEl.textContent = `DETECTED / ${sourceKind.toUpperCase()}`;

      const counts = {
        songs: (payload.songs || []).length,
        albums: (payload.albums || []).length,
        musicVideos: (payload.musicVideos || []).length,
        playlists: (payload.playlists || []).length,
      };
      renderCountPills(importCountStrip, counts);

      for (const input of importCategoryInputs) {
        const count = counts[input.value] || 0;
        input.checked = count > 0;
        input.disabled = count === 0;
      }

      importPrepareBtn.disabled = false;
      importConfirmBar.hidden = true;
      importActionBar.hidden = false;
      setStatus(`${label} を読み込みました。対象を確認して Import を実行してください。`, "done", "PARSED");
    } catch (error) {
      parsedImportPayload = null;
      importSummaryCard.hidden = true;
      importPrepareBtn.disabled = true;
      setStatus(`読み込み失敗: ${error.message}`, "error");
    }
  };

  importFile.addEventListener("change", async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    importFileName.textContent = file.name;
    const text = await file.text();
    applyParsedImport(text, file.name);
  });

  parsePasteBtn.addEventListener("click", () => {
    applyParsedImport(importTextarea.value, "貼り付けテキスト");
  });

  importPrepareBtn.addEventListener("click", () => {
    if (!parsedImportPayload) return;
    const selected = importCategoryInputs.filter((i) => i.checked && !i.disabled).map((i) => i.value);
    if (!selected.length) {
      setStatus("Importするカテゴリを1つ以上選択してください。", "error");
      return;
    }
    importActionBar.hidden = true;
    importConfirmBar.hidden = false;
  });

  importCancelBtn.addEventListener("click", () => {
    importConfirmBar.hidden = true;
    importActionBar.hidden = false;
  });

  importConfirmBtn.addEventListener("click", async () => {
    if (!parsedImportPayload || busy) return;
    const categories = importCategoryInputs
      .filter((i) => i.checked && !i.disabled)
      .map((i) => i.value);

    importConfirmBar.hidden = true;
    importActionBar.hidden = false;
    setBusy(true);
    setStatus("Importを実行しています… 完了まで Apple Music タブを閉じないでください。", "running");

    try {
      const result = await runBridge("import", {
        payload: parsedImportPayload,
        options: { categories },
      });
      const report = result.report;
      setStatus(
        `Import完了: ${result.fileName}\n` +
        `songs +${report.songs.added} (err ${report.songs.failed}) / ` +
        `albums +${report.albums.added} (err ${report.albums.failed}) / ` +
        `videos +${report.musicVideos.added} (err ${report.musicVideos.failed}) / ` +
        `playlists +${report.playlists.created} (skip ${report.playlists.skippedExisting}, err ${report.playlists.failed})` +
        (report.errors.length ? `\nerrors: ${report.errors.length}件（report JSONを確認）` : ""),
        report.errors.length ? "error" : "done"
      );
    } catch (error) {
      setStatus(`Import失敗: ${error.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  // =========================================================================
  // Boot
  // =========================================================================
  initTheme();
  loadPrefs();
  syncControlStates();
  checkAppleMusicTabStatus();

  requestAnimationFrame(() => {
    document.body.setAttribute("data-state", "ready");
  });
})();
