(() => {
  'use strict';

  const API_BASE = 'https://chat.deepseek.com';
  const HTML_PREVIEW_ATTR = 'data-dsq-html-preview';
  const HTML_PREVIEW_HEIGHT_MESSAGE = 'dsq-html-preview-height';
  const HTML_PREVIEW_MEASURE_MESSAGE = 'dsq-html-preview-measure';
  const MAX_HTML_PREVIEW_CHARS = 300000;
  const MAX_HTML_PREVIEW_HEIGHT = 5000;
  const INITIAL_HTML_PREVIEW_HEIGHT = 320;
  const htmlPreviewState = new WeakMap();
  const htmlPreviewFrameStates = new WeakMap();
  let htmlPreviewTimer = 0;

  function setHtmlPreviewHeight(state, value) {
    if (!state || !state.body || !state.frame) return;
    const height = Math.max(280, Math.min(MAX_HTML_PREVIEW_HEIGHT, Math.ceil(Number(value) || 0)));
    state.body.style.height = height + 'px';
  }

  function requestHtmlPreviewMeasure(state) {
    try {
      state.frame.contentWindow.postMessage({ type: HTML_PREVIEW_MEASURE_MESSAGE }, '*');
    } catch { /* frame may have been removed during navigation */ }
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (!data || data.type !== HTML_PREVIEW_HEIGHT_MESSAGE) return;
    for (const frame of document.querySelectorAll('.dsq-html-preview-frame')) {
      if (event.source !== frame.contentWindow) continue;
      setHtmlPreviewHeight(htmlPreviewFrameStates.get(frame), data.height);
      break;
    }
  });

  /* ---------- token bridge ---------- */

  function readToken() {
    try {
      const raw = localStorage.getItem('userToken');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.value === 'string') return parsed.value;
      if (typeof parsed === 'string') return parsed;
      return null;
    } catch {
      return null;
    }
  }

  let lastReportedToken = undefined;
  function reportToken() {
    const token = readToken();
    if (token === lastReportedToken) return;
    lastReportedToken = token;
    try {
      browser.runtime.sendMessage({ type: 'ds-token', token }).catch(() => {});
    } catch { /* extension reloaded */ }
  }
  reportToken();
  setInterval(reportToken, 3000);
  browser.runtime.onMessage.addListener(message => {
    if (message && message.type === 'ds-get-token') return Promise.resolve({ token: readToken() });
  });

  /* ---------- inline HTML preview ---------- */

  function codeLanguage(element) {
    let current = element;
    for (let depth = 0; current && depth < 4; depth++, current = current.parentElement) {
      const className = typeof current.className === 'string' ? current.className : '';
      const match = className.match(/(?:language|lang)-([a-z0-9+#-]+)/i);
      if (match) return match[1].toLowerCase();
      for (const name of ['data-language', 'data-lang']) {
        const value = current.getAttribute && current.getAttribute(name);
        if (value) return value.trim().toLowerCase();
      }
    }
    return '';
  }

  function normalizeCodeText(value) {
    return String(value || '')
      .replace(/\u200b/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/\r\n?/g, '\n');
  }

  function codeText(element) {
    if (!element) return '';
    const textContent = normalizeCodeText(element.textContent || '');
    const innerText = normalizeCodeText(typeof element.innerText === 'string' ? element.innerText : '');
    // DeepSeek's syntax highlighter splits one source line into many spans.
    // Prefer the representation that still contains the complete document;
    // innerText usually preserves line breaks while textContent preserves the
    // token stream when the page has not laid out the block yet.
    if (isCompleteHtmlDocument(innerText)) return innerText;
    if (isCompleteHtmlDocument(textContent)) return textContent;
    return innerText || textContent;
  }

  function extractHtmlDocument(value) {
    const source = normalizeCodeText(value);
    const start = source.search(/<!doctype\s*html\b/i);
    if (start < 0) return '';
    const endMatch = /<\/html\s*>/ig.exec(source.slice(start));
    if (!endMatch) return '';
    return source.slice(start, start + endMatch.index + endMatch[0].length).trim();
  }

  function isHtmlSource(source, element) {
    const normalized = extractHtmlDocument(source) || normalizeCodeText(source);
    const language = codeLanguage(element);
    if (/^(html?|xhtml)$/i.test(language)) return /<[a-z][^>]*>/i.test(normalized);
    return /^\s*<!doctype\s+html\b/i.test(normalized) && /<html\b[\s>]/i.test(normalized) && /<\/html\s*>\s*$/i.test(normalized);
  }

  function previewSource(anchor) {
    const code = anchor.querySelector('code');
    const sourceElement = code || anchor;
    const source = extractHtmlDocument(codeText(sourceElement));
    if (!source || source.length > MAX_HTML_PREVIEW_CHARS || !isHtmlSource(source, sourceElement)) return null;
    return source;
  }

  function actionButtons(root = document) {
    return root.querySelectorAll('button, [role="button"]');
  }

  function elementText(element) {
    return typeof element.innerText === 'string' ? element.innerText : element.textContent || '';
  }

  function isCompleteHtmlDocument(source) {
    const normalized = normalizeCodeText(source);
    return /<!doctype\s+html\b/i.test(normalized) && /<html\b[\s>]/i.test(normalized) && /<\/html\s*>/i.test(normalized);
  }

  function actionText(root) {
    return [...actionButtons(root)].map(button => elementText(button).trim()).join(' ');
  }

  function sourceWithoutToolbar(element) {
    if (!element) return '';
    const clone = element.cloneNode(true);
    for (const button of actionButtons(clone)) button.remove();
    return codeText(clone);
  }

  function findHtmlSourceElement(root = document) {
    let best = null;
    for (const element of root.querySelectorAll('*')) {
      if (element.closest('[' + HTML_PREVIEW_ATTR + ']')) continue;
      // Avoid cloning every element in a large chat transcript. The raw text
      // check narrows the candidates to ancestors of a complete HTML document.
      const rawText = normalizeCodeText(element.textContent || '');
      if (!/<!doctype\s*html\b/i.test(rawText) || !/<\/html\s*>/i.test(rawText)) continue;
      const source = extractHtmlDocument(codeText(element));
      if (!source || source.length > MAX_HTML_PREVIEW_CHARS) continue;
      if (!best || source.length < best.source.length) best = { element, source };
    }
    return best;
  }

  function findHtmlCodeBlocks(root = document) {
    // DeepSeek keeps the language label, toolbar and highlighted source in one
    // container. The Run button is the most stable anchor for that container.
    for (const button of actionButtons(root)) {
      if (!/(?:运行|run)/i.test(elementText(button))) continue;
      let anchor = button.parentElement;
      for (let depth = 0; anchor && depth < 12; depth++, anchor = anchor.parentElement) {
        const source = extractHtmlDocument(codeText(anchor));
        if (source && source.length <= MAX_HTML_PREVIEW_CHARS) {
          return [{ anchor, sourceElement: anchor, source }];
        }
      }
    }

    const sourceMatch = findHtmlSourceElement(root);
    if (!sourceMatch) return [];

    let anchor = sourceMatch.element;
    for (let depth = 0; anchor && depth < 12; depth++, anchor = anchor.parentElement) {
      const text = extractHtmlDocument(sourceWithoutToolbar(anchor));
      if (!text) continue;
      if (/(?:复制|下载|运行)/.test(actionText(anchor))) {
        return [{ anchor, sourceElement: sourceMatch.element, source: text }];
      }
    }
    return [{ anchor: sourceMatch.element, sourceElement: sourceMatch.element, source: sourceMatch.source }];
  }

  function buildPreviewDocument(source) {
    const parsed = new DOMParser().parseFromString(source, 'text/html');
    const policy = parsed.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    parsed.head.prepend(policy);

    const measureScript = parsed.createElement('script');
    measureScript.textContent = `
(() => {
  const HEIGHT_MESSAGE = ${JSON.stringify(HTML_PREVIEW_HEIGHT_MESSAGE)};
  const MEASURE_MESSAGE = ${JSON.stringify(HTML_PREVIEW_MEASURE_MESSAGE)};
  let queued = false;

  function measure() {
    const root = document.documentElement;
    const body = document.body;
    const height = Math.max(
      root ? root.scrollHeight : 0,
      root ? root.offsetHeight : 0,
      body ? body.scrollHeight : 0,
      body ? body.offsetHeight : 0
    );
    parent.postMessage({ type: HEIGHT_MESSAGE, height }, '*');
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      measure();
    });
  }

  window.addEventListener('load', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('message', event => {
    if (event.data && event.data.type === MEASURE_MESSAGE) measure();
  });
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(schedule);
    if (document.documentElement) observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
  }
  schedule();
})();`;
    parsed.body.append(measureScript);
    return '<!doctype html>\n' + parsed.documentElement.outerHTML;
  }

  function makeHtmlPreview(source, anchor) {
    const wrapper = document.createElement('section');
    wrapper.className = 'dsq-html-preview';
    wrapper.setAttribute(HTML_PREVIEW_ATTR, '');
    anchor.classList.add('dsq-html-preview-source-hidden');

    const head = document.createElement('div');
    head.className = 'dsq-html-preview-head';
    const title = document.createElement('span');
    title.className = 'dsq-html-preview-title';
    title.textContent = 'HTML 预览（沙箱）';
    const note = document.createElement('span');
    note.className = 'dsq-html-preview-note';
    note.textContent = '代码不会访问当前页面';
    const actions = document.createElement('div');
    actions.className = 'dsq-html-preview-actions';
    const modeToggle = document.createElement('button');
    modeToggle.type = 'button';
    modeToggle.textContent = '查看源码';
    modeToggle.setAttribute('aria-label', '切换到 HTML 源码');
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = '刷新';
    const download = document.createElement('button');
    download.type = 'button';
    download.textContent = '下载 HTML';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = '收起';
    actions.append(modeToggle, refresh, download, toggle);
    head.append(title, note, actions);

    const frame = document.createElement('iframe');
    frame.className = 'dsq-html-preview-frame';
    frame.title = 'HTML 代码沙箱预览';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('scrolling', 'yes');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.loading = 'lazy';

    const body = document.createElement('div');
    body.className = 'dsq-html-preview-body';
    body.append(frame);
    const sourceView = document.createElement('pre');
    sourceView.className = 'dsq-html-preview-source';
    sourceView.hidden = true;
    const sourceCode = document.createElement('code');
    sourceCode.textContent = source;
    sourceView.append(sourceCode);
    wrapper.append(head, body, sourceView);

    const state = { source, frame, body, sourceView, modeToggle, toggle, collapsed: false, sourceMode: false };
    htmlPreviewState.set(anchor, state);
    htmlPreviewFrameStates.set(frame, state);
    body.style.height = INITIAL_HTML_PREVIEW_HEIGHT + 'px';
    frame.addEventListener('load', () => {
      requestHtmlPreviewMeasure(state);
      setTimeout(() => requestHtmlPreviewMeasure(state), 120);
    });
    frame.srcdoc = buildPreviewDocument(source);
    modeToggle.addEventListener('click', () => {
      state.sourceMode = !state.sourceMode;
      body.hidden = state.sourceMode;
      sourceView.hidden = !state.sourceMode;
      if (!state.sourceMode) requestHtmlPreviewMeasure(state);
      title.textContent = state.sourceMode ? 'HTML 源码' : 'HTML 预览（沙箱）';
      note.textContent = state.sourceMode ? '源码仅以纯文本显示' : '代码不会访问当前页面';
      modeToggle.textContent = state.sourceMode ? '查看渲染' : '查看源码';
      modeToggle.setAttribute('aria-label', state.sourceMode ? '切换到 HTML 沙盒渲染' : '切换到 HTML 源码');
    });
    refresh.addEventListener('click', () => {
      body.style.height = INITIAL_HTML_PREVIEW_HEIGHT + 'px';
      frame.srcdoc = buildPreviewDocument(state.source);
    });
    download.addEventListener('click', () => {
      const blob = new Blob([state.source], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'deepseek-preview.html';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
    toggle.addEventListener('click', () => {
      state.collapsed = !state.collapsed;
      body.hidden = state.collapsed;
      sourceView.hidden = state.collapsed || !state.sourceMode;
      toggle.textContent = state.collapsed ? '展开' : '收起';
    });
    return wrapper;
  }

  function syncHtmlPreviews() {
    for (const block of findHtmlCodeBlocks()) {
      const anchor = block.anchor;
      if (!anchor || anchor.closest('[' + HTML_PREVIEW_ATTR + ']')) continue;
      const source = block.source || previewSource(block.anchor);
      if (!source) continue;
      const state = htmlPreviewState.get(anchor);
      if (!state) {
        const wrapper = makeHtmlPreview(source, anchor);
        anchor.after(wrapper);
        const nextState = htmlPreviewState.get(anchor);
        if (nextState) nextState.sourceElement = block.sourceElement;
      } else if (state.source !== source) {
        state.source = source;
        state.sourceElement = block.sourceElement;
        state.sourceView.querySelector('code').textContent = source;
        state.body.style.height = INITIAL_HTML_PREVIEW_HEIGHT + 'px';
        state.frame.srcdoc = buildPreviewDocument(source);
      } else {
        state.sourceElement = block.sourceElement;
      }
    }
  }

  function scheduleHtmlPreviews() {
    clearTimeout(htmlPreviewTimer);
    htmlPreviewTimer = setTimeout(syncHtmlPreviews, 180);
  }

  const htmlPreviewObserver = new MutationObserver(scheduleHtmlPreviews);
  htmlPreviewObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  scheduleHtmlPreviews();

  /* ---------- export as markdown ---------- */

  const EXPORT_ATTR = 'data-dsq-export';
  let exportBusy = false;

  function currentSessionId() {
    const match = location.pathname.match(/\/a\/chat\/s\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function topRightButton() {
    const candidates = document.querySelectorAll('div[role="button"].ds-button, button.ds-button');
    for (const el of candidates) {
      if (el.hasAttribute(EXPORT_ATTR)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.top < 100 && rect.left > innerWidth * 0.55) return el;
    }
    return null;
  }

  function downloadIconSvg() {
    return '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<path d="M8 1.75v8.1M4.85 6.75 8 9.9l3.15-3.15M2.75 11.1v1.55c0 .86.7 1.56 1.56 1.56h7.38c.86 0 1.56-.7 1.56-1.56V11.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function buildExportButton(shareButton) {
    const button = shareButton.cloneNode(true);
    button.setAttribute(EXPORT_ATTR, '');
    button.setAttribute('aria-label', '导出 Markdown');
    button.setAttribute('title', '导出 Markdown');
    button.removeAttribute('id');
    const icon = button.querySelector('svg');
    if (icon) {
      const holder = icon.parentElement;
      if (holder) holder.innerHTML = downloadIconSvg();
      else icon.outerHTML = downloadIconSvg();
    } else {
      button.insertAdjacentHTML('beforeend', downloadIconSvg());
    }
    button.addEventListener('click', onExportClick);
    return button;
  }

  function updateExportButton() {
    const sessionId = currentSessionId();
    const existing = document.querySelector('[' + EXPORT_ATTR + ']');
    if (!sessionId) {
      if (existing) existing.remove();
      return;
    }
    const share = topRightButton();
    if (!share || !share.parentElement) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      share.parentElement.insertBefore(buildExportButton(share), share);
    } else if (existing.nextElementSibling !== share) {
      share.parentElement.insertBefore(existing, share);
    }
  }

  async function onExportClick(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (exportBusy) return;
    const sessionId = currentSessionId();
    if (!sessionId) return;
    exportBusy = true;
    const button = document.querySelector('[' + EXPORT_ATTR + ']');
    if (button) button.style.opacity = '0.55';
    try {
      const markdown = await fetchConversationMarkdown(sessionId);
      downloadMarkdown(markdown.filename, markdown.text);
      showToast('已导出 ' + markdown.filename, false);
    } catch (error) {
      showToast('导出失败：' + (error && error.message ? error.message : '请稍后再试'));
    } finally {
      exportBusy = false;
      if (button) button.style.opacity = '';
    }
  }

  function escapeLinkText(value) {
    return String(value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\\/g, '\\\\')
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]');
  }

  function safeLinkUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    } catch {
      return '';
    }
    return raw
      .replace(/\s+/g, '%20')
      .replace(/\(/g, '%28')
      .replace(/\)/g, '%29');
  }

  function collectSearchSources(fragments) {
    const sources = new Map();
    if (!Array.isArray(fragments)) return sources;
    for (const fragment of fragments) {
      if (!fragment || fragment.type !== 'SEARCH' || !Array.isArray(fragment.results)) continue;
      for (const result of fragment.results) {
        if (!result) continue;
        const index = Number(result.cite_index);
        if (!Number.isInteger(index) || index < 1) continue;
        sources.set(index, result);
      }
    }
    return sources;
  }

  function sourceInfo(result, index) {
    const title = typeof result.title === 'string' && result.title.trim() ? result.title.trim() : '';
    const site = typeof result.site_name === 'string' && result.site_name.trim() ? result.site_name.trim() : '';
    const url = typeof result.url === 'string' ? result.url.trim() : '';
    return { title: title || site || url || '来源 ' + index, site, url };
  }

  function resolveCitations(content, fragments) {
    const sources = collectSearchSources(fragments);
    const cited = new Set();
    const rewritten = content.replace(/(?:\[citation:(\d+)\])+/g, run => {
      const links = [];
      for (const match of run.matchAll(/\[citation:(\d+)\]/g)) {
        const index = Number(match[1]);
        cited.add(index);
        const result = sources.get(index);
        const info = result ? sourceInfo(result, index) : null;
        const url = info ? safeLinkUrl(info.url) : '';
        links.push(url ? '[' + index + '](' + url + ')' : '[' + index + ']');
      }
      return links.join(', ');
    });
    const entries = [];
    for (const index of Array.from(cited).sort((a, b) => a - b)) {
      const result = sources.get(index);
      if (!result) continue;
      const info = sourceInfo(result, index);
      const url = safeLinkUrl(info.url);
      if (!url) continue;
      let entry = '- **[' + index + ']** [' + escapeLinkText(info.title) + '](' + url + ')';
      if (info.site && info.site !== info.title) entry += ' — ' + escapeLinkText(info.site);
      entries.push(entry);
    }
    if (!entries.length) return rewritten;
    return rewritten.trimEnd() + '\n\n**参考来源**\n\n' + entries.join('\n');
  }

  async function fetchConversationMarkdown(sessionId) {
    const token = readToken();
    if (!token) throw new Error('尚未登录 DeepSeek');
    const url = API_BASE + '/api/v0/chat/history_messages?chat_session_id=' + encodeURIComponent(sessionId);
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'accept': 'application/json',
        'authorization': 'Bearer ' + token,
        'x-client-platform': 'web',
        'x-client-version': '1.0.0',
        'x-client-locale': (navigator.language || 'zh-CN').replace('-', '_'),
        'x-client-timezone-offset': String(new Date().getTimezoneOffset() * 60)
      }
    });
    let payload = null;
    try { payload = await response.json(); } catch { /* ignore */ }
    if (!response.ok) {
      const msg = payload && payload.data && payload.data.biz_msg || ('HTTP ' + response.status);
      throw new Error(msg);
    }
    if (!payload || payload.code !== 0 || !payload.data || payload.data.biz_code !== 0) {
      const msg = payload && payload.data && payload.data.biz_msg || 'DeepSeek 返回数据异常';
      throw new Error(msg);
    }
    const data = payload.data.biz_data || {};
    const session = data.chat_session || {};
    const messages = Array.isArray(data.chat_messages) ? data.chat_messages : [];
    const title = (session.title || 'DeepSeek 对话').trim();
    const parts = ['# ' + title, ''];
    for (const message of messages) {
      const role = message.role === 'USER' ? '用户' : message.role === 'ASSISTANT' ? 'DeepSeek' : null;
      if (!role) continue;
      const fragments = Array.isArray(message.fragments) ? message.fragments : [];
      const wantedType = message.role === 'USER' ? 'REQUEST' : 'RESPONSE';
      let content = '';
      if (fragments.length) {
        content = fragments
          .filter(fragment => fragment && fragment.type === wantedType)
          .map(fragment => typeof fragment.content === 'string' ? fragment.content : '')
          .join('');
      }
      if (!content && typeof message.content === 'string') content = message.content;
      if (!content.trim()) continue;
      if (message.role === 'ASSISTANT') content = resolveCitations(content, fragments);
      parts.push('## ' + role, '', content.trim(), '');
    }
    const filename = (title.replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim().replace(/\s+/g, '_').slice(0, 80) || 'deepseek-chat') + '.md';
    return { text: parts.join('\n'), filename };
  }

  function downloadMarkdown(filename, text) {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  let toastTimer = 0;
  function showToast(message, isError = true) {
    let toast = document.querySelector('.dsq-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'dsq-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.dataset.error = isError ? '1' : '0';
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
  }

  const observer = new MutationObserver(updateExportButton);
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('popstate', updateExportButton);
  window.addEventListener('resize', updateExportButton);
  setInterval(updateExportButton, 600);
  updateExportButton();
})();
