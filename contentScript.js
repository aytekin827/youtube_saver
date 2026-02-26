const BUTTON_ID = "ytdl-download-button";
const MODAL_ID = "ytdl-download-modal";

const svgIcon = `
<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
  <path fill="currentColor" d="M12 3a1 1 0 0 1 1 1v9.17l2.59-2.58a1 1 0 0 1 1.41 1.42l-4.3 4.29a1 1 0 0 1-1.4 0l-4.3-4.29a1 1 0 1 1 1.41-1.42L11 13.17V4a1 1 0 0 1 1-1zm-7 16a1 1 0 0 1 1-1h12a1 1 0 1 1 0 2H6a1 1 0 0 1-1-1z"/>
</svg>`;

let lastUrl = location.href;
let observer = null;

function isWatchPage() {
  return location.pathname === "/watch";
}

function isShortsPage() {
  return location.pathname.startsWith("/shorts/");
}

function getVideoId() {
  if (isWatchPage()) {
    return new URLSearchParams(location.search).get("v");
  }
  if (isShortsPage()) {
    const parts = location.pathname.split("/");
    return parts[2] || null;
  }
  return null;
}

function getPlayerResponse() {
  if (window.ytInitialPlayerResponse) return window.ytInitialPlayerResponse;

  const player = document.querySelector("ytd-player");
  if (player) {
    const response = player.getAttribute("player-response");
    if (response) {
      try {
        return JSON.parse(response);
      } catch {
        return null;
      }
    }
  }

  const moviePlayer = document.getElementById("movie_player");
  if (moviePlayer && typeof moviePlayer.getPlayerResponse === "function") {
    try {
      return moviePlayer.getPlayerResponse();
    } catch {
      return null;
    }
  }

  return null;
}

function getTitle() {
  const metaTitle = document.querySelector("meta[name='title']")?.getAttribute("content");
  if (metaTitle) return metaTitle;
  const h1 = document.querySelector("h1.ytd-video-primary-info-renderer, h1.title");
  if (h1) return h1.textContent?.trim() || "youtube-video";
  return "youtube-video";
}

function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
}

function parseCipher(cipher) {
  const params = new URLSearchParams(cipher);
  const url = params.get("url");
  const s = params.get("s");
  const sp = params.get("sp") || "signature";
  return { url, s, sp };
}

function buildFormatList(playerResponse) {
  const streamingData = playerResponse?.streamingData;
  if (!streamingData) return [];

  const formats = [
    ...(streamingData.formats || []),
    ...(streamingData.adaptiveFormats || [])
  ];

  return formats
    .map((format) => {
      const mime = format.mimeType?.split(";")[0] || "";
      const isAudioOnly = mime.startsWith("audio/");
      const isVideoOnly = mime.startsWith("video/") && !format.audioQuality;
      const hasDirectUrl = !!format.url;

      let url = format.url || null;
      let needsSignature = false;

      if (!url && format.signatureCipher) {
        const cipher = parseCipher(format.signatureCipher);
        if (cipher.url) {
          needsSignature = true;
          url = cipher.url;
        }
      }

      return {
        itag: format.itag,
        url,
        needsSignature,
        qualityLabel: format.qualityLabel || (isAudioOnly ? "audio" : "unknown"),
        mime,
        isAudioOnly,
        isVideoOnly,
        bitrate: format.bitrate,
        contentLength: format.contentLength
      };
    })
    .filter((item) => !item.isAudioOnly)
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
}

function formatSize(contentLength) {
  if (!contentLength) return "";
  const bytes = Number(contentLength);
  if (!Number.isFinite(bytes)) return "";
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`;
  return `${mb.toFixed(1)} MB`;
}

function removeButton() {
  document.getElementById(BUTTON_ID)?.remove();
}

function removeModal() {
  document.getElementById(MODAL_ID)?.remove();
}

function ensureButton() {
  if (!getVideoId()) {
    removeButton();
    return;
  }

  if (document.getElementById(BUTTON_ID)) return;

  const target = findButtonHost();
  if (!target) return;

  const button = document.createElement("button");
  button.id = BUTTON_ID;
  button.type = "button";
  button.setAttribute("aria-label", "Download video");
  button.innerHTML = svgIcon;
  button.addEventListener("click", () => openModal());

  if (getComputedStyle(target).position === "static") {
    target.style.position = "relative";
  }

  target.appendChild(button);
}

function findButtonHost() {
  if (isWatchPage()) {
    return document.getElementById("movie_player") || document.querySelector("#player-container");
  }
  if (isShortsPage()) {
    return document.querySelector("ytd-reel-video-renderer[is-active] #player")
      || document.querySelector("ytd-reel-video-renderer[is-active]")
      || document.querySelector("ytd-reel-video-renderer");
  }
  return null;
}

function openModal() {
  removeModal();
  const playerResponse = getPlayerResponse();
  const formats = buildFormatList(playerResponse);

  const modal = document.createElement("div");
  modal.id = MODAL_ID;

  const card = document.createElement("div");
  card.className = "ytdl-card";

  const title = document.createElement("h3");
  title.textContent = "다운로드 옵션 선택";

  const sub = document.createElement("p");
  sub.className = "ytdl-sub";
  sub.textContent = formats.length
    ? "직접 다운로드 가능한 화질만 표시됩니다. (고화질은 추후 지원 예정)"
    : "다운로드 가능한 화질을 찾지 못했습니다. 잠시 후 다시 시도하세요.";

  const list = document.createElement("div");
  list.className = "ytdl-list";

  formats.forEach((item) => {
    const row = document.createElement("div");
    row.className = "ytdl-item";

    const label = document.createElement("div");
    const quality = item.qualityLabel || "unknown";
    const detail = [quality, item.mime?.replace("video/", ""), formatSize(item.contentLength)]
      .filter(Boolean)
      .join(" · ");
    label.innerHTML = `<div>${detail}</div><div class="ytdl-muted">${item.isVideoOnly ? "video-only" : "video+audio"}</div>`;

    const action = document.createElement("div");
    action.className = "ytdl-muted";

    if (!item.url || item.needsSignature) {
      action.textContent = "지원 예정";
      row.style.opacity = "0.5";
      row.style.cursor = "not-allowed";
    } else {
      action.textContent = "다운로드";
      row.addEventListener("click", () => handleDownload(item));
    }

    row.appendChild(label);
    row.appendChild(action);
    list.appendChild(row);
  });

  const actions = document.createElement("div");
  actions.className = "ytdl-actions";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "닫기";
  closeBtn.addEventListener("click", removeModal);

  const refreshBtn = document.createElement("button");
  refreshBtn.type = "button";
  refreshBtn.className = "primary";
  refreshBtn.textContent = "새로고침";
  refreshBtn.addEventListener("click", () => {
    removeModal();
    openModal();
  });

  actions.appendChild(closeBtn);
  actions.appendChild(refreshBtn);

  card.appendChild(title);
  card.appendChild(sub);
  card.appendChild(list);
  card.appendChild(actions);

  modal.appendChild(card);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) removeModal();
  });

  document.body.appendChild(modal);
}

function handleDownload(item) {
  if (!item.url) return;
  const title = sanitizeFilename(getTitle());
  const quality = item.qualityLabel || "video";
  const ext = item.mime?.includes("webm") ? "webm" : "mp4";
  const filename = `${title}-${quality}.${ext}`;

  chrome.runtime.sendMessage(
    {
      type: "YTDL_DOWNLOAD",
      url: item.url,
      filename
    },
    (response) => {
      if (!response?.ok) {
        alert(`다운로드 실패: ${response?.error || "알 수 없는 오류"}`);
      } else {
        removeModal();
      }
    }
  );
}

function scanAndAttach() {
  ensureButton();
}

function watchUrlChanges() {
  if (observer) observer.disconnect();

  observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      removeButton();
      removeModal();
      setTimeout(scanAndAttach, 500);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

function bootstrap() {
  scanAndAttach();
  watchUrlChanges();
}

bootstrap();
