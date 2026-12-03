const newlyCreatedTabs = new Set();

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ enabled: true, muted: false }, (res) => {
    chrome.storage.local.set({ enabled: res.enabled, muted: res.muted });
  });
});

function notifyTab(tabId, event) {
  if (!tabId || tabId < 0) return;
  chrome.tabs.sendMessage(tabId, { type: "GWEN_TAB_EVENT", event }).catch(() => {});
}

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id) newlyCreatedTabs.add(tab.id);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete" && newlyCreatedTabs.has(tabId)) {
    newlyCreatedTabs.delete(tabId);
    notifyTab(tabId, "created");
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  newlyCreatedTabs.delete(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  notifyTab(tabId, "activated");
});
