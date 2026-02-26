// content.js
console.log("[YTDL] Content script loaded");

// Function to find the video streams in the page's initial player response
function getVideoStreams() {
    console.log("[YTDL] Attempting to extract video streams...");
    try {
        const scripts = document.getElementsByTagName('script');
        let playerResponse = null;

        for (let script of scripts) {
            const text = script.textContent;
            if (text.includes('var ytInitialPlayerResponse = ')) {
                const startIndex = text.indexOf('var ytInitialPlayerResponse = ') + 'var ytInitialPlayerResponse = '.length;
                const endIndex = text.indexOf('};', startIndex) + 1;
                const jsonStr = text.substring(startIndex, endIndex);
                playerResponse = JSON.parse(jsonStr);
                console.log("[YTDL] Found playerResponse in script tag");
                break;
            }
        }

        if (!playerResponse && window.ytInitialPlayerResponse) {
            playerResponse = window.ytInitialPlayerResponse;
            console.log("[YTDL] Using window.ytInitialPlayerResponse");
        }

        if (playerResponse && playerResponse.streamingData) {
            const formats = playerResponse.streamingData.formats || [];
            console.log(`[YTDL] Extracted ${formats.length} formats`);
            return formats;
        }
    } catch (e) {
        console.error("[YTDL] Error extracting video streams:", e);
    }
    return [];
}

function formatBytes(bytes, decimals = 2) {
    if (!+bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

// UI Injection logic for standard videos
function injectVideoDownloadButton() {
    if (document.querySelector('#ytdl-video-btn')) return;

    const candidates = [
        '#top-level-buttons-computed',
        '#actions-inner #menu ytd-menu-renderer #top-level-buttons-computed',
        'ytd-watch-metadata #top-level-buttons-computed',
        'ytd-menu-renderer.ytd-watch-metadata',
        '#actions ytd-menu-renderer'
    ];

    let actionsContainer = null;
    for (const selector of candidates) {
        actionsContainer = document.querySelector(selector);
        if (actionsContainer) {
            console.log(`[YTDL] Found actions container with selector: ${selector}`);
            break;
        }
    }

    if (!actionsContainer) {
        const shareBtn = document.querySelector('ytd-button-renderer[identifier="share-button"]') ||
            document.querySelector('button[aria-label="공유"]') ||
            document.querySelector('button[aria-label="Share"]');
        if (shareBtn) {
            actionsContainer = shareBtn.parentElement;
            console.log("[YTDL] Found Share button parent as container");
        }
    }

    if (!actionsContainer) return;

    const btnContainer = document.createElement('div');
    btnContainer.className = 'ytdl-btn-container ytdl-element';
    btnContainer.id = 'ytdl-video-btn';

    const btn = document.createElement('button');
    btn.className = 'ytdl-download-btn';
    btn.style.marginLeft = "8px";
    btn.innerHTML = `
    <svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:white;margin-right:6px;"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
    Download
  `;

    const dropdown = document.createElement('div');
    dropdown.className = 'ytdl-dropdown';

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isShowing = dropdown.classList.contains('show');
        document.querySelectorAll('.ytdl-dropdown').forEach(d => d.classList.remove('show'));

        if (!isShowing) {
            dropdown.innerHTML = '<div class="ytdl-dropdown-item">Loading...</div>';
            dropdown.classList.add('show');

            const streams = getVideoStreams();
            if (streams.length === 0) {
                dropdown.innerHTML = '<div class="ytdl-dropdown-item">No formats found (Try refreshing)</div>';
            } else {
                dropdown.innerHTML = '';
                streams.forEach(stream => {
                    const item = document.createElement('div');
                    item.className = 'ytdl-dropdown-item';
                    let qualityLabel = stream.qualityLabel || stream.quality;
                    let sizeLabel = stream.contentLength ? formatBytes(stream.contentLength) : '';
                    item.innerHTML = `
            <span class="ytdl-quality-label">${qualityLabel}</span>
            <span class="ytdl-quality-size">${sizeLabel}</span>
          `;
                    item.addEventListener('click', (e) => {
                        e.stopPropagation();
                        dropdown.classList.remove('show');
                        const title = document.title.replace(' - YouTube', '').replace(/[\\/:*?"<>|]/g, '');
                        const filename = `${title} - ${qualityLabel}.mp4`;

                        // Check for encrypted youtube URLs to prevent 403 or undefined url crash
                        if (!stream.url) {
                            const userWantsFallback = confirm(
                                "⚠️ 암호화가 강력한 영상입니다.\n\n" +
                                "확장 프로그램 단독으로 다운로드가 불가하여, 고품질 유튜브 다운로더 웹사이트 창을 새로 열어드릴까요?"
                            );

                            if (userWantsFallback) {
                                // ssyoutube(SaveFrom.net) or similar fallback downloader
                                const currentUrl = window.location.href;
                                window.open('https://ssyoutube.com/watch?v=' + new URLSearchParams(window.location.search).get('v'), '_blank');
                            }
                            return;
                        }

                        chrome.runtime.sendMessage(
                            { action: 'download_video', url: stream.url, filename: filename },
                            (response) => {
                                if (chrome.runtime.lastError) {
                                    console.error("[YTDL] Message error:", chrome.runtime.lastError);
                                    alert("❌ 확장 프로그램 백그라운드 스크립트 오류입니다. 새로고침 후 시도해주세요.");
                                } else if (response && !response.success) {
                                    console.error("[YTDL] Background error:", response.error);
                                    alert("❌ 다운로드 실패! 유튜브 서버에서 접근을 차단했습니다(403). 암호화된 영상일 확률이 높습니다.");
                                } else {
                                    console.log("[YTDL] Download initiated successfully", response);
                                }
                            }
                        );
                    });
                    dropdown.appendChild(item);
                });
            }
        }
    });

    document.addEventListener('click', () => dropdown.classList.remove('show'));

    btnContainer.appendChild(btn);
    btnContainer.appendChild(dropdown);

    if (actionsContainer.firstChild) {
        actionsContainer.insertBefore(btnContainer, actionsContainer.firstChild);
    } else {
        actionsContainer.appendChild(btnContainer);
    }
}

function injectShortsDownloadButton() {
    const activeShort = document.querySelector('ytd-reel-video-renderer[is-active]') ||
        document.querySelector('ytd-reel-video-renderer');
    if (!activeShort) return;

    const actionsContainer = activeShort.querySelector('#actions');
    if (!actionsContainer) return;
    if (actionsContainer.querySelector('.ytdl-shorts-btn-container')) return;

    console.log("[YTDL] Injecting button into Shorts");

    const btnContainer = document.createElement('div');
    btnContainer.className = 'ytdl-shorts-btn-container ytdl-element';

    const btn = document.createElement('button');
    btn.className = 'ytdl-shorts-btn';
    btn.title = 'Download Short';
    btn.innerHTML = `
    <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
  `;

    btn.addEventListener('click', () => {
        const streams = getVideoStreams();
        if (streams.length > 0) {
            streams.sort((a, b) => (b.height || 0) - (a.height || 0));
            const stream = streams[0];
            const title = document.title.replace(' - YouTube', '').replace(/[\\/:*?"<>|]/g, '');
            const filename = `${title} - Short.mp4`;

            if (!stream.url) {
                const userWantsFallback = confirm(
                    "⚠️ 암호화가 강력한 쇼츠입니다.\n\n" +
                    "확장 프로그램 단독으로 다운로드가 불가하여, 고품질 유튜브 다운로더 웹사이트 창을 새로 열어드릴까요?"
                );
                if (userWantsFallback) {
                    const currentPath = window.location.pathname; // e.g. /shorts/ABCDEFG
                    const videoId = currentPath.split('/')[2];
                    window.open('https://ssyoutube.com/watch?v=' + videoId, '_blank');
                }
                return;
            }

            chrome.runtime.sendMessage(
                { action: 'download_video', url: stream.url, filename: filename },
                (response) => {
                    if (chrome.runtime.lastError) {
                        alert("❌ 팝업창 또는 백그라운드 스크립트 오류. 확장 프로그램을 새로고침해주세요.");
                    } else if (response && !response.success) {
                        alert("❌ 다운로드 실패! (403). 암호화된 쇼츠일 확률이 높습니다.");
                    }
                }
            );
        } else {
            alert("No download formats found. Try refreshing the page.");
        }
    });

    actionsContainer.appendChild(btnContainer);
    btnContainer.appendChild(btn);
}

let lastUrl = location.href;
const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
        lastUrl = location.href;
        console.log("[YTDL] URL Changed to:", lastUrl);
        // Force re-check on URL change
        setTimeout(() => {
            injectVideoDownloadButton();
            injectShortsDownloadButton();
        }, 1000);
    }

    if (window.location.pathname === '/watch') {
        injectVideoDownloadButton();
    } else if (window.location.pathname.startsWith('/shorts/')) {
        injectShortsDownloadButton();
    }
});

observer.observe(document.body, { childList: true, subtree: true });

console.log("[YTDL] Initial injection check");
injectVideoDownloadButton();
injectShortsDownloadButton();
