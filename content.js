(function() {
  'use strict';

  // Remove any old listener from a previous injection
  if (window.__rodgescriptListener) {
    try { chrome.runtime.onMessage.removeListener(window.__rodgescriptListener); } catch(e) {}
  }
  if (window.__rodgescriptFlushInterval) {
    try { clearInterval(window.__rodgescriptFlushInterval); } catch(e) {}
    window.__rodgescriptFlushInterval = null;
  }

  let isRecording = false;
  let pageActions = [];
  let lastFlushedIdx = 0;
  let scrollTimer = null;
  let flushInterval = null;

  function buildSelector(el) {
    if (!el || el === document.body || el === document.documentElement) return { strategy: 'css', value: 'body' };
    if (el.id && el.id.trim() !== '') return { strategy: 'id', value: el.id.trim() };
    const name = el.getAttribute('name');
    if (name) return { strategy: 'css', value: el.tagName.toLowerCase() + '[name="' + name + '"]' };
    const testId = el.getAttribute('data-testid');
    if (testId) return { strategy: 'css', value: '[data-testid="' + testId + '"]' };
    const dataId = el.getAttribute('data-id');
    if (dataId) return { strategy: 'css', value: '[data-id="' + dataId + '"]' };
    if (el.className && typeof el.className === 'string' && el.className.trim() !== '') {
      const classes = el.className.trim().split(/\s+/);
      if (classes.length > 0 && classes[0] !== '') {
        const sel = el.tagName.toLowerCase() + '.' + classes.join('.');
        try { if (document.querySelectorAll(sel).length === 1) return { strategy: 'css', value: sel }; } catch(e) {}
      }
    }
    return { strategy: 'xpath', value: buildDynamicXPath(el) };
  }

  function buildDynamicXPath(el) {
    const tag = el.tagName.toLowerCase();
    const attrs = ['placeholder', 'aria-label', 'title', 'type', 'role', 'name', 'value', 'alt'];
    for (const attr of attrs) {
      const val = el.getAttribute(attr);
      if (val && val.trim() !== '') return '//' + tag + '[@' + attr + '="' + val.trim() + '"]';
    }
    const text = (el.textContent || '').trim();
    if (text && text.length > 0 && text.length < 50) return '//' + tag + '[normalize-space(text())="' + text + '"]';
    return buildAncestorXPath(el);
  }

  function buildAncestorXPath(el) {
    if (!el || el === document.body) return '//body';
    if (el === document.documentElement) return '/html';
    const parent = buildAncestorXPath(el.parentElement);
    const tag = el.tagName.toLowerCase();
    if (el.id) return parent + '/' + tag + '[@id="' + el.id + '"]';
    const siblings = el.parentElement ? Array.from(el.parentElement.children).filter(c => c.tagName === el.tagName) : [];
    if (siblings.length > 1) return parent + '/' + tag + '[' + (siblings.indexOf(el) + 1) + ']';
    return parent + '/' + tag;
  }

  function getElementInfo(el) {
    if (!el) return {};
    return {
      tagName: el.tagName ? el.tagName.toLowerCase() : '',
      id: el.id || '',
      name: el.getAttribute('name') || '',
      type: el.getAttribute('type') || '',
      text: (el.textContent || '').trim().substring(0, 100),
      classes: el.className && typeof el.className === 'string' ? el.className.trim() : '',
      placeholder: el.getAttribute('placeholder') || '',
      ariaLabel: el.getAttribute('aria-label') || ''
    };
  }

  function onClickHandler(e) {
    if (!isRecording) return;
    const el = e.target;
    const info = getElementInfo(el);
    pageActions.push({ type: 'click', timestamp: Date.now(), url: window.location.href, selector: buildSelector(el), tagName: info.tagName, text: info.text, id: info.id, elementInfo: info });
  }

  function onInputHandler(e) {
    if (!isRecording) return;
    const el = e.target;
    if (!el || !el.tagName) return;
    const tag = el.tagName.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea') return;
    const inputType = (el.getAttribute('type') || 'text').toLowerCase();
    if (['submit','button','reset','checkbox','radio','file'].includes(inputType)) return;
    const selector = buildSelector(el);
    const last = pageActions[pageActions.length - 1];
    if (last && last.type === 'input' && last.selector.strategy === selector.strategy && last.selector.value === selector.value) {
      last.value = el.value; last.timestamp = Date.now(); return;
    }
    pageActions.push({ type: 'input', timestamp: Date.now(), url: window.location.href, selector, value: el.value, tagName: tag, elementInfo: getElementInfo(el) });
  }

  function onChangeHandler(e) {
    if (!isRecording) return;
    const el = e.target;
    if (!el || !el.tagName) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'select') {
      const opt = el.options ? el.options[el.selectedIndex] : null;
      pageActions.push({ type: 'select', timestamp: Date.now(), url: window.location.href, selector: buildSelector(el), value: el.value, text: opt ? opt.text : el.value, tagName: 'select', elementInfo: getElementInfo(el) });
    } else if (tag === 'input') {
      const t = (el.getAttribute('type') || '').toLowerCase();
      if (t === 'checkbox' || t === 'radio') {
        const info = getElementInfo(el);
        pageActions.push({ type: 'click', timestamp: Date.now(), url: window.location.href, selector: buildSelector(el), value: el.checked ? 'checked' : 'unchecked', tagName: info.tagName, text: info.text, elementInfo: info });
      }
    }
  }

  function onSubmitHandler(e) {
    if (!isRecording) return;
    const el = e.target;
    pageActions.push({ type: 'submit', timestamp: Date.now(), url: window.location.href, selector: buildSelector(el), tagName: getElementInfo(el).tagName, elementInfo: getElementInfo(el) });
  }

  function onScrollHandler() {
    if (!isRecording) return;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function() {
      pageActions.push({ type: 'scroll', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, scrollX: Math.round(window.scrollX), scrollY: Math.round(window.scrollY) });
    }, 500);
  }

  function onKeydownHandler(e) {
    if (!isRecording) return;
    const hasModifier = e.ctrlKey || e.altKey || e.metaKey;
    const isFunctionKey = e.key && e.key.startsWith('F') && e.key.length <= 3;
    const isSpecialKey = ['Enter','Tab','Escape','Delete','Backspace','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key);
    if (!hasModifier && !isFunctionKey && !isSpecialKey) return;
    pageActions.push({ type: 'keydown', timestamp: Date.now(), url: window.location.href, selector: buildSelector(e.target), key: e.key, code: e.code, modifiers: { ctrl: e.ctrlKey||false, alt: e.altKey||false, shift: e.shiftKey||false, meta: e.metaKey||false } });
  }

  let originalAlert = null, originalConfirm = null, originalPrompt = null;

  function patchAlerts() {
    originalAlert = window.alert; originalConfirm = window.confirm; originalPrompt = window.prompt;
    window.alert = function(msg) {
      if (isRecording) pageActions.push({ type: 'alert', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, alertType: 'alert', alertText: String(msg||'') });
      return originalAlert.apply(window, arguments);
    };
    window.confirm = function(msg) {
      const result = originalConfirm.apply(window, arguments);
      if (isRecording) pageActions.push({ type: 'alert', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, alertType: 'confirm', alertText: String(msg||''), alertResult: result });
      return result;
    };
    window.prompt = function(msg) {
      const result = originalPrompt.apply(window, arguments);
      if (isRecording) pageActions.push({ type: 'alert', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, alertType: 'prompt', alertText: String(msg||''), alertValue: result||'' });
      return result;
    };
  }

  function unpatchAlerts() {
    if (originalAlert) window.alert = originalAlert;
    if (originalConfirm) window.confirm = originalConfirm;
    if (originalPrompt) window.prompt = originalPrompt;
    originalAlert = null; originalConfirm = null; originalPrompt = null;
  }

  function attachListeners() {
    document.addEventListener('click', onClickHandler, true);
    document.addEventListener('input', onInputHandler, true);
    document.addEventListener('change', onChangeHandler, true);
    document.addEventListener('submit', onSubmitHandler, true);
    window.addEventListener('scroll', onScrollHandler, { passive: true });
    document.addEventListener('keydown', onKeydownHandler, true);
    patchAlerts();
  }

  function detachListeners() {
    document.removeEventListener('click', onClickHandler, true);
    document.removeEventListener('input', onInputHandler, true);
    document.removeEventListener('change', onChangeHandler, true);
    document.removeEventListener('submit', onSubmitHandler, true);
    window.removeEventListener('scroll', onScrollHandler);
    document.removeEventListener('keydown', onKeydownHandler, true);
    unpatchAlerts();
    if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = null; }
  }

  // Periodically flush new actions to background so the count stays live
  function startPeriodicFlush() {
    if (flushInterval) clearInterval(flushInterval);
    flushInterval = setInterval(function() {
      if (!isRecording) return;
      const newActions = pageActions.slice(lastFlushedIdx);
      if (newActions.length === 0) return;
      lastFlushedIdx = pageActions.length;
      chrome.runtime.sendMessage({ type: 'BG_APPEND_ACTIONS', actions: newActions }, function() {
        if (chrome.runtime.lastError) { /* ignore */ }
      });
    }, 1500);
    window.__rodgescriptFlushInterval = flushInterval;
  }

  function stopPeriodicFlush() {
    if (flushInterval) { clearInterval(flushInterval); flushInterval = null; }
    window.__rodgescriptFlushInterval = null;
  }

  // Before page unloads, flush remaining unflushed actions synchronously
  window.addEventListener('beforeunload', function() {
    if (!isRecording) return;
    stopPeriodicFlush();
    const remaining = pageActions.slice(lastFlushedIdx);
    if (remaining.length > 0) {
      chrome.runtime.sendMessage({ type: 'BG_APPEND_ACTIONS', actions: remaining }, function() {
        if (chrome.runtime.lastError) { /* ignore */ }
      });
    }
    pageActions = [];
    lastFlushedIdx = 0;
  });

  function startRecording() {
    isRecording = true;
    pageActions = [];
    lastFlushedIdx = 0;
    pageActions.push({ type: 'navigate', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, navigationType: 'initial' });
    attachListeners();
    startPeriodicFlush();
  }

  function resumeRecording() {
    isRecording = true;
    pageActions = [];
    lastFlushedIdx = 0;
    pageActions.push({ type: 'navigate', timestamp: Date.now(), url: window.location.href, selector: { strategy: 'css', value: 'body' }, navigationType: 'pageload' });
    attachListeners();
    startPeriodicFlush();
  }

  function messageListener(message, sender, sendResponse) {
    if (message.type === 'PING') {
      sendResponse({ alive: true });
    } else if (message.type === 'START_RECORDING') {
      startRecording();
      sendResponse({ success: true, started: true });
    } else if (message.type === 'RESUME_RECORDING') {
      resumeRecording();
      sendResponse({ success: true, resumed: true });
    } else if (message.type === 'STOP_RECORDING') {
      stopPeriodicFlush();
      // Only send actions that haven't been flushed yet
      const remaining = pageActions.slice(lastFlushedIdx);
      isRecording = false;
      detachListeners();
      pageActions = [];
      lastFlushedIdx = 0;
      sendResponse({ success: true, currentActions: remaining });
    } else if (message.type === 'GET_STATUS') {
      sendResponse({ success: true, pageActionCount: pageActions.length, isRecording: isRecording });
    }
    return true;
  }

  window.__rodgescriptListener = messageListener;
  chrome.runtime.onMessage.addListener(messageListener);
  window.__rodgescriptReady = true;

})();