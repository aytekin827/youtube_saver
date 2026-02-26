chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "YTDL_DOWNLOAD" && message.url) {
    chrome.downloads.download(
      {
        url: message.url,
        filename: message.filename || "youtube-video.mp4",
        saveAs: true
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message })
          return
        }
        sendResponse({ ok: true, downloadId })
      }
    )
    return true
  }
})
