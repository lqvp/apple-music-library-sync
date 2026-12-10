(() => {
  const CATEGORY_META = {
    artists: { key: "artists", label: "Artists", ja: "アーティスト", urlSegment: "artist" },
    albums: { key: "albums", label: "Albums", ja: "アルバム", urlSegment: "album" },
    songs: { key: "songs", label: "Songs", ja: "曲", urlSegment: "song" },
    musicVideos: { key: "musicVideos", label: "Videos", ja: "MV", urlSegment: "music-video" },
    playlists: { key: "playlists", label: "Playlists", ja: "プレイリスト", urlSegment: "playlist" },
  };

  const CATEGORY_ORDER = ["artists", "albums", "songs", "musicVideos", "playlists"];

  const FORMAT_META = {
    json: { ext: "json", mime: "application/json;charset=utf-8", label: "JSON" },
    jsonl: { ext: "jsonl", mime: "application/x-ndjson;charset=utf-8", label: "JSONL" },
    txt: { ext: "txt", mime: "text/plain;charset=utf-8", label: "TXT" },
    csv: { ext: "csv", mime: "text/csv;charset=utf-8", label: "CSV" },
    tsv: { ext: "tsv", mime: "text/tab-separated-values;charset=utf-8", label: "TSV" },
    markdown: { ext: "md", mime: "text/markdown;charset=utf-8", label: "Markdown" },
    m3u8: { ext: "m3u8", mime: "audio/x-mpegurl;charset=utf-8", label: "M3U8" },
  };

  const sanitizeFilename = (name) =>
    String(name || "untitled")
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 64) || "untitled";

  const timestampSlug = (isoString) =>
    (isoString || new Date().toISOString()).replace(/[:.]/g, "-");

  const resolveCatalogUrl = (item, category, storefront = "jp", allowFallback = true) => {
    if (item?.catalogUrl) return item.catalogUrl;
    if (!allowFallback || !item?.catalogId) return "";
    const segment =
      category === "playlistTracks"
        ? item.type === "music-videos"
          ? "music-video"
          : "song"
        : CATEGORY_META[category]?.urlSegment;
    if (!segment) return "";
    return `https://music.apple.com/${storefront}/${segment}/${encodeURIComponent(item.catalogId)}`;
  };

  const normalizeItemRecord = (item, category, storefront, options) => {
    const url = resolveCatalogUrl(item, category, storefront, options.fallbackUrl !== false);
    return {
      category,
      name: item.name || "",
      artistName: item.artistName || "",
      albumName: item.albumName || "",
      catalogId: item.catalogId || "",
      catalogUrl: url,
      libraryId: item.libraryId || "",
      durationInMillis: item.durationInMillis ?? "",
      dateAdded: item.dateAdded || "",
      trackCount: Array.isArray(item.tracks) ? item.tracks.length : "",
      raw: item,
    };
  };

  const extractCategoryRecords = (payload, category, options) => {
    const storefront = payload.storefront || "jp";
    const sourceItems = Array.isArray(payload[category]) ? payload[category] : [];
    const records = sourceItems.map((item) =>
      normalizeItemRecord(item, category, storefront, options)
    );

    let filtered = records;
    if (options.extractMode === "urls") {
      filtered = records.filter((rec) => Boolean(rec.catalogUrl));
    } else if (options.extractMode === "ids") {
      filtered = records.filter((rec) => Boolean(rec.catalogId));
    }

    if (options.dedupe !== false) {
      const seen = new Set();
      filtered = filtered.filter((rec) => {
        const key =
          options.extractMode === "urls"
            ? rec.catalogUrl
            : options.extractMode === "ids"
              ? rec.catalogId
              : rec.catalogId || rec.libraryId || `${rec.name}::${rec.artistName}`;
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    return filtered;
  };

  const projectRecord = (rec, extractMode) => {
    if (extractMode === "urls") return rec.catalogUrl;
    if (extractMode === "ids") return rec.catalogId;
    if (extractMode === "summary") {
      const summary = {
        category: rec.category,
        name: rec.name,
      };
      if (rec.artistName) summary.artistName = rec.artistName;
      if (rec.albumName) summary.albumName = rec.albumName;
      if (rec.catalogId) summary.catalogId = rec.catalogId;
      if (rec.catalogUrl) summary.catalogUrl = rec.catalogUrl;
      if (rec.trackCount !== "") summary.trackCount = rec.trackCount;
      return summary;
    }
    if (rec.catalogUrl && !rec.raw.catalogUrl) {
      return { ...rec.raw, catalogUrl: rec.catalogUrl };
    }
    return rec.raw;
  };

  const csvEscape = (value, delimiter = ",") => {
    const str = value === undefined || value === null ? "" : String(value);
    if (delimiter === "\t") {
      return str.replace(/\r?\n/g, " ").replace(/\t/g, " ");
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const formatDelimited = (records, extractMode, delimiter, includeBom) => {
    let headers;
    let rows;
    if (extractMode === "urls") {
      headers = ["category", "name", "catalogUrl"];
      rows = records.map((r) => [r.category, r.name, r.catalogUrl]);
    } else if (extractMode === "ids") {
      headers = ["category", "name", "catalogId"];
      rows = records.map((r) => [r.category, r.name, r.catalogId]);
    } else {
      headers = [
        "category",
        "name",
        "artistName",
        "albumName",
        "catalogId",
        "catalogUrl",
        "libraryId",
        "durationInMillis",
        "dateAdded",
      ];
      rows = records.map((r) => [
        r.category,
        r.name,
        r.artistName,
        r.albumName,
        r.catalogId,
        r.catalogUrl,
        r.libraryId,
        r.durationInMillis,
        r.dateAdded,
      ]);
    }

    const lines = [
      headers.map((cell) => csvEscape(cell, delimiter)).join(delimiter),
      ...rows.map((row) => row.map((cell) => csvEscape(cell, delimiter)).join(delimiter)),
    ];
    return `${includeBom ? "\uFEFF" : ""}${lines.join("\n")}\n`;
  };

  const formatTxt = (records, extractMode) => {
    if (extractMode === "urls") {
      return `${records.map((r) => r.catalogUrl).filter(Boolean).join("\n")}\n`;
    }
    if (extractMode === "ids") {
      return `${records.map((r) => r.catalogId).filter(Boolean).join("\n")}\n`;
    }
    return `${records
      .map((r) => {
        const title = r.artistName ? `${r.artistName} - ${r.name}` : r.name;
        return r.catalogUrl ? `${title}\t${r.catalogUrl}` : title;
      })
      .join("\n")}\n`;
  };

  const formatMarkdown = (groupedByCategory, extractMode, meta) => {
    const lines = [
      `# Apple Music Library Export`,
      ``,
      `- Exported: \`${meta.exportedAt}\``,
      `- Storefront: \`${meta.storefront}\``,
      `- Mode: \`${extractMode}\``,
      ``,
    ];

    for (const [cat, records] of Object.entries(groupedByCategory)) {
      const title = CATEGORY_META[cat]?.label || cat;
      lines.push(`## ${title} (${records.length})`);
      lines.push(``);
      if (!records.length) {
        lines.push(`_No items_`);
        lines.push(``);
        continue;
      }
      for (const r of records) {
        const display = r.artistName ? `${r.artistName} — ${r.name}` : r.name || r.catalogId;
        if (extractMode === "urls") {
          lines.push(`- ${r.catalogUrl}`);
        } else if (extractMode === "ids") {
          lines.push(`- \`${r.catalogId}\` ${display}`);
        } else if (r.catalogUrl) {
          lines.push(`- [${display.replace(/[\[\]]/g, "")}](${r.catalogUrl})`);
        } else {
          lines.push(`- ${display}`);
        }
      }
      lines.push(``);
    }

    return lines.join("\n");
  };

  const formatM3u8 = (records, title = "Apple Music Export") => {
    const lines = ["#EXTM3U", `#PLAYLIST:${title}`];
    for (const r of records) {
      const seconds =
        typeof r.durationInMillis === "number" && Number.isFinite(r.durationInMillis)
          ? Math.round(r.durationInMillis / 1000)
          : -1;
      const label = r.artistName ? `${r.artistName} - ${r.name}` : r.name || r.catalogId || "Track";
      const location = r.catalogUrl || (r.catalogId ? `apple-music:${r.catalogId}` : r.libraryId);
      if (!location) continue;
      lines.push(`#EXTINF:${seconds},${label}`);
      lines.push(location);
    }
    return `${lines.join("\n")}\n`;
  };

  const formatJson = (payload, groupedByCategory, selectedCategories, options) => {
    const { extractMode, arrayShape } = options;

    if (extractMode === "full" && arrayShape !== "flat-array") {
      const output = {
        format: "apple-music-library-export",
        version: payload.version || 2,
        exportedAt: payload.exportedAt,
        storefront: payload.storefront || "jp",
        counts: {},
      };
      for (const cat of selectedCategories) {
        const items = (groupedByCategory[cat] || []).map((r) => projectRecord(r, "full"));
        output[cat] = items;
        output.counts[cat] = items.length;
      }
      if (selectedCategories.includes("playlists")) {
        output.counts.playlistTracks = (output.playlists || []).reduce(
          (sum, pl) => sum + (Array.isArray(pl.tracks) ? pl.tracks.length : 0),
          0
        );
      }
      return `${JSON.stringify(output, null, 2)}\n`;
    }

    if (arrayShape === "flat-array") {
      const flat = [];
      for (const cat of selectedCategories) {
        for (const rec of groupedByCategory[cat] || []) {
          flat.push(projectRecord(rec, extractMode));
        }
      }
      return `${JSON.stringify(flat, null, 2)}\n`;
    }

    const byCat = {};
    for (const cat of selectedCategories) {
      byCat[cat] = (groupedByCategory[cat] || []).map((rec) => projectRecord(rec, extractMode));
    }
    return `${JSON.stringify(byCat, null, 2)}\n`;
  };

  const formatJsonl = (groupedByCategory, selectedCategories, extractMode) => {
    const lines = [];
    for (const cat of selectedCategories) {
      for (const rec of groupedByCategory[cat] || []) {
        const projected = projectRecord(rec, extractMode);
        lines.push(JSON.stringify(projected));
      }
    }
    return `${lines.join("\n")}\n`;
  };

  const buildSingleContent = (payload, groupedByCategory, selectedCategories, options) => {
    const allRecords = selectedCategories.flatMap((cat) => groupedByCategory[cat] || []);
    switch (options.format) {
      case "json":
        return formatJson(payload, groupedByCategory, selectedCategories, options);
      case "jsonl":
        return formatJsonl(groupedByCategory, selectedCategories, options.extractMode);
      case "txt":
        return formatTxt(allRecords, options.extractMode);
      case "csv":
        return formatDelimited(allRecords, options.extractMode, ",", true);
      case "tsv":
        return formatDelimited(allRecords, options.extractMode, "\t", false);
      case "markdown":
        return formatMarkdown(groupedByCategory, options.extractMode, {
          exportedAt: payload.exportedAt,
          storefront: payload.storefront || "jp",
        });
      case "m3u8":
        return formatM3u8(allRecords);
      default:
        throw new Error(`Unsupported format: ${options.format}`);
    }
  };

  const buildExportArtifacts = (payload, rawOptions = {}) => {
    const options = {
      categories: CATEGORY_ORDER,
      extractMode: "full",
      format: "json",
      splitMode: "single",
      arrayShape: "structured",
      dedupe: true,
      fallbackUrl: true,
      ...rawOptions,
    };

    const selectedCategories = CATEGORY_ORDER.filter((cat) =>
      (options.categories || CATEGORY_ORDER).includes(cat)
    );
    if (!selectedCategories.length) {
      throw new Error("出力するカテゴリを1つ以上選択してください。");
    }

    const fmt = FORMAT_META[options.format] || FORMAT_META.json;
    const stamp = timestampSlug(payload.exportedAt);
    const modeSuffix = options.extractMode === "full" ? "" : `-${options.extractMode}`;

    const groupedByCategory = {};
    const itemCounts = {};
    for (const cat of selectedCategories) {
      const records = extractCategoryRecords(payload, cat, options);
      groupedByCategory[cat] = records;
      itemCounts[cat] = records.length;
    }

    const files = [];

    if (options.splitMode === "by-playlist" && selectedCategories.includes("playlists")) {
      const playlists = payload.playlists || [];
      const storefront = payload.storefront || "jp";
      for (const playlist of playlists) {
        const trackRecords = (playlist.tracks || []).map((track) =>
          normalizeItemRecord(track, "playlistTracks", storefront, options)
        );
        const filteredTracks =
          options.extractMode === "urls"
            ? trackRecords.filter((r) => Boolean(r.catalogUrl))
            : options.extractMode === "ids"
              ? trackRecords.filter((r) => Boolean(r.catalogId))
              : trackRecords;

        let content;
        if (options.format === "m3u8") {
          content = formatM3u8(filteredTracks, playlist.name || "Playlist");
        } else {
          const singleGroup = { songs: filteredTracks };
          const pseudoPayload = {
            ...payload,
            songs: filteredTracks.map((r) => r.raw),
          };
          content = buildSingleContent(pseudoPayload, singleGroup, ["songs"], {
            ...options,
            arrayShape: options.format === "json" ? "flat-array" : options.arrayShape,
          });
        }

        files.push({
          fileName: `playlist-${sanitizeFilename(playlist.name)}${modeSuffix}.${fmt.ext}`,
          mimeType: fmt.mime,
          content,
          count: filteredTracks.length,
          category: "playlists",
        });
      }
      if (!files.length) {
        throw new Error("分割出力できるプレイリストがありませんでした。");
      }
    } else if (options.splitMode === "by-category") {
      for (const cat of selectedCategories) {
        const singleGroup = { [cat]: groupedByCategory[cat] };
        const content = buildSingleContent(payload, singleGroup, [cat], options);
        files.push({
          fileName: `apple-music-${cat}${modeSuffix}-${stamp}.${fmt.ext}`,
          mimeType: fmt.mime,
          content,
          count: groupedByCategory[cat].length,
          category: cat,
        });
      }
    } else {
      const scopeTag =
        selectedCategories.length === 1
          ? selectedCategories[0]
          : selectedCategories.length === CATEGORY_ORDER.length
            ? "library"
            : selectedCategories.join("-");
      const content = buildSingleContent(payload, groupedByCategory, selectedCategories, options);
      const totalCount = selectedCategories.reduce((sum, cat) => sum + itemCounts[cat], 0);
      files.push({
        fileName: `apple-music-${scopeTag}${modeSuffix}-${stamp}.${fmt.ext}`,
        mimeType: fmt.mime,
        content,
        count: totalCount,
        category: scopeTag,
      });
    }

    return {
      files,
      counts: itemCounts,
      totalItems: selectedCategories.reduce((sum, cat) => sum + itemCounts[cat], 0),
    };
  };

  // Parse Apple Music URLs into catalog references for flexible import
  const parseAppleMusicUrl = (rawUrl) => {
    try {
      const url = new URL(rawUrl.trim());
      if (!url.hostname.endsWith("music.apple.com")) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      const songQueryId = url.searchParams.get("i");
      if (songQueryId && /^\d+$/.test(songQueryId)) {
        return { category: "songs", catalogId: songQueryId, catalogUrl: url.href };
      }
      // /{storefront}/{type}/{slug?}/{id}
      const typeIndex = parts.findIndex((p) =>
        ["song", "album", "music-video", "playlist", "artist"].includes(p)
      );
      if (typeIndex === -1) return null;
      const type = parts[typeIndex];
      const id = parts[parts.length - 1];
      if (!id || id === type) return null;

      if (type === "song") return { category: "songs", catalogId: id, catalogUrl: url.href };
      if (type === "album") return { category: "albums", catalogId: id, catalogUrl: url.href };
      if (type === "music-video") {
        return { category: "musicVideos", catalogId: id, catalogUrl: url.href };
      }
      if (type === "playlist") {
        return {
          category: "playlists",
          catalogId: id,
          catalogUrl: url.href,
          hasCatalog: true,
          canEdit: false,
          name: decodeURIComponent(parts[typeIndex + 1] || id),
          tracks: [],
        };
      }
      if (type === "artist") {
        return { category: "artists", catalogId: id, catalogUrl: url.href };
      }
      return null;
    } catch (_) {
      return null;
    }
  };

  const buildPayloadFromItems = (items, sourceKind) => {
    const payload = {
      format: "apple-music-library-export",
      version: 2,
      exportedAt: new Date().toISOString(),
      sourceKind,
      artists: [],
      albums: [],
      songs: [],
      musicVideos: [],
      playlists: [],
    };
    const seen = new Set();
    for (const item of items) {
      if (!item?.category || !item?.catalogId) continue;
      const key = `${item.category}:${item.catalogId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (Array.isArray(payload[item.category])) {
        payload[item.category].push(item);
      }
    }
    payload.counts = {
      artists: payload.artists.length,
      albums: payload.albums.length,
      songs: payload.songs.length,
      musicVideos: payload.musicVideos.length,
      playlists: payload.playlists.length,
    };
    return payload;
  };

  const parseImportText = (text) => {
    const trimmed = String(text || "").trim();
    if (!trimmed) {
      throw new Error("入力が空です。JSON または Apple Music URL リストを指定してください。");
    }

    // Try JSON first
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && !Array.isArray(parsed) && parsed.format === "apple-music-library-export") {
          return { payload: parsed, sourceKind: "library-export-json" };
        }
        if (Array.isArray(parsed)) {
          const extracted = [];
          for (const entry of parsed) {
            if (typeof entry === "string") {
              const ref = parseAppleMusicUrl(entry);
              if (ref) extracted.push(ref);
            } else if (entry && typeof entry === "object") {
              if (entry.catalogUrl) {
                const ref = parseAppleMusicUrl(entry.catalogUrl);
                if (ref) {
                  extracted.push({ ...entry, ...ref });
                  continue;
                }
              }
              if (entry.catalogId && entry.category && CATEGORY_META[entry.category]) {
                extracted.push(entry);
              }
            }
          }
          if (extracted.length) {
            return {
              payload: buildPayloadFromItems(extracted, "json-array"),
              sourceKind: "json-array",
            };
          }
        }
        if (parsed && typeof parsed === "object") {
          const extracted = [];
          for (const cat of CATEGORY_ORDER) {
            if (!Array.isArray(parsed[cat])) continue;
            for (const entry of parsed[cat]) {
              if (typeof entry === "string") {
                const ref = parseAppleMusicUrl(entry);
                extracted.push(ref || { category: cat, catalogId: entry });
              } else if (entry && typeof entry === "object" && entry.catalogId) {
                extracted.push({ ...entry, category: cat });
              }
            }
          }
          if (extracted.length) {
            return {
              payload: buildPayloadFromItems(extracted, "category-json"),
              sourceKind: "category-json",
            };
          }
        }
      } catch (_) {
        // Fall through to URL extraction
      }
    }

    // Extract any Apple Music URLs from TXT / CSV / Markdown / JSONL
    const urls = trimmed.match(/https?:\/\/music\.apple\.com\/[^\s"'<>)\],]+/g) || [];
    const parsedRefs = urls.map(parseAppleMusicUrl).filter(Boolean);
    if (parsedRefs.length) {
      return {
        payload: buildPayloadFromItems(parsedRefs, "url-list"),
        sourceKind: "url-list",
      };
    }

    throw new Error(
      "対応形式として読み込めませんでした。Export JSON、URL配列 JSON、または music.apple.com の URL リストを指定してください。"
    );
  };

  const api = {
    CATEGORY_META,
    CATEGORY_ORDER,
    FORMAT_META,
    resolveCatalogUrl,
    buildExportArtifacts,
    parseAppleMusicUrl,
    parseImportText,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    window.AppleMusicExporters = api;
  }
})();
