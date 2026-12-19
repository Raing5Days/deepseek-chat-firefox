(() => {
  'use strict';

  const API_BASE = 'https://chat.deepseek.com';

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
