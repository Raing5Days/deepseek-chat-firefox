(() => {
  'use strict';

  if (window.top !== window) return;
  if (/(^|\.)chat\.deepseek\.com$/i.test(location.hostname)) return;
  const HOST_ATTR = 'data-dsq-mini-host';
  if (document.querySelector('[' + HOST_ATTR + ']')) return;

  const MAX_PAGE_CHARS = 16000;
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'VIDEO', 'AUDIO',
    'NAV', 'FOOTER', 'ASIDE', 'FORM', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION'
  ]);
  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'OL', 'P', 'PRE', 'SECTION',
    'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL'
  ]);
  const SKIP_SELECTOR = 'nav, footer, aside, form, button, input, textarea, select, [role="navigation"], [role="banner"], [role="complementary"], [role="contentinfo"], [aria-hidden="true"], [hidden]';

  function extractPageContext() {
    const root = document.querySelector('main, [role="main"], article') || document.body;
    if (!root) return { url: location.href, title: document.title || '', text: '' };
    const parts = [];
    let length = 0;
    const budget = MAX_PAGE_CHARS + 2000;
    const append = value => {
      if (length >= budget || !value) return;
      const piece = value.length > budget - length ? value.slice(0, budget - length) : value;
      parts.push(piece);
      length += piece.length;
    };
    const visit = node => {
      if (length >= budget) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const value = node.nodeValue;
        if (value && value.trim()) append(value.replace(/\s+/g, ' '));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node;
      if (SKIP_TAGS.has(el.tagName)) return;
      if (el.hasAttribute(HOST_ATTR) || el.isContentEditable || el.hidden) return;
      if (el.matches && el.matches(SKIP_SELECTOR)) return;
      if (el.tagName === 'BR') { append('\n'); return; }
      const block = BLOCK_TAGS.has(el.tagName);
      if (block) append('\n');
      if (el.tagName === 'LI') append('• ');
      for (let i = 0; i < el.childNodes.length && length < budget; i++) visit(el.childNodes[i]);
      if (block) append('\n');
    };
    visit(root);
    let text = parts.join('')
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text.length > MAX_PAGE_CHARS) {
      text = text.slice(0, MAX_PAGE_CHARS).trim() + '\n…（网页内容过长，已截断）';
    }
    return { url: location.href, title: document.title || '', text };
  }

  function wantsPageContext(value) {
    const text = (value || '').trim();
    if (!text) return false;
    const url = location.href;
    const bare = url.replace(/\/+$/, '');
    if (text.includes(url) || (bare.length > 10 && text.includes(bare))) return true;
    return /(当前网页|当前页面|本网页|本页面|这个网页|这个页面|这页|本页|网页内容|页面内容|网页正文|页面正文|current\s+(?:web\s*)?page|this\s+(?:web\s*)?page|translate\s+(?:this|the)\s+page)/i.test(text);
  }

  const host = document.createElement('div');
  host.setAttribute(HOST_ATTR, '');
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; display: block;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      :host {
        --bg: #ffffff;
        --bg-soft: #f6f8ff;
        --text: #202b40;
        --muted: #78839a;
        --border: #e2e7f2;
        --accent: #4d6bfe;
        --accent-strong: #3f5ef5;
        --chip-bg: #f2f5ff;
        --danger: #b42318;
        --danger-bg: #fef3f2;
        --danger-border: #fecdca;
        --shadow: 0 18px 50px rgba(16, 30, 54, .18), 0 3px 10px rgba(16, 30, 54, .08);
      }
      @media (prefers-color-scheme: dark) {
        :host {
          --bg: #1c2030;
          --bg-soft: #22283b;
          --text: #e9edf8;
          --muted: #99a3b8;
          --border: #333b54;
          --accent: #7189ff;
          --accent-strong: #5c78ff;
          --chip-bg: #28304b;
          --danger: #ffb4ab;
          --danger-bg: #3a2020;
          --danger-border: #6b3030;
          --shadow: 0 18px 50px rgba(0, 0, 0, .46), 0 3px 10px rgba(0, 0, 0, .3);
        }
      }
      *, *::before, *::after { box-sizing: border-box; }
      [hidden] { display: none !important; }
      button { font-family: inherit; }
      .dock {
        position: absolute;
        right: 20px;
        bottom: 20px;
        width: 36px;
        height: 36px;
        pointer-events: auto;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .dot {
        position: absolute;
        right: 0;
        bottom: 0;
        z-index: 1;
        width: 36px;
        height: 36px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        background: linear-gradient(135deg, #6382ff 0%, #3e5cff 100%);
        border: 0;
        border-radius: 50%;
        box-shadow: 0 4px 14px rgba(62, 92, 255, .42), 0 1px 3px rgba(16, 30, 54, .18);
        cursor: pointer;
        opacity: 1;
        visibility: visible;
        transform: translateY(0) scale(1);
        transition: opacity .14s ease, transform .18s cubic-bezier(.2, .8, .2, 1), box-shadow .18s ease, visibility 0s linear 0s;
        -webkit-tap-highlight-color: transparent;
      }
      .dot:hover {
        transform: translateY(-1px) scale(1.07);
        box-shadow: 0 7px 20px rgba(62, 92, 255, .5), 0 2px 5px rgba(16, 30, 54, .2);
      }
      .dot:active { transform: scale(.96); }
      .dot:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
      .dot svg { width: 19px; height: 19px; display: block; pointer-events: none; }
      .dock.open .dot {
        opacity: 0;
        visibility: hidden;
        transform: scale(.55);
        pointer-events: none;
        transition: opacity .1s ease, transform .16s ease, visibility 0s linear .16s;
      }
      .panel {
        position: absolute;
        right: 0;
        bottom: 0;
        z-index: 2;
        width: min(360px, calc(100vw - 24px));
        min-width: min(280px, calc(100vw - 24px));
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 32px);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        color: var(--text);
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 16px;
        box-shadow: var(--shadow);
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transform: translateY(10px) scale(.94);
        transform-origin: right bottom;
        transition: opacity .15s ease, transform .2s cubic-bezier(.2, .8, .2, 1), visibility 0s linear .2s;
      }
      .dock.resizing .panel { transition: none; }
      .resize-handle {
        position: absolute;
        left: 1px;
        top: 1px;
        z-index: 5;
        width: 18px;
        height: 18px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--muted);
        background: transparent;
        border: 0;
        border-radius: 7px 0 7px 0;
        opacity: .55;
        cursor: nwse-resize;
        touch-action: none;
        transition: opacity .12s ease, background .12s ease;
      }
      .resize-handle:hover, .resize-handle:focus-visible { opacity: 1; background: var(--bg-soft); }
      .resize-handle:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; }
      .resize-handle svg { width: 11px; height: 11px; display: block; pointer-events: none; }
      .dock.open .panel {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
        transform: translateY(0) scale(1);
        transition: opacity .19s ease, transform .23s cubic-bezier(.2, .8, .2, 1), visibility 0s linear 0s;
      }
      .head {
        display: flex;
        align-items: center;
        gap: 4px;
        flex: none;
        padding: 11px 10px 10px 20px;
        border-bottom: 1px solid var(--border);
      }
      .brand {
        width: 22px;
        height: 22px;
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        background: linear-gradient(135deg, #6382ff 0%, #3e5cff 100%);
        border-radius: 7px;
      }
      .brand svg { width: 13px; height: 13px; display: block; }
      .title {
        flex: 1 1 auto;
        min-width: 0;
        margin: 0 5px 0 5px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: .01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .head-action {
        flex: none;
        width: 26px;
        height: 26px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--muted);
        background: transparent;
        border: 0;
        border-radius: 7px;
        cursor: pointer;
        transition: background .12s ease, color .12s ease, opacity .12s ease;
      }
      .head-action:hover:not(:disabled) { color: var(--text); background: var(--bg-soft); }
      .head-action:disabled { opacity: .35; cursor: default; }
      .head-action:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      .head-action svg { width: 14px; height: 14px; display: block; }
      .content {
        flex: 1 1 auto;
        min-height: 138px;
        max-height: min(320px, 42vh);
        padding: 14px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
      }
      .panel.resized .content { max-height: none; min-height: 0; }
      .hello { font-size: 14px; font-weight: 600; line-height: 22px; }
      .sub { margin-top: 4px; color: var(--muted); font-size: 12.5px; line-height: 19px; }
      .chips { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }
      .chip {
        padding: 5px 10px;
        color: var(--accent-strong);
        background: var(--chip-bg);
        border: 1px solid transparent;
        border-radius: 999px;
        font-size: 12px;
        line-height: 18px;
        cursor: pointer;
        transition: border-color .12s ease, background .12s ease;
      }
      .chip:hover { border-color: color-mix(in srgb, var(--accent) 35%, transparent); }
      .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      .turn + .turn {
        margin-top: 18px;
        padding-top: 16px;
        border-top: 1px solid var(--border);
      }
      .question {
        margin-bottom: 9px;
        padding-left: 9px;
        border-left: 2px solid var(--accent);
        color: var(--muted);
        font-size: 12px;
        line-height: 17px;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
      .answer {
        color: var(--text);
        font-size: 13.5px;
        line-height: 1.66;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .answer.streaming { white-space: pre-wrap; }
      .answer:empty { display: none; }
      .answer > :first-child { margin-top: 0; }
      .answer > :last-child { margin-bottom: 0; }
      .answer p { margin: 0 0 .62em; }
      .answer h1, .answer h2, .answer h3, .answer h4, .answer h5, .answer h6 {
        margin: .72em 0 .32em;
        font-weight: 650;
        line-height: 1.38;
      }
      .answer h1 { font-size: 16px; }
      .answer h2 { font-size: 15px; }
      .answer h3 { font-size: 14px; }
      .answer h4, .answer h5, .answer h6 { font-size: 13.5px; }
      .answer strong { font-weight: 650; }
      .answer em { font-style: italic; }
      .answer del { text-decoration: line-through; opacity: .78; }
      .answer a { color: var(--accent-strong); text-decoration: underline; text-underline-offset: 2px; }
      .answer code {
        padding: 1px 4px;
        background: var(--bg-soft);
        border: 1px solid var(--border);
        border-radius: 4px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
      }
      .answer pre {
        margin: 8px 0;
        padding: 8px 10px;
        background: var(--bg-soft);
        border: 1px solid var(--border);
        border-radius: 8px;
        overflow-x: auto;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .answer pre code { padding: 0; background: transparent; border: 0; line-height: 1.55; }
      .answer ul, .answer ol { margin: .4em 0 .66em; padding-left: 1.35em; }
      .answer li { margin: .18em 0; }
      .answer li > p { margin: .2em 0; }
      .answer blockquote {
        margin: .55em 0;
        padding: 2px 0 2px 10px;
        border-left: 3px solid var(--border);
        color: var(--muted);
      }
      .answer hr { margin: 10px 0; border: 0; border-top: 1px solid var(--border); }
      .answer .table-wrap { margin: 8px 0; overflow-x: auto; }
      .answer table { width: max-content; max-width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 1.5; }
      .answer th, .answer td { padding: 5px 8px; border: 1px solid var(--border); text-align: left; vertical-align: top; }
      .answer th { background: var(--bg-soft); font-weight: 650; }
      .thinking {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 22px;
        padding-top: 2px;
      }
      .thinking span {
        width: 5px;
        height: 5px;
        background: var(--accent);
        border-radius: 50%;
        opacity: .35;
        animation: dsq-bounce 1s infinite ease-in-out;
      }
      .thinking span:nth-child(2) { animation-delay: .14s; }
      .thinking span:nth-child(3) { animation-delay: .28s; }
      @keyframes dsq-bounce {
        0%, 60%, 100% { transform: translateY(0); opacity: .35; }
        30% { transform: translateY(-3px); opacity: .9; }
      }
      .error {
        margin-top: 9px;
        padding: 8px 10px;
        color: var(--danger);
        background: var(--danger-bg);
        border: 1px solid var(--danger-border);
        border-radius: 8px;
        font-size: 12.5px;
        line-height: 18px;
        overflow-wrap: anywhere;
      }
      .error .login-btn {
        margin-top: 7px;
        padding: 4px 9px;
        color: #fff;
        background: var(--accent);
        border: 0;
        border-radius: 6px;
        font-size: 12px;
        line-height: 18px;
        cursor: pointer;
      }
      .error .login-btn:hover { background: var(--accent-strong); }
      .settings {
        flex: none;
        padding: 12px 14px 13px;
        border-bottom: 1px solid var(--border);
        background: var(--bg-soft);
      }
      .settings-row + .settings-row { margin-top: 10px; }
      .settings label {
        display: flex;
        align-items: baseline;
        gap: 6px;
        margin-bottom: 5px;
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        line-height: 17px;
      }
      .settings-note { color: var(--muted); font-size: 11px; font-weight: 400; }
      .settings textarea {
        display: block;
        width: 100%;
        min-height: 42px;
        max-height: 96px;
        padding: 7px 9px;
        resize: vertical;
        color: var(--text);
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 8px;
        outline: none;
        font-family: inherit;
        font-size: 12px;
        line-height: 18px;
      }
      .settings textarea::placeholder { color: var(--muted); opacity: .82; }
      .settings textarea:focus {
        border-color: color-mix(in srgb, var(--accent) 65%, transparent);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 14%, transparent);
      }
      .settings-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 10px; }
      .settings-actions button {
        padding: 4px 11px;
        color: var(--muted);
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 7px;
        font-size: 12px;
        line-height: 18px;
        cursor: pointer;
      }
      .settings-actions button.primary { color: #fff; background: var(--accent); border-color: var(--accent); }
      .settings-actions button:hover { border-color: color-mix(in srgb, var(--accent) 35%, transparent); }
      .settings-actions button.primary:hover { background: var(--accent-strong); border-color: var(--accent-strong); }
      .settings-actions button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      .composer {
        flex: none;
        padding: 9px 10px 10px;
        border-top: 1px solid var(--border);
        background: var(--bg-soft);
      }
      .input {
        display: block;
        width: 100%;
        min-height: 44px;
        max-height: 96px;
        padding: 8px 10px;
        resize: none;
        color: var(--text);
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 10px;
        outline: none;
        font-family: inherit;
        font-size: 13px;
        line-height: 19px;
        transition: border-color .14s ease, box-shadow .14s ease;
      }
      .input::placeholder { color: var(--muted); opacity: .86; }
      .input:focus {
        border-color: color-mix(in srgb, var(--accent) 65%, transparent);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 14%, transparent);
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 7px;
      }
      .insert-url {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 7px;
        color: var(--muted);
        background: transparent;
        border: 0;
        border-radius: 6px;
        font-size: 11.5px;
        line-height: 18px;
        white-space: nowrap;
        cursor: pointer;
        transition: color .12s ease, background .12s ease;
      }
      .insert-url:hover { color: var(--accent-strong); background: color-mix(in srgb, var(--accent) 8%, transparent); }
      .insert-url:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      .insert-url:disabled { opacity: .45; cursor: default; }
      .insert-url svg { width: 12px; height: 12px; display: block; }
      .spacer { flex: 1 1 auto; min-width: 0; }
      .hint {
        min-width: 0;
        overflow: hidden;
        color: var(--muted);
        font-size: 11px;
        line-height: 16px;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .hint.active { color: var(--accent-strong); }
      .send {
        flex: none;
        width: 28px;
        height: 28px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        background: var(--accent);
        border: 0;
        border-radius: 50%;
        cursor: pointer;
        transition: background .12s ease, opacity .12s ease, transform .12s ease;
      }
      .send:hover:not(:disabled) { background: var(--accent-strong); }
      .send:active:not(:disabled) { transform: scale(.94); }
      .send:disabled { opacity: .35; cursor: default; }
      .send:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      .send svg { width: 15px; height: 15px; display: block; }
      @media (max-width: 480px) {
        .dock { right: 12px; bottom: 12px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .dot, .panel, .input, .send { transition-duration: .01ms !important; }
        .thinking span { animation: none; opacity: .6; }
      }
    </style>
    <div class="dock">
      <button type="button" class="dot" title="问 DeepSeek" aria-label="打开 DeepSeek 快速问答">
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3.5c.5 5.9 3.1 8.5 9 9-5.9.5-8.5 3.1-9 9-.5-5.9-3.1-8.5-9-9 5.9-.5 8.5-3.1 9-9Z" fill="currentColor"/></svg>
      </button>
      <section class="panel" role="dialog" aria-label="DeepSeek 快速问答" aria-hidden="true">
        <button type="button" class="resize-handle" id="resize-handle" title="拖动调整小窗大小（双击恢复默认）" aria-label="拖动调整小窗大小">
          <svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M1.2 11 11 1.2M1.2 6.2 6.2 1.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
        </button>
        <header class="head">
          <span class="brand" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><path d="M16 3.5c.5 5.9 3.1 8.5 9 9-5.9.5-8.5 3.1-9 9-.5-5.9-3.1-8.5-9-9 5.9-.5 8.5-3.1 9-9Z" fill="currentColor"/></svg>
          </span>
          <h2 class="title">DeepSeek 快速问答</h2>
          <button type="button" class="head-action" id="new-chat" title="开始新对话" aria-label="开始新对话" hidden>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
          <button type="button" class="head-action" id="settings-btn" title="小窗设置" aria-label="小窗设置">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Zm0-3.2.55 1.55a4.9 4.9 0 0 1 1.5.87l1.62-.35.68 1.18-1.18 1.17a4.6 4.6 0 0 1 0 1.76l1.18 1.17-.68 1.18-1.62-.35a4.9 4.9 0 0 1-1.5.87L8 14l-.55-1.55a4.9 4.9 0 0 1-1.5-.87l-1.62.35-.68-1.18 1.18-1.17a4.6 4.6 0 0 1 0-1.76L3.65 6.65l.68-1.18 1.62.35a4.9 4.9 0 0 1 1.5-.87L8 2Z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/></svg>
          </button>
          <button type="button" class="head-action" id="close-btn" title="收起" aria-label="收起 DeepSeek 快速问答">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9-9 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
        </header>
        <div class="settings" id="settings" hidden>
          <div class="settings-row">
            <label for="default-instruction">默认回答要求 <span class="settings-note">每次提问都会附加</span></label>
            <textarea id="default-instruction" rows="2" placeholder="例如：请用中文简短回答，先给结论。"></textarea>
          </div>
          <div class="settings-row">
            <label for="quick-prompts">快捷问题 <span class="settings-note">每行一个，最多 4 个</span></label>
            <textarea id="quick-prompts" rows="3" placeholder="分析当前网页&#10;翻译当前网页"></textarea>
          </div>
          <div class="settings-actions">
            <button type="button" id="settings-cancel">取消</button>
            <button type="button" class="primary" id="settings-save">保存</button>
          </div>
        </div>
        <div class="content" id="content">
          <div class="intro" id="intro">
            <div class="hello">Hi，有什么可以帮你？</div>
            <div class="sub">快速问一句，或插入当前网址让我读这一页。</div>
            <div class="chips" id="chips"></div>
          </div>
          <div class="thread" id="thread" hidden></div>
        </div>
        <div class="composer">
          <textarea class="input" id="input" rows="2" placeholder="问点什么…" aria-label="输入问题"></textarea>
          <div class="actions">
            <button type="button" class="insert-url" id="insert-url" title="将当前网页网址插入输入框，发送时会读取本页正文">
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.7 9.3a3 3 0 0 0 4.2.1l1.6-1.6a3 3 0 0 0-4.2-4.2L7.4 4.5M9.3 6.7a3 3 0 0 0-4.2-.1L3.5 8.2a3 3 0 0 0 4.2 4.2l.9-.9" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>
              插入当前网址
            </button>
            <span class="spacer"></span>
            <span class="hint" id="hint">Enter 发送 · Shift+Enter 换行</span>
            <button type="button" class="send" id="send" title="发送" aria-label="发送" disabled>
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 12.5V3.5M4.2 7.2 8 3.4l3.8 3.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </div>
      </section>
    </div>
  `;

  const dock = shadow.querySelector('.dock');
  const dot = shadow.querySelector('.dot');
  const panel = shadow.querySelector('.panel');
  const resizeHandle = shadow.querySelector('#resize-handle');
  const closeButton = shadow.querySelector('#close-btn');
  const newChatButton = shadow.querySelector('#new-chat');
  const settingsButton = shadow.querySelector('#settings-btn');
  const settingsBox = shadow.querySelector('#settings');
  const defaultInstructionInput = shadow.querySelector('#default-instruction');
  const quickPromptsInput = shadow.querySelector('#quick-prompts');
  const settingsCancel = shadow.querySelector('#settings-cancel');
  const settingsSave = shadow.querySelector('#settings-save');
  const content = shadow.querySelector('#content');
  const intro = shadow.querySelector('#intro');
  const thread = shadow.querySelector('#thread');
  const chipsBox = shadow.querySelector('#chips');
  const input = shadow.querySelector('#input');
  const insertButton = shadow.querySelector('#insert-url');
  const sendButton = shadow.querySelector('#send');
  const hint = shadow.querySelector('#hint');

  const DEFAULT_PROMPTS = ['分析当前网页', '翻译当前网页'];
  const MAX_PROMPTS = 4;
  const MAX_INSTRUCTION_CHARS = 2000;
  const SETTINGS_KEY = 'dsqMiniSettings';
  const SIZE_KEY = 'dsqMiniSize:' + location.origin;

  let isOpen = false;
  let hovering = false;
  let openTimer = 0;
  let closeTimer = 0;
  let busy = false;
  let port = null;
  let activeTurn = null;
  let currentQuestion = '';
  let currentAnswer = '';
  let resizing = false;
  let resizeStart = null;
  let quickSettings = { instruction: '', prompts: DEFAULT_PROMPTS.slice() };

  function normalizeSettings(raw) {
    const instruction = raw && typeof raw.instruction === 'string'
      ? raw.instruction.trim().slice(0, MAX_INSTRUCTION_CHARS)
      : '';
    let prompts;
    if (raw && Array.isArray(raw.prompts)) {
      prompts = raw.prompts
        .filter(item => typeof item === 'string')
        .map(item => item.trim().replace(/[ \t]+/g, ' ').slice(0, 160))
        .filter(Boolean)
        .slice(0, MAX_PROMPTS);
    } else {
      prompts = DEFAULT_PROMPTS.slice();
    }
    return { instruction, prompts };
  }

  function renderChips() {
    chipsBox.replaceChildren();
    for (const prompt of quickSettings.prompts) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = prompt;
      button.addEventListener('click', () => {
        if (busy) return;
        input.value = prompt;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      });
      chipsBox.append(button);
    }
    chipsBox.hidden = quickSettings.prompts.length === 0;
  }

  try {
    const loaded = browser.storage.local.get(SETTINGS_KEY);
    if (loaded && typeof loaded.then === 'function') {
      loaded.then(stored => {
        quickSettings = normalizeSettings(stored && stored[SETTINGS_KEY]);
        renderChips();
      }).catch(() => {});
    }
  } catch { /* storage unavailable */ }

  function showSettings() {
    if (busy) return;
    defaultInstructionInput.value = quickSettings.instruction;
    quickPromptsInput.value = quickSettings.prompts.join('\n');
    settingsBox.hidden = false;
    defaultInstructionInput.focus({ preventScroll: true });
  }

  function hideSettings() {
    settingsBox.hidden = true;
  }

  function saveSettings() {
    const instruction = defaultInstructionInput.value.trim().slice(0, MAX_INSTRUCTION_CHARS);
    const prompts = quickPromptsInput.value
      .split(/\r?\n/)
      .map(item => item.trim().replace(/[ \t]+/g, ' ').slice(0, 160))
      .filter(Boolean)
      .slice(0, MAX_PROMPTS);
    quickSettings = { instruction, prompts };
    renderChips();
    hideSettings();
    try {
      const job = browser.storage.local.set({ [SETTINGS_KEY]: quickSettings });
      if (job && typeof job.catch === 'function') job.catch(() => {});
    } catch { /* storage unavailable */ }
    input.focus({ preventScroll: true });
  }

  function clampSize(width, height) {
    const maxW = Math.max(240, innerWidth - 24);
    const maxH = Math.max(220, innerHeight - 32);
    const minW = Math.min(280, maxW);
    const minH = Math.min(240, maxH);
    return {
      width: Math.min(maxW, Math.max(minW, Math.round(width))),
      height: Math.min(maxH, Math.max(minH, Math.round(height)))
    };
  }

  function applyStoredSize(size) {
    if (!size || !Number.isFinite(Number(size.width)) || !Number.isFinite(Number(size.height))) return;
    const next = clampSize(Number(size.width), Number(size.height));
    panel.style.width = next.width + 'px';
    panel.style.height = next.height + 'px';
    panel.classList.add('resized');
  }

  try {
    const storedSize = browser.storage.local.get(SIZE_KEY);
    if (storedSize && typeof storedSize.then === 'function') {
      storedSize.then(items => {
        if (items && items[SIZE_KEY]) applyStoredSize(items[SIZE_KEY]);
      }).catch(() => {});
    }
  } catch { /* storage unavailable */ }

  /* ---------- open / close ---------- */

  function isFocusInside() {
    const active = shadow.activeElement;
    return !!active && panel.contains(active);
  }

  function autoGrow() {
    if (!isOpen) return;
    input.style.height = 'auto';
    input.style.height = Math.min(Math.max(input.scrollHeight + 2, 44), 96) + 'px';
  }

  function updateHint() {
    if (busy) {
      hint.textContent = '正在回答…';
      hint.classList.remove('active');
      return;
    }
    const value = input.value;
    if (value.trim() && wantsPageContext(value)) {
      hint.textContent = '将附带当前页正文';
      hint.classList.add('active');
    } else {
      hint.textContent = 'Enter 发送 · Shift+Enter 换行';
      hint.classList.remove('active');
    }
  }

  function updateSendState() {
    sendButton.disabled = busy || !input.value.trim();
    insertButton.disabled = busy;
    newChatButton.disabled = busy;
    newChatButton.hidden = thread.children.length === 0;
    settingsButton.disabled = busy;
  }

  function openPanel(focusInput) {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    if (isOpen) {
      if (focusInput) input.focus({ preventScroll: true });
      return;
    }
    isOpen = true;
    dock.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    updateHint();
    requestAnimationFrame(() => {
      autoGrow();
      if (focusInput) input.focus({ preventScroll: true });
    });
  }

  function closePanel(blurInput) {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    if (!isOpen) return;
    isOpen = false;
    dock.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    hideSettings();
    if (blurInput) {
      const active = shadow.activeElement;
      if (active && panel.contains(active) && typeof active.blur === 'function') active.blur();
    }
  }

  function scheduleClose(delay = 150) {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!isOpen || resizing) return;
      if (hovering || isFocusInside()) return;
      closePanel(false);
    }, delay);
  }

  dock.addEventListener('mouseenter', () => {
    hovering = true;
    clearTimeout(closeTimer);
    if (isOpen) return;
    clearTimeout(openTimer);
    openTimer = setTimeout(() => {
      if (hovering && !isOpen) openPanel(false);
    }, 70);
  });

  dock.addEventListener('mouseleave', () => {
    if (resizing) return;
    hovering = false;
    clearTimeout(openTimer);
    scheduleClose(160);
  });

  dot.addEventListener('click', event => {
    event.preventDefault();
    if (isOpen) closePanel(true);
    else openPanel(true);
  });

  closeButton.addEventListener('click', () => closePanel(true));
  settingsButton.addEventListener('click', () => {
    if (busy) return;
    if (settingsBox.hidden) showSettings();
    else hideSettings();
  });
  settingsCancel.addEventListener('click', () => {
    hideSettings();
    input.focus({ preventScroll: true });
  });
  settingsSave.addEventListener('click', saveSettings);
  newChatButton.addEventListener('click', () => startNewConversation());

  resizeHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(closeTimer);
    const rect = panel.getBoundingClientRect();
    resizing = true;
    hovering = true;
    dock.classList.add('resizing');
    resizeStart = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
    try { resizeHandle.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  });

  resizeHandle.addEventListener('pointermove', event => {
    if (!resizing || !resizeStart) return;
    event.preventDefault();
    const next = clampSize(
      resizeStart.width + (resizeStart.x - event.clientX),
      resizeStart.height + (resizeStart.y - event.clientY)
    );
    panel.style.width = next.width + 'px';
    panel.style.height = next.height + 'px';
    panel.classList.add('resized');
  });

  function finishResize(event) {
    if (!resizing) return;
    resizing = false;
    dock.classList.remove('resizing');
    try {
      if (event && resizeHandle.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
    if (resizeStart) {
      const rect = panel.getBoundingClientRect();
      const saved = { width: Math.round(rect.width), height: Math.round(rect.height) };
      try {
        const job = browser.storage.local.set({ [SIZE_KEY]: saved });
        if (job && typeof job.catch === 'function') job.catch(() => {});
      } catch { /* storage unavailable */ }
    }
    resizeStart = null;
    hovering = dock.matches(':hover');
    if (!hovering && !isFocusInside()) scheduleClose(160);
  }

  resizeHandle.addEventListener('pointerup', finishResize);
  resizeHandle.addEventListener('pointercancel', finishResize);
  resizeHandle.addEventListener('dblclick', event => {
    event.preventDefault();
    event.stopPropagation();
    panel.style.removeProperty('width');
    panel.style.removeProperty('height');
    panel.classList.remove('resized');
    try {
      const job = browser.storage.local.remove(SIZE_KEY);
      if (job && typeof job.catch === 'function') job.catch(() => {});
    } catch { /* storage unavailable */ }
  });

  shadow.addEventListener('focusin', () => {
    if (isOpen) clearTimeout(closeTimer);
  });

  shadow.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!isOpen) return;
      if (isFocusInside()) return;
      if (hovering) return;
      scheduleClose(100);
    }, 0);
  });

  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isOpen) return;
    event.preventDefault();
    event.stopPropagation();
    if (!settingsBox.hidden) {
      hideSettings();
      settingsButton.focus({ preventScroll: true });
      return;
    }
    closePanel(true);
    dot.focus({ preventScroll: true });
  }, true);

  document.addEventListener('pointerdown', event => {
    if (!isOpen) return;
    if (event.composedPath().includes(host)) return;
    closePanel(true);
  }, true);

  // Keep page-level shortcuts and scroll handlers from reacting to interactions inside the widget.
  const stopTypes = [
    'pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu',
    'keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'wheel', 'touchstart', 'touchmove', 'touchend',
    'compositionstart', 'compositionupdate', 'compositionend'
  ];
  for (const type of stopTypes) {
    shadow.addEventListener(type, event => event.stopPropagation());
  }

  /* ---------- composer ---------- */

  function insertCurrentUrl() {
    const url = location.href;
    if (input.value.includes(url)) {
      input.focus({ preventScroll: true });
      return;
    }
    const start = input.selectionStart == null ? input.value.length : input.selectionStart;
    const end = input.selectionEnd == null ? start : input.selectionEnd;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    let insertion = url;
    if (before.trim() && !/\s$/.test(before)) insertion = '\n' + insertion;
    if (after.trim() && !/^\s/.test(after)) insertion = insertion + '\n';
    input.setRangeText(insertion, start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus({ preventScroll: true });
    autoGrow();
  }

  insertButton.addEventListener('click', insertCurrentUrl);
  sendButton.addEventListener('click', () => submitQuestion());

  input.addEventListener('input', () => {
    autoGrow();
    updateHint();
    updateSendState();
  });

  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submitQuestion();
  });

  /* ---------- quick ask transport ---------- */

  function ensurePort() {
    if (port) return port;
    port = browser.runtime.connect({ name: 'dsq-quick-ask' });
    port.onMessage.addListener(onPortMessage);
    port.onDisconnect.addListener(() => {
      port = null;
      if (busy) {
        finishWithError('CONNECTION', '连接已断开，请重试。');
      }
    });
    return port;
  }

  function createTurn(question) {
    const turn = document.createElement('div');
    turn.className = 'turn';
    const questionEl = document.createElement('div');
    questionEl.className = 'question';
    questionEl.textContent = question;
    const answerEl = document.createElement('div');
    answerEl.className = 'answer streaming';
    const thinkingEl = document.createElement('div');
    thinkingEl.className = 'thinking';
    thinkingEl.hidden = true;
    thinkingEl.setAttribute('aria-label', '正在思考');
    for (let i = 0; i < 3; i++) thinkingEl.append(document.createElement('span'));
    const errorEl = document.createElement('div');
    errorEl.className = 'error';
    errorEl.hidden = true;
    turn.append(questionEl, answerEl, thinkingEl, errorEl);
    thread.append(turn);
    return { turn, answer: answerEl, thinking: thinkingEl, error: errorEl };
  }

  function scrollToTurnStart(turn) {
    requestAnimationFrame(() => {
      const top = turn.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
      content.scrollTop = Math.max(0, top - 4);
    });
  }

  function onPortMessage(message) {
    if (!message || typeof message !== 'object' || !activeTurn) return;
    if (message.type === 'delta') {
      if (typeof message.text !== 'string') return;
      activeTurn.thinking.hidden = true;
      streamText(currentAnswer + message.text);
    } else if (message.type === 'reset') {
      if (typeof message.text !== 'string') return;
      activeTurn.thinking.hidden = true;
      streamText(message.text);
    } else if (message.type === 'done') {
      const text = typeof message.text === 'string' ? message.text : currentAnswer;
      if (!text.trim()) {
        finishWithError('EMPTY', 'DeepSeek 没有返回内容，请稍后再试。');
        return;
      }
      activeTurn.thinking.hidden = true;
      currentAnswer = text;
      const nearBottom = content.scrollHeight - content.scrollTop - content.clientHeight < 80;
      activeTurn.answer.classList.remove('streaming');
      activeTurn.answer.innerHTML = renderMarkdown(text);
      if (nearBottom) content.scrollTop = content.scrollHeight;
      busy = false;
      updateSendState();
      updateHint();
    } else if (message.type === 'error') {
      finishWithError(message.code || 'ERROR', message.message || '请求失败，请稍后再试。');
    }
  }

  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function renderInlineMarkdown(raw) {
    const tokens = [];
    const stash = html => {
      tokens.push(html);
      return '\uE000' + (tokens.length - 1) + '\uE001';
    };
    let text = escapeHtml(String(raw));
    text = text.replace(/`([^`\n]+)`/g, (match, code) => stash('<code>' + code + '</code>'));
    text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (match, label, url) =>
      stash('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>')
    );
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    return text.replace(/\uE000(\d+)\uE001/g, (match, index) => tokens[Number(index)] || '');
  }

  function renderMarkdown(text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const html = [];
    let paragraph = [];
    let list = null;
    let i = 0;

    function flushParagraph() {
      if (!paragraph.length) return;
      html.push('<p>' + paragraph.map(renderInlineMarkdown).join('<br>') + '</p>');
      paragraph = [];
    }

    function flushList() {
      if (!list) return;
      const items = list.items.map(item => '<li>' + renderInlineMarkdown(item).replace(/\n/g, '<br>') + '</li>').join('');
      html.push('<' + list.type + '>' + items + '</' + list.type + '>');
      list = null;
    }

    function flush() {
      flushParagraph();
      flushList();
    }

    while (i < lines.length) {
      const line = lines[i];

      if (/^\s*```/.test(line)) {
        flush();
        const info = line.replace(/^\s*```/, '').trim();
        const code = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          code.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const lang = /^[\w-]+$/.test(info) ? ' class="language-' + info + '"' : '';
        html.push('<pre><code' + lang + '>' + escapeHtml(code.join('\n')) + '</code></pre>');
        continue;
      }

      if (!line.trim()) {
        flush();
        i++;
        continue;
      }

      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*$/);
      if (heading) {
        flush();
        const level = heading[1].length;
        html.push('<h' + level + '>' + renderInlineMarkdown(heading[2]) + '</h' + level + '>');
        i++;
        continue;
      }

      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        flush();
        html.push('<hr>');
        i++;
        continue;
      }

      if (/^\s{0,3}>\s?/.test(line)) {
        flush();
        const quote = [];
        while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
          i++;
        }
        while (quote.length && !quote[0].trim()) quote.shift();
        while (quote.length && !quote[quote.length - 1].trim()) quote.pop();
        html.push('<blockquote>' + quote.map(renderInlineMarkdown).join('<br>') + '</blockquote>');
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length &&
          /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
        flush();
        const parseRow = row => {
          let value = row.trim();
          if (value.startsWith('|')) value = value.slice(1);
          if (value.endsWith('|')) value = value.slice(0, -1);
          return value.split('|').map(cell => cell.trim());
        };
        const header = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(parseRow(lines[i]));
          i++;
        }
        const headCells = header.map(cell => '<th>' + renderInlineMarkdown(cell) + '</th>').join('');
        const bodyRows = rows.map(row =>
          '<tr>' + row.map(cell => '<td>' + renderInlineMarkdown(cell) + '</td>').join('') + '</tr>'
        ).join('');
        html.push('<div class="table-wrap"><table><thead><tr>' + headCells + '</tr></thead><tbody>' + bodyRows + '</tbody></table></div>');
        continue;
      }

      const listItem = line.match(/^\s{0,4}([-*+]|\d+[.)])\s+(.*)$/);
      if (listItem) {
        flushParagraph();
        const type = /\d/.test(listItem[1]) ? 'ol' : 'ul';
        if (list && list.type !== type) flushList();
        if (!list) list = { type, items: [] };
        list.items.push(listItem[2]);
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) &&
               !/^\s{0,4}([-*+]|\d+[.)])\s+/.test(lines[i])) {
          list.items[list.items.length - 1] += '\n' + lines[i].trim();
          i++;
        }
        continue;
      }

      flushList();
      paragraph.push(line);
      i++;
    }

    flush();
    return html.join('');
  }

  function streamText(text) {
    if (!activeTurn) return;
    const nearBottom = content.scrollHeight - content.scrollTop - content.clientHeight < 60;
    currentAnswer = text;
    activeTurn.answer.textContent = text;
    if (nearBottom) content.scrollTop = content.scrollHeight;
  }

  function renderErrorBox(errorBox, code, message) {
    errorBox.hidden = false;
    errorBox.replaceChildren();
    const text = document.createElement('div');
    text.textContent = message;
    errorBox.append(text);
    if (code === 'NO_LOGIN') {
      const login = document.createElement('button');
      login.type = 'button';
      login.className = 'login-btn';
      login.textContent = '去登录 DeepSeek';
      login.addEventListener('click', () => {
        try { browser.runtime.sendMessage({ type: 'ds-open-login' }).catch(() => {}); } catch { /* ignore */ }
      });
      errorBox.append(login);
    }
  }

  function finishWithError(code, message) {
    busy = false;
    if (activeTurn) {
      activeTurn.thinking.hidden = true;
      activeTurn.answer.classList.remove('streaming');
      renderErrorBox(activeTurn.error, code, message);
    }
    const restore = currentQuestion;
    if (restore && !input.value.trim()) {
      input.value = restore;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    updateSendState();
    updateHint();
  }

  function startNewConversation() {
    if (busy) return;
    activeTurn = null;
    currentQuestion = '';
    currentAnswer = '';
    thread.replaceChildren();
    thread.hidden = true;
    intro.hidden = false;
    hideSettings();
    content.scrollTop = 0;
    try {
      if (port) port.postMessage({ type: 'reset-conversation' });
    } catch { /* port already gone */ }
    updateSendState();
    updateHint();
  }

  function submitQuestion() {
    if (busy) return;
    const question = input.value.trim();
    if (!question) return;
    const usePage = wantsPageContext(question);
    let pageContext = null;
    if (usePage) {
      try { pageContext = extractPageContext(); } catch { pageContext = null; }
    }

    busy = true;
    hideSettings();
    currentQuestion = question;
    currentAnswer = '';
    activeTurn = createTurn(question);
    intro.hidden = true;
    thread.hidden = false;
    activeTurn.thinking.hidden = false;
    scrollToTurnStart(activeTurn.turn);

    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    updateSendState();
    updateHint();

    try {
      const activePort = ensurePort();
      activePort.postMessage({
        type: 'ask',
        prompt: question,
        pageContext,
        instruction: quickSettings.instruction
      });
    } catch (error) {
      finishWithError('CONNECTION', '扩展暂时不可用，请刷新当前页面后重试。');
    }
  }

  /* ---------- mount ---------- */

  (document.body || document.documentElement).appendChild(host);
  setInterval(() => {
    if (!host.isConnected) (document.body || document.documentElement).appendChild(host);
  }, 2000);

  renderChips();
  updateSendState();
  updateHint();
})();
