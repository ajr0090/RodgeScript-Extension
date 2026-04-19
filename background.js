// RodgeScript Extension - Service Worker v1.0.4
// Manages persistent recording state across page navigations

let recordingState = {
  isRecording: false,
  tabId: null,
  allActions: []
};

// Re-inject content script and resume recording when a tab finishes loading
chrome.tabs.onUpdated.addListener(function(tabId, changeInfo, tab) {
  if (!recordingState.isRecording) return;
  if (tabId !== recordingState.tabId) return;
  if (changeInfo.status !== 'complete') return;
  const url = tab.url || '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;

  // Inject content script fresh into the new page
  chrome.scripting.executeScript(
    { target: { tabId: tabId }, files: ['content.js'] },
    function() {
      if (chrome.runtime.lastError) return;
      setTimeout(function() {
        chrome.tabs.sendMessage(tabId, { type: 'RESUME_RECORDING' }, function(r) {
          if (chrome.runtime.lastError) { /* ignore */ }
        });
      }, 150);
    }
  );
});

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  if (message.type === 'BG_START_RECORDING') {
    recordingState.isRecording = true;
    recordingState.tabId = message.tabId;
    recordingState.allActions = [];
    sendResponse({ success: true });
  }
  else if (message.type === 'BG_STOP_RECORDING') {
    recordingState.isRecording = false;
    const actions = recordingState.allActions.slice();
    recordingState.allActions = [];
    recordingState.tabId = null;
    sendResponse({ success: true, actions: actions });
  }
  else if (message.type === 'BG_APPEND_ACTIONS') {
    if (recordingState.isRecording) {
      recordingState.allActions = recordingState.allActions.concat(message.actions || []);
    }
    sendResponse({ success: true });
  }
  else if (message.type === 'BG_GET_STATUS') {
    sendResponse({
      isRecording: recordingState.isRecording,
      tabId: recordingState.tabId,
      actionCount: recordingState.allActions.length
    });
  }
  return true;
});
