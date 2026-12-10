(() => {
  const VERSION = 3;
  if (window.AppleMusicLibraryTransfer?.version === VERSION) return;

  const API_ORIGIN = "https://amp-api.music.apple.com";
  const PAGE_SIZE = 100;
  const ADD_BATCH_SIZE = 50;
  const ALL_CATEGORIES = ["artists", "albums", "songs", "musicVideos", "playlists"];
  let cachedTokens = null;
  let runningTask = null;

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const compact = (object) => {
    for (const key of Object.keys(object)) {
      if (object[key] === undefined || object[key] === null) delete object[key];
    }
    return object;
  };

  const chunk = (items, size) => {
    const chunks = [];
    for (let index = 0; index < items.length; index += size) {
      chunks.push(items.slice(index, index + size));
    }
    return chunks;
  };

  const unique = (items) => [...new Set(items.filter(Boolean))];

  const getCookie = (name) => {
    const prefix = `${name}=`;
    return document.cookie
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(prefix))
      ?.slice(prefix.length);
  };

  const decodeJwtPayload = (token) => {
    try {
      const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(base64));
    } catch (_) {
      return null;
    }
  };

  const scrapeDeveloperToken = async () => {
    const scripts = [...document.scripts]
      .map((script) => script.src)
      .filter((src) => src.includes("/assets/") && src.endsWith(".js"));

    for (const src of scripts) {
      try {
        const source = await fetch(src, { credentials: "include" }).then((response) => response.text());
        const tokens = source.match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) || [];
        for (const token of tokens) {
          const payload = decodeJwtPayload(token);
          if (
            payload?.root_https_origin?.includes("apple.com") &&
            (!payload.exp || payload.exp * 1000 > Date.now())
          ) {
            return token;
          }
        }
      } catch (_) {
        // 次のbundleを試す
      }
    }
    return null;
  };

  const waitForTokens = async () => {
    if (cachedTokens) return cachedTokens;

    for (let attempt = 0; attempt < 20; attempt += 1) {
      let musicKit = null;
      try {
        musicKit = window.MusicKit?.getInstance?.();
      } catch (_) {
        musicKit = null;
      }

      const mediaUserToken = musicKit?.musicUserToken || getCookie("media-user-token");
      let bearerToken = musicKit?.developerToken;
      if (!bearerToken && attempt >= 4) {
        bearerToken = await scrapeDeveloperToken();
      }

      if (bearerToken && mediaUserToken) {
        cachedTokens = { bearerToken, mediaUserToken };
        return cachedTokens;
      }
      await delay(300);
    }

    throw new Error("Apple Musicの認証情報を取得できませんでした。ログイン状態とページの再読み込みを確認してください。");
  };

  const ensureToastStyle = () => {
    if (document.getElementById("am-library-sync-toast-style")) return;
    const style = document.createElement("style");
    style.id = "am-library-sync-toast-style";
    style.textContent = `
      @keyframes am-sync-breathe {
        0%, 100% { transform: scale(1); opacity: 0.95; }
        50% { transform: scale(1.22); opacity: 0.55; }
      }
      @keyframes am-sync-enter {
        from { opacity: 0; transform: translateY(12px); }
        to { opacity: 1; transform: translateY(0); }
      }
      #am-library-sync-status {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 2147483647;
        width: 324px;
        padding: 12px 14px 14px;
        background: #F5F3F3;
        color: #475569;
        border: 1px solid rgba(224, 86, 127, 0.4);
        clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
        font: 12px/1.55 "Inter", "Hiragino Kaku Gothic ProN", "Noto Sans JP", -apple-system, sans-serif;
        animation: am-sync-enter 0.35s cubic-bezier(0.87, 0.05, 0.02, 0.97) both;
      }
      @media (prefers-color-scheme: dark) {
        #am-library-sync-status {
          background: #1A1D24;
          color: #E2E8F0;
          border-color: rgba(245, 122, 165, 0.44);
        }
      }
      #am-library-sync-status .am-toast-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 6px;
        font: 600 9px/1 "Avenir Next", "Futura", sans-serif;
        letter-spacing: 0.24em;
        text-transform: uppercase;
        color: #F57AA5;
      }
      #am-library-sync-status .am-toast-right {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      #am-library-sync-status .am-toast-close {
        border: 0;
        background: transparent;
        color: inherit;
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        padding: 0 2px;
        opacity: 0.7;
      }
      #am-library-sync-status .am-toast-close:hover {
        opacity: 1;
      }
      #am-library-sync-status .am-toast-dot {
        display: inline-block;
        width: 6px;
        height: 6px;
        margin-right: 6px;
        border-radius: 9999px;
        background: #F57AA5;
        vertical-align: middle;
        animation: am-sync-breathe 1.4s ease-in-out infinite;
      }
      #am-library-sync-status[data-state="done"] .am-toast-dot {
        background: #10B981;
        animation: none;
      }
      #am-library-sync-status[data-state="error"] .am-toast-dot {
        background: #E11D48;
        animation: none;
      }
      #am-library-sync-status .am-toast-body {
        white-space: pre-wrap;
        word-break: break-word;
        font-variant-numeric: tabular-nums;
      }
      #am-library-sync-status .am-toast-actions {
        display: flex;
        gap: 6px;
        margin-top: 9px;
      }
      #am-library-sync-status .am-toast-actions:empty {
        display: none;
      }
      #am-library-sync-status .am-toast-btn {
        flex: 1 1 auto;
        padding: 6px 10px;
        border: 1px solid #FC9FA8;
        background: #F57AA5;
        color: #FFFFFF;
        font: 700 11px/1.2 "Inter", "Hiragino Kaku Gothic ProN", sans-serif;
        cursor: pointer;
        clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
      }
      #am-library-sync-status .am-toast-btn--sub {
        background: transparent;
        color: #F57AA5;
      }
      #am-library-sync-status .am-toast-btn:hover {
        filter: brightness(1.06);
      }
      #am-library-sync-status .am-toast-bar {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 3px;
        background: rgba(252, 159, 168, 0.22);
      }
      #am-library-sync-status .am-toast-bar-fill {
        height: 100%;
        width: 0%;
        background: #FC9FA8;
        transition: width 0.25s cubic-bezier(0.87, 0.05, 0.02, 0.97);
      }
      @media (prefers-reduced-motion: reduce) {
        #am-library-sync-status, #am-library-sync-status .am-toast-dot {
          animation: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  };

  const showStatus = (message, state = "running", progress = null, actions = []) => {
    ensureToastStyle();
    let element = document.getElementById("am-library-sync-status");
    if (!element) {
      element = document.createElement("div");
      element.id = "am-library-sync-status";
      element.innerHTML =
        `<div class="am-toast-head">` +
          `<span><i class="am-toast-dot"></i>LIBRARY SYNC</span>` +
          `<span class="am-toast-right"><span class="am-toast-pct"></span><button type="button" class="am-toast-close" aria-label="閉じる">×</button></span>` +
        `</div>` +
        `<div class="am-toast-body"></div>` +
        `<div class="am-toast-actions"></div>` +
        `<div class="am-toast-bar"><div class="am-toast-bar-fill"></div></div>`;
      element.querySelector(".am-toast-close")?.addEventListener("click", () => element.remove());
      document.body.appendChild(element);
    }
    element.setAttribute("data-state", state);
    const bodyEl = element.querySelector(".am-toast-body");
    const pctEl = element.querySelector(".am-toast-pct");
    const fillEl = element.querySelector(".am-toast-bar-fill");
    const actionsEl = element.querySelector(".am-toast-actions");

    if (bodyEl) bodyEl.textContent = message;
    if (actionsEl) {
      actionsEl.innerHTML = "";
      for (const action of actions || []) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `am-toast-btn${action.secondary ? " am-toast-btn--sub" : ""}`;
        btn.textContent = action.label;
        btn.addEventListener("click", () => action.onClick(btn));
        actionsEl.appendChild(btn);
      }
    }

    if (typeof progress === "number" && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(100, Math.round(progress)));
      if (pctEl) pctEl.textContent = `${clamped}%`;
      if (fillEl) fillEl.style.width = `${clamped}%`;
    } else if (state === "done") {
      if (pctEl) pctEl.textContent = "DONE";
      if (fillEl) fillEl.style.width = "100%";
    } else if (state === "error") {
      if (pctEl) pctEl.textContent = "ERR";
      if (fillEl) fillEl.style.width = "100%";
    } else {
      if (pctEl) pctEl.textContent = "SYNC";
      if (fillEl) fillEl.style.width = "35%";
    }
  };

  const downloadBlob = (filename, content, mimeType = "text/plain;charset=utf-8") => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const downloadJson = (filename, data) => {
    downloadBlob(filename, JSON.stringify(data, null, 2), "application/json;charset=utf-8");
  };

  const copyTextInPage = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (_) {
        return false;
      }
    }
  };

  const apiFetch = async (path, options = {}, retry = 0) => {
    const tokens = await waitForTokens();
    const url = new URL(path, API_ORIGIN);
    for (const [key, value] of Object.entries(options.params || {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }

    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${tokens.bearerToken}`,
      "Media-User-Token": tokens.mediaUserToken,
    };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(url, {
      method: options.method || "GET",
      headers,
      credentials: "include",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    if ((response.status === 429 || response.status >= 500) && retry < 4) {
      const retryAfter = Number(response.headers.get("retry-after"));
      await delay(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * (retry + 1));
      return apiFetch(path, options, retry + 1);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}: ${text.slice(0, 300) || response.statusText}`);
    }

    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };

  const nextOffsetFrom = (next, currentOffset) => {
    if (!next) return null;
    try {
      const offset = Number(new URL(next, API_ORIGIN).searchParams.get("offset"));
      return Number.isFinite(offset) && offset > currentOffset ? offset : null;
    } catch (_) {
      return null;
    }
  };

  const fetchPaged = async (path, params, onPage, label, progressRange = null) => {
    let offset = 0;
    let loaded = 0;
    let total = 0;

    for (let page = 1; page <= 1000; page += 1) {
      const json = await apiFetch(path, {
        params: {
          platform: "web",
          "format[resources]": "map",
          "art[url]": "f",
          l: "ja-jp",
          ...params,
          limit: PAGE_SIZE,
          offset,
        },
      });

      const rows = Array.isArray(json?.data) ? json.data : [];
      loaded += rows.length;
      total = Number(json?.meta?.total || total) || total;

      let pct = null;
      if (progressRange && total > 0) {
        const [start, end] = progressRange;
        pct = start + ((end - start) * Math.min(loaded, total)) / total;
      }
      showStatus(`${label}: ${loaded}${total ? ` / ${total}` : ""}`, "running", pct);
      onPage(json, rows);

      if (!rows.length || rows.length < PAGE_SIZE || (total && loaded >= total)) break;
      offset = nextOffsetFrom(json?.next, offset) ?? offset + PAGE_SIZE;
      await delay(80);
    }

    return { loaded, total: total || loaded };
  };

  const resolvedRow = (row, json, libraryType) => {
    const map = json?.resources?.[libraryType] || {};
    return map[row.id] || row;
  };

  const catalogDetails = (fullRow, json, catalogType) => {
    const catalogRef = fullRow?.relationships?.catalog?.data?.[0];
    const playParams = fullRow?.attributes?.playParams;
    const catalogId = catalogRef?.id || playParams?.catalogId || playParams?.globalId;
    if (!catalogId) return {};
    const catalogResource =
      json?.resources?.[catalogType]?.[catalogId] ||
      (json?.included || []).find((resource) => resource.type === catalogType && resource.id === catalogId);
    return compact({
      catalogId,
      catalogUrl: catalogResource?.attributes?.url,
      catalogName: catalogResource?.attributes?.name,
    });
  };

  const exportLibraryMediaRow = (row, json, libraryType, catalogType) => {
    const fullRow = resolvedRow(row, json, libraryType);
    const attributes = fullRow.attributes || {};
    return compact({
      libraryId: fullRow.id,
      type: fullRow.type,
      ...catalogDetails(fullRow, json, catalogType),
      name: attributes.name,
      artistName: attributes.artistName,
      albumName: attributes.albumName,
      durationInMillis: attributes.durationInMillis,
      trackNumber: attributes.trackNumber,
      discNumber: attributes.discNumber,
      contentRating: attributes.contentRating,
      dateAdded: attributes.dateAdded,
    });
  };

  const exportPlaylistRow = (row, json) => {
    const fullRow = resolvedRow(row, json, "library-playlists");
    const attributes = fullRow.attributes || {};
    return compact({
      libraryId: fullRow.id,
      type: fullRow.type,
      ...catalogDetails(fullRow, json, "playlists"),
      name: attributes.name,
      description: attributes.description?.standard,
      canEdit: attributes.canEdit,
      isPublic: attributes.isPublic,
      hasCatalog: attributes.hasCatalog,
      dateAdded: attributes.dateAdded,
      trackTypes: attributes.trackTypes,
      tracks: [],
    });
  };

  const exportPlaylistTrack = (row, json, position) => {
    const fullRow = (json?.resources?.[row.type] || {})[row.id] || row;
    const attributes = fullRow.attributes || {};
    const isVideo = fullRow.type?.includes("music-video");
    const mediaType = isVideo ? "music-videos" : "songs";
    const catalog = fullRow.type?.startsWith("library-")
      ? catalogDetails(fullRow, json, mediaType)
      : compact({ catalogId: fullRow.id, catalogUrl: attributes.url, catalogName: attributes.name });

    return compact({
      position,
      libraryId: fullRow.type?.startsWith("library-") ? fullRow.id : undefined,
      type: mediaType,
      ...catalog,
      name: attributes.name,
      artistName: attributes.artistName,
      albumName: attributes.albumName,
      durationInMillis: attributes.durationInMillis,
    });
  };

  const mapLimit = async (items, limit, worker) => {
    const results = new Array(items.length);
    let nextIndex = 0;
    await Promise.all(
      Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (nextIndex < items.length) {
          const index = nextIndex;
          nextIndex += 1;
          results[index] = await worker(items[index], index);
        }
      })
    );
    return results;
  };

  const shouldRecreatePlaylist = (playlist) =>
    Boolean(
      playlist.canEdit ||
      playlist.catalogId?.startsWith("pl.u-") ||
      !playlist.hasCatalog
    );

  const deliverArtifactsInPage = async (payload, options) => {
    const Exporters = window.AppleMusicExporters;
    if (!Exporters || !options?.deliveryMode) {
      return { delivered: false, copied: false, fileNames: [], totalItems: 0 };
    }

    const built = Exporters.buildExportArtifacts(payload, options);
    const joinedText =
      built.files.length === 1
        ? built.files[0].content
        : built.files.map((f) => `### ${f.fileName}\n${f.content}`).join("\n");

    const triggerAllDownloads = async () => {
      for (let i = 0; i < built.files.length; i += 1) {
        const f = built.files[i];
        downloadBlob(f.fileName, f.content, f.mimeType);
        if (i < built.files.length - 1) await delay(220);
      }
    };

    const toastActions = [
      {
        label: "クリップボードにコピー",
        onClick: async (btn) => {
          const ok = await copyTextInPage(joinedText);
          btn.textContent = ok ? "コピーしました ✓" : "コピー失敗";
        },
      },
      {
        label: "ファイル保存",
        secondary: true,
        onClick: async (btn) => {
          await triggerAllDownloads();
          btn.textContent = "保存しました ✓";
        },
      },
    ];

    if (options.deliveryMode === "download") {
      await triggerAllDownloads();
      showStatus(
        `保存完了（${built.files.length}ファイル / 計${built.totalItems}件）\nポップアップを閉じていても保存済みです。`,
        "done",
        100,
        toastActions
      );
      return {
        delivered: true,
        copied: false,
        needsManualCopy: false,
        fileNames: built.files.map((f) => f.fileName),
        totalItems: built.totalItems,
      };
    }

    if (options.deliveryMode === "copy") {
      const copied = await copyTextInPage(joinedText);
      if (copied) {
        showStatus(
          `クリップボードにコピーしました（${built.totalItems}件 / ${(options.format || "txt").toUpperCase()}）`,
          "done",
          100,
          toastActions
        );
      } else {
        showStatus(
          `取得完了（${built.totalItems}件）\n自動コピーがブラウザに制限されたため、下のボタンからコピーしてください。`,
          "done",
          100,
          toastActions
        );
      }
      return {
        delivered: copied,
        copied,
        needsManualCopy: !copied,
        fileNames: built.files.map((f) => f.fileName),
        totalItems: built.totalItems,
      };
    }

    return {
      delivered: false,
      copied: false,
      needsManualCopy: false,
      fileNames: built.files.map((f) => f.fileName),
      totalItems: built.totalItems,
    };
  };

  const exportLibrary = async (options = {}) => {
    if (runningTask) {
      throw new Error("別の同期処理が進行中です。Apple Musicタブ右下の進捗が完了するまでお待ちください。");
    }

    runningTask = "export";
    try {
      await waitForTokens();
      const requested = Array.isArray(options?.categories) && options.categories.length
        ? ALL_CATEGORIES.filter((cat) => options.categories.includes(cat))
        : ALL_CATEGORIES;
      const includePlaylistTracks = options?.includePlaylistTracks !== false;

      showStatus("Apple Musicライブラリを取得しています…\n（ポップアップを閉じても処理は継続されます）", "running", 2);

      const artists = [];
      const albums = [];
      const songs = [];
      const musicVideos = [];
      const playlists = [];

      const totalSteps = requested.length + (requested.includes("playlists") && includePlaylistTracks ? 1 : 0);
      let completedSteps = 0;
      const stepRange = () => {
        const start = Math.round((completedSteps / Math.max(totalSteps, 1)) * 96) + 2;
        const end = Math.round(((completedSteps + 1) / Math.max(totalSteps, 1)) * 96) + 2;
        return [start, end];
      };

      if (requested.includes("artists")) {
        await fetchPaged(
          "/v1/me/library/artists",
          { include: "catalog", meta: "sorts", sort: "name" },
          (json, rows) => {
            for (const row of rows) artists.push(exportLibraryMediaRow(row, json, "library-artists", "artists"));
          },
          "アーティスト",
          stepRange()
        );
        completedSteps += 1;
      }

      if (requested.includes("albums")) {
        await fetchPaged(
          "/v1/me/library/albums",
          { include: "catalog", meta: "sorts" },
          (json, rows) => {
            for (const row of rows) albums.push(exportLibraryMediaRow(row, json, "library-albums", "albums"));
          },
          "アルバム",
          stepRange()
        );
        completedSteps += 1;
      }

      if (requested.includes("songs")) {
        await fetchPaged(
          "/v1/me/library/songs",
          { include: "catalog", meta: "sorts" },
          (json, rows) => {
            for (const row of rows) songs.push(exportLibraryMediaRow(row, json, "library-songs", "songs"));
          },
          "曲",
          stepRange()
        );
        completedSteps += 1;
      }

      if (requested.includes("musicVideos")) {
        await fetchPaged(
          "/v1/me/library/music-videos",
          { include: "catalog", meta: "sorts" },
          (json, rows) => {
            for (const row of rows) musicVideos.push(exportLibraryMediaRow(row, json, "library-music-videos", "music-videos"));
          },
          "ミュージックビデオ",
          stepRange()
        );
        completedSteps += 1;
      }

      if (requested.includes("playlists")) {
        await fetchPaged(
          "/v1/me/library/playlists",
          { include: "catalog", meta: "sorts", sort: "name" },
          (json, rows) => {
            for (const row of rows) playlists.push(exportPlaylistRow(row, json));
          },
          "プレイリスト",
          stepRange()
        );
        completedSteps += 1;

        if (includePlaylistTracks && playlists.length) {
          const [trackStart, trackEnd] = stepRange();
          let finishedPlaylists = 0;
          await mapLimit(playlists, 3, async (playlist) => {
            const tracks = [];
            try {
              await fetchPaged(
                `/v1/me/library/playlists/${encodeURIComponent(playlist.libraryId)}/tracks`,
                { include: "catalog" },
                (json, rows) => {
                  for (const row of rows) tracks.push(exportPlaylistTrack(row, json, tracks.length));
                },
                `プレイリスト曲 ${finishedPlaylists + 1}/${playlists.length}`,
                [
                  trackStart + ((trackEnd - trackStart) * finishedPlaylists) / playlists.length,
                  trackStart + ((trackEnd - trackStart) * (finishedPlaylists + 1)) / playlists.length,
                ]
              );
            } catch (error) {
              playlist.trackExportError = error.message;
            }
            playlist.tracks = tracks;
            finishedPlaylists += 1;
          });
        }
      }

      const exportedAt = new Date().toISOString();
      const payload = {
        format: "apple-music-library-export",
        version: VERSION,
        exportedAt,
        storefront: location.pathname.split("/").filter(Boolean)[0] || "jp",
        fetchedCategories: requested,
        includePlaylistTracks,
        counts: {
          artists: artists.length,
          albums: albums.length,
          songs: songs.length,
          musicVideos: musicVideos.length,
          playlists: playlists.length,
          playlistTracks: playlists.reduce((total, playlist) => total + playlist.tracks.length, 0),
        },
        artists,
        albums,
        songs,
        musicVideos,
        playlists,
      };

      // Persist cache in tab memory so reopening the popup restores it immediately
      window.__appleMusicLibraryCache = payload;

      const delivery = await deliverArtifactsInPage(payload, options);
      if (!options?.deliveryMode) {
        const summaryText = requested.map((cat) => `${cat}: ${payload.counts[cat]}`).join(" / ");
        showStatus(`取得完了\n${summaryText}`, "done", 100);
      }

      return { ok: true, payload, delivery };
    } finally {
      runningTask = null;
    }
  };

  const addChunk = async (type, ids, report, reportKey) => {
    try {
      await apiFetch("/v1/me/library", {
        method: "POST",
        params: {
          [`ids[${type}]`]: ids.join(","),
          representation: "ids",
        },
      });
      report[reportKey].added += ids.length;
    } catch (error) {
      if (ids.length === 1) {
        report[reportKey].failed += 1;
        report.errors.push(`${type}:${ids[0]}: ${error.message}`);
        return;
      }
      const middle = Math.ceil(ids.length / 2);
      await addChunk(type, ids.slice(0, middle), report, reportKey);
      await addChunk(type, ids.slice(middle), report, reportKey);
    }
  };

  const addCatalogItems = async (type, ids, report, label, reportKey) => {
    const batches = chunk(unique(ids), ADD_BATCH_SIZE);
    for (let index = 0; index < batches.length; index += 1) {
      const pct = Math.round(((index + 1) / Math.max(batches.length, 1)) * 100);
      showStatus(`${label}をImportしています… ${index + 1}/${batches.length}`, "running", pct);
      await addChunk(type, batches[index], report, reportKey);
      await delay(150);
    }
  };

  const normalizeName = (name) => (name || "").trim().toLocaleLowerCase("ja");

  const firstCreatedResourceId = (response) => {
    if (Array.isArray(response?.data) && response.data[0]?.id) return response.data[0].id;
    const libraryPlaylists = response?.resources?.["library-playlists"];
    if (libraryPlaylists) return Object.keys(libraryPlaylists)[0];
    return null;
  };

  const addTracksToPlaylist = async (playlistId, trackRefs) => {
    const batches = chunk(trackRefs, 100);
    for (const batch of batches) {
      await apiFetch(`/v1/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`, {
        method: "POST",
        params: { representation: "resources" },
        body: { data: batch },
      });
      await delay(150);
    }
  };

  const createPlaylist = async (playlist) => {
    const trackRefs = [];
    const seenTrackKeys = new Set();
    for (const track of playlist.tracks || []) {
      if (!track.catalogId) continue;
      const type = track.type === "music-videos" ? "music-videos" : "songs";
      const key = `${type}:${track.catalogId}`;
      if (seenTrackKeys.has(key)) continue;
      seenTrackKeys.add(key);
      trackRefs.push({ id: track.catalogId, type });
    }

    const attributes = {
      name: playlist.name || "Imported Playlist",
      description: playlist.description || "",
      isPublic: Boolean(playlist.isPublic),
    };
    const makeBody = (tracks) => ({
      attributes,
      relationships: { tracks: { data: tracks } },
    });
    const params = attributes.isPublic ? { with: "shared" } : {};

    try {
      const response = await apiFetch("/v1/me/library/playlists", {
        method: "POST",
        params,
        body: makeBody(trackRefs),
      });
      return { playlistId: firstCreatedResourceId(response), trackCount: trackRefs.length };
    } catch (error) {
      if (!trackRefs.length) throw error;

      const response = await apiFetch("/v1/me/library/playlists", {
        method: "POST",
        params,
        body: makeBody([]),
      });
      const playlistId = firstCreatedResourceId(response);
      if (!playlistId) throw error;
      await addTracksToPlaylist(playlistId, trackRefs);
      return { playlistId, trackCount: trackRefs.length };
    }
  };

  const existingPlaylistNames = async () => {
    const names = new Set();
    await fetchPaged(
      "/v1/me/library/playlists",
      { include: "catalog", meta: "sorts", sort: "name" },
      (json, rows) => {
        for (const row of rows) {
          const fullRow = resolvedRow(row, json, "library-playlists");
          names.add(normalizeName(fullRow.attributes?.name));
        }
      },
      "既存プレイリスト確認"
    );
    return names;
  };

  const importLibrary = async (request) => {
    if (runningTask) {
      throw new Error("別の同期処理が進行中です。完了までお待ちください。");
    }

    runningTask = "import";
    try {
      const payload = request?.payload || request;
      const options = request?.options || {};
      const targetCategories = Array.isArray(options.categories) && options.categories.length
        ? options.categories
        : ["songs", "albums", "musicVideos", "playlists"];

      if (!payload || payload.format !== "apple-music-library-export") {
        throw new Error("apple-music-library-export形式のデータではありません。");
      }

      await waitForTokens();
      const report = {
        format: "apple-music-library-import-report",
        version: VERSION,
        importedAt: null,
        songs: { input: 0, added: 0, failed: 0 },
        albums: { input: 0, added: 0, failed: 0 },
        musicVideos: { input: 0, added: 0, failed: 0 },
        catalogPlaylists: { input: 0, added: 0, failed: 0 },
        playlists: { input: 0, created: 0, skippedExisting: 0, failed: 0 },
        skippedNoCatalogId: {
          songs: 0,
          albums: 0,
          musicVideos: 0,
          playlistTracks: 0,
        },
        playlistResults: [],
        errors: [],
      };

      if (targetCategories.includes("songs")) {
        const songIds = unique((payload.songs || []).map((song) => song.catalogId));
        report.songs.input = songIds.length;
        report.skippedNoCatalogId.songs = (payload.songs || []).length - songIds.length;
        await addCatalogItems("songs", songIds, report, "曲", "songs");
      }

      if (targetCategories.includes("albums")) {
        const albumIds = unique((payload.albums || []).map((album) => album.catalogId));
        report.albums.input = albumIds.length;
        report.skippedNoCatalogId.albums = (payload.albums || []).length - albumIds.length;
        await addCatalogItems("albums", albumIds, report, "アルバム", "albums");
      }

      if (targetCategories.includes("musicVideos")) {
        const musicVideoIds = unique((payload.musicVideos || []).map((video) => video.catalogId));
        report.musicVideos.input = musicVideoIds.length;
        report.skippedNoCatalogId.musicVideos = (payload.musicVideos || []).length - musicVideoIds.length;
        await addCatalogItems("music-videos", musicVideoIds, report, "ミュージックビデオ", "musicVideos");
      }

      if (targetCategories.includes("playlists")) {
        const playlists = payload.playlists || [];
        const catalogPlaylistIds = unique(
          playlists
            .filter((playlist) => playlist.hasCatalog && playlist.catalogId && !shouldRecreatePlaylist(playlist))
            .map((playlist) => playlist.catalogId)
        );
        report.catalogPlaylists.input = catalogPlaylistIds.length;
        await addCatalogItems("playlists", catalogPlaylistIds, report, "カタログプレイリスト", "catalogPlaylists");

        const recreatablePlaylists = playlists.filter(shouldRecreatePlaylist);
        report.playlists.input = recreatablePlaylists.length;

        if (recreatablePlaylists.length) {
          const existingNames = await existingPlaylistNames();
          for (let index = 0; index < recreatablePlaylists.length; index += 1) {
            const playlist = recreatablePlaylists[index];
            const name = playlist.name || "(no name)";
            const pct = Math.round(((index + 1) / recreatablePlaylists.length) * 100);
            showStatus(`プレイリスト作成中… ${index + 1}/${recreatablePlaylists.length}\n${name}`, "running", pct);

            if (existingNames.has(normalizeName(name))) {
              report.playlists.skippedExisting += 1;
              report.playlistResults.push({ name, status: "skipped-existing" });
              continue;
            }

            try {
              const result = await createPlaylist(playlist);
              report.playlists.created += 1;
              report.playlistResults.push({
                name,
                status: "created",
                playlistId: result.playlistId,
                trackCount: result.trackCount,
              });
              existingNames.add(normalizeName(name));
            } catch (error) {
              report.playlists.failed += 1;
              report.playlistResults.push({ name, status: "failed", error: error.message });
            }
            await delay(250);
          }
        }

        report.skippedNoCatalogId.playlistTracks = playlists.reduce(
          (total, playlist) => total + (playlist.tracks || []).filter((track) => !track.catalogId).length,
          0
        );
      }

      report.importedAt = new Date().toISOString();
      const fileName = `apple-music-library-import-report-${report.importedAt.replace(/[:.]/g, "-")}.json`;
      downloadJson(fileName, report);
      showStatus(
        `Import完了\nsongs +${report.songs.added} / albums +${report.albums.added} / playlists +${report.playlists.created}`,
        report.errors.length ? "error" : "done",
        100
      );
      return { ok: true, fileName, report };
    } finally {
      runningTask = null;
    }
  };

  window.AppleMusicLibraryTransfer = {
    version: VERSION,
    getState() {
      return {
        ok: true,
        runningTask,
        payload: window.__appleMusicLibraryCache || null,
      };
    },
    async run(action, payload) {
      try {
        if (action === "export") return await exportLibrary(payload);
        if (action === "import") return await importLibrary(payload);
        if (action === "getState") return this.getState();
        throw new Error(`Unknown action: ${action}`);
      } catch (error) {
        showStatus(`エラー: ${error.message}`, "error");
        return { ok: false, error: error.message };
      }
    },
  };
})();
