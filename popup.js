(function() {
  'use strict';

  let generatedCode = '';
  let isRecording = false;
  let pollingInterval = null;
  let currentTabId = null;

  const btnRecord = document.getElementById('btnRecord');
  const btnStop = document.getElementById('btnStop');
  const btnDownload = document.getElementById('btnDownload');
  const statusEl = document.getElementById('status');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const downloadSection = document.getElementById('downloadSection');
  const previewEl = document.getElementById('preview');

  function setStatus(msg, type) {
    statusText.textContent = msg;
    statusEl.className = 'status' + (type ? ' ' + type : '');
    statusDot.className = 'dot' + (type ? ' ' + type : '');
  }

  function escapeJava(str) {
    if (!str) return '';
    return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
  }

  function selectorToJava(sel) {
    if (!sel) return 'By.cssSelector("body")';
    const v = escapeJava(sel.value);
    if (sel.strategy === 'id') return 'By.id("' + v + '")';
    if (sel.strategy === 'xpath') return 'By.xpath("' + v + '")';
    return 'By.cssSelector("' + v + '")';
  }

  function mapSpecialKey(key) {
    const map = { 'Enter':'ENTER','Tab':'TAB','Escape':'ESCAPE','Delete':'DELETE','Backspace':'BACK_SPACE','ArrowUp':'ARROW_UP','ArrowDown':'ARROW_DOWN','ArrowLeft':'ARROW_LEFT','ArrowRight':'ARROW_RIGHT','Home':'HOME','End':'END','PageUp':'PAGE_UP','PageDown':'PAGE_DOWN','F1':'F1','F2':'F2','F3':'F3','F4':'F4','F5':'F5','F6':'F6','F7':'F7','F8':'F8','F9':'F9','F10':'F10','F11':'F11','F12':'F12' };
    return map[key] || key.toUpperCase();
  }

  function actionToJava(action, idx) {
    const lines = [];
    const by = selectorToJava(action.selector);
    lines.push('        // Action ' + (idx+1) + ': ' + action.type + (action.text ? ' on "' + action.text.substring(0,40) + '"' : ''));
    switch(action.type) {
      case 'navigate':
        if (action.url) lines.push('        driver.get("' + escapeJava(action.url) + '");');
        break;
      case 'click':
        lines.push('        wait.until(ExpectedConditions.elementToBeClickable(' + by + ')).click();');
        break;
      case 'input':
        lines.push('        { WebElement el = wait.until(ExpectedConditions.elementToBeClickable(' + by + ')); el.clear(); el.sendKeys("' + escapeJava(action.value||'') + '"); }');
        break;
      case 'select':
        lines.push('        new Select(driver.findElement(' + by + ')).selectByVisibleText("' + escapeJava(action.text||action.value||'') + '");');
        break;
      case 'submit':
        lines.push('        driver.findElement(' + by + ').submit();');
        break;
      case 'scroll':
        lines.push('        ((JavascriptExecutor) driver).executeScript("window.scrollTo(' + (action.scrollX||0) + ', ' + (action.scrollY||0) + ');");');
        break;
      case 'keydown': {
        const key = action.key || '';
        const mods = action.modifiers || {};
        if (mods.ctrl || mods.alt || mods.shift || mods.meta) {
          const parts = [];
          if (mods.ctrl || mods.meta) parts.push('Keys.CONTROL');
          if (mods.alt) parts.push('Keys.ALT');
          if (mods.shift) parts.push('Keys.SHIFT');
          const keyChar = key.length === 1 ? '"' + escapeJava(key.toLowerCase()) + '"' : 'Keys.' + mapSpecialKey(key);
          lines.push('        { Actions kbActions = new Actions(driver);');
          parts.forEach(m => lines.push('          kbActions.keyDown(' + m + ');'));
          lines.push('          kbActions.sendKeys(' + keyChar + ');');
          [...parts].reverse().forEach(m => lines.push('          kbActions.keyUp(' + m + ');'));
          lines.push('          kbActions.perform(); }');
        } else {
          lines.push('        driver.findElement(' + by + ').sendKeys(Keys.' + mapSpecialKey(key) + ');');
        }
        break;
      }
      case 'alert': {
        const t = action.alertType || 'alert';
        if (t === 'prompt') lines.push('        { Alert a = driver.switchTo().alert(); a.sendKeys("' + escapeJava(action.alertValue||'') + '"); a.accept(); }');
        else if (t === 'confirm' && action.alertResult === false) lines.push('        driver.switchTo().alert().dismiss();');
        else lines.push('        driver.switchTo().alert().accept();');
        break;
      }
      default: lines.push('        // Unhandled: ' + action.type);
    }
    lines.push('        Thread.sleep(500);');
    lines.push('');
    return lines.join('\n');
  }

  function generateJavaCode(actions) {
    return [
      'import org.junit.jupiter.api.*;',
      'import org.openqa.selenium.*;',
      'import org.openqa.selenium.chrome.ChromeDriver;',
      'import org.openqa.selenium.support.ui.*;',
      'import org.openqa.selenium.interactions.Actions;',
      'import java.time.Duration;',
      '',
      '/** RodgeScript - Generated on: ' + new Date().toISOString() + ' | Actions: ' + actions.length + ' */',
      'public class RodgeScriptTest {',
      '    private WebDriver driver;',
      '    private WebDriverWait wait;',
      '',
      '    @BeforeEach',
      '    public void setUp() {',
      '        driver = new ChromeDriver();',
      '        driver.manage().window().maximize();',
      '        driver.manage().timeouts().implicitlyWait(Duration.ofSeconds(5));',
      '        wait = new WebDriverWait(driver, Duration.ofSeconds(10));',
      '    }',
      '',
      '    @AfterEach',
      '    public void tearDown() { if (driver != null) driver.quit(); }',
      '',
      '    @Test',
      '    public void recordedTest() throws InterruptedException {',
      actions.map((a,i) => actionToJava(a,i)).join(''),
      '    }',
      '}'
    ].join('\n');
  }

  // Poll background for total action count (includes all pages)
  function startPolling() {
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(function() {
      if (!isRecording) { clearInterval(pollingInterval); return; }
      chrome.runtime.sendMessage({ type: 'BG_GET_STATUS' }, function(r) {
        if (chrome.runtime.lastError || !r) return;
        setStatus('Recording... (' + r.actionCount + ' actions across all pages)', 'recording');
      });
    }, 1000);
  }

  function setRecordingUI(recording) {
    isRecording = recording;
    btnRecord.disabled = recording;
    btnStop.disabled = !recording;
    if (!recording) downloadSection.style.display = 'none';
  }

  // On popup open, check if recording is already in progress
  chrome.runtime.sendMessage({ type: 'BG_GET_STATUS' }, function(r) {
    if (chrome.runtime.lastError || !r) return;
    if (r.isRecording) {
      currentTabId = r.tabId;
      setRecordingUI(true);
      setStatus('Recording... (' + r.actionCount + ' actions across all pages)', 'recording');
      startPolling();
    }
  });

  btnRecord.addEventListener('click', function() {
    btnRecord.disabled = true;
    setStatus('Starting...', '');

    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (!tabs || !tabs.length) {
        setStatus('No active tab found', 'error');
        btnRecord.disabled = false;
        return;
      }

      const tab = tabs[0];
      const url = tab.url || '';

      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        setStatus('Open a website first (http/https pages only)', 'error');
        btnRecord.disabled = false;
        return;
      }

      // Tell background to start a new recording session
      chrome.runtime.sendMessage({ type: 'BG_START_RECORDING', tabId: tab.id }, function(bgResp) {
        if (chrome.runtime.lastError || !bgResp || !bgResp.success) {
          setStatus('Failed to start recording session', 'error');
          btnRecord.disabled = false;
          return;
        }

        // Inject content script into current page and start recording
        chrome.scripting.executeScript(
          { target: { tabId: tab.id }, files: ['content.js'] },
          function() {
            if (chrome.runtime.lastError) {
              setStatus('Inject failed: ' + chrome.runtime.lastError.message, 'error');
              btnRecord.disabled = false;
              return;
            }
            setTimeout(function() {
              chrome.tabs.sendMessage(tab.id, { type: 'START_RECORDING' }, function(response) {
                if (chrome.runtime.lastError) {
                  setStatus('Could not start - try refreshing the page', 'error');
                  btnRecord.disabled = false;
                  return;
                }
                if (!response || !response.success) {
                  setStatus('Failed to start recording', 'error');
                  btnRecord.disabled = false;
                  return;
                }
                currentTabId = tab.id;
                setRecordingUI(true);
                setStatus('Recording... (0 actions across all pages)', 'recording');
                startPolling();
              });
            }, 150);
          }
        );
      });
    });
  });

  btnStop.addEventListener('click', function() {
    if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }
    const tabId = currentTabId;
    if (!tabId) { setStatus('No active recording', 'error'); return; }

    // Ask content script on current page to flush its current-page actions
    chrome.tabs.sendMessage(tabId, { type: 'STOP_RECORDING' }, function(contentResp) {
      const currentPageActions = (contentResp && contentResp.currentActions) ? contentResp.currentActions : [];

      // Append current-page actions to background, then stop and get everything
      chrome.runtime.sendMessage({ type: 'BG_APPEND_ACTIONS', actions: currentPageActions }, function() {
        chrome.runtime.sendMessage({ type: 'BG_STOP_RECORDING' }, function(r) {
          isRecording = false;
          currentTabId = null;
          btnStop.disabled = true;
          btnRecord.disabled = false;

          if (chrome.runtime.lastError || !r) {
            setStatus('Error stopping recording', 'error');
            return;
          }

          const actions = r.actions || [];
          if (!actions.length) { setStatus('No actions recorded', ''); return; }
          setStatus('Done! ' + actions.length + ' actions recorded', 'done');
          generatedCode = generateJavaCode(actions);
          previewEl.textContent = generatedCode.substring(0, 1200) + (generatedCode.length > 1200 ? '\n...(truncated)' : '');
          downloadSection.style.display = 'block';
        });
      });
    });
  });

  btnDownload.addEventListener('click', function() {
    if (!generatedCode) return;
    const url = URL.createObjectURL(new Blob([generatedCode], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'RodgeScriptTest.java';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

})();