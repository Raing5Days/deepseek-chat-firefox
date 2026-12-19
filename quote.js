(() => {
  'use strict';

  const chinese = /^zh(?:-|$)/i.test(document.documentElement.lang || navigator.language);
  const labels = chinese
    ? { add: '引用', list: '待发送的引用', remove: '移除引用' }
    : { add: 'Quote', list: 'Quotes to send', remove: 'Remove quote' };
  const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  const quotes = new Set();
  const quoteList = document.createElement('div');
  quoteList.className = 'dsq-quotes';
  quoteList.setAttribute('role', 'group');
  quoteList.setAttribute('aria-label', labels.list);
  quoteList.addEventListener('mousedown', event => event.stopPropagation());

  const popup = document.createElement('button');
  popup.type = 'button';
  popup.className = 'dsq-popup';
  popup.hidden = true;
  popup.textContent = labels.add;
  popup.addEventListener('mousedown', event => event.preventDefault());

  let conversation = location.pathname;
  let selectedText = '';
  let selecting = false;
  let selectionFrame = 0;
  const observer = new MutationObserver(placeQuotes);

  function findComposer() {
    // These are the main composer and action button in DeepSeek's chat UI.
    const field = document.querySelector('textarea[name="search"]');
    const anchor = field?.parentElement;
    const send = anchor?.parentElement?.querySelector('._52c986b');
    if (!send || field.disabled || !field.getClientRects().length) return null;
    return { field, anchor, send };
  }

  function hidePopup() {
    popup.hidden = true;
    selectedText = '';
  }

  const SEND_READY_CLASS = 'dsq-send-ready';
  const SEND_ARROW = 'svg path[d^="M8.3125 0.980206"]';

  function clearQuotes() {
    observer.disconnect();
    quotes.clear();
    quoteList.remove();
    quoteList.replaceChildren();
    syncComposerState();
  }

  function isSendArrow(send) {
    return !!send && !!send.querySelector(SEND_ARROW);
  }

  function isSendEnabled(send) {
    return !!send && !send.matches(':disabled, [aria-disabled="true"], .ds-button--disabled, .bd74640a');
  }

  function syncComposerState() {
    for (const old of document.querySelectorAll('.' + SEND_READY_CLASS)) {
      if (!quotes.size || !findComposer() || old !== findComposer().send) old.classList.remove(SEND_READY_CLASS);
    }
    const composer = findComposer();
    if (!composer) return;
    if (quotes.size && isSendArrow(composer.send)) composer.send.classList.add(SEND_READY_CLASS);
    else composer.send.classList.remove(SEND_READY_CLASS);
  }

  function sameConversation() {
    if (conversation === location.pathname) return true;
    conversation = location.pathname;
    hidePopup();
    clearQuotes();
    return false;
  }

  function placeQuotes() {
    if (!sameConversation()) return;
    syncComposerState();
    if (!quotes.size) return;
    const composer = findComposer();
    if (!composer) quoteList.remove();
    else if (quoteList.nextElementSibling !== composer.anchor) composer.anchor.before(quoteList);
  }

  function showSelection() {
    selectionFrame = 0;
    sameConversation();
    if (selecting) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) {
      if (document.activeElement !== popup) hidePopup();
      return;
    }

    const range = selection.getRangeAt(0);
    const start = messageFor(range.startContainer);
    const end = messageFor(range.endContainer);
    const text = selection.toString().replace(/\r\n?/g, '\n');
    // Selections may span several messages, as long as both ends are inside conversation content.
    if (!start || !end || !text.trim() || !findComposer()) {
      hidePopup();
      return;
    }

    const caret = range.cloneRange();
    caret.collapse(selection.focusNode === range.startContainer && selection.focusOffset === range.startOffset);
    const rect = [...caret.getClientRects(), ...range.getClientRects()].find(box =>
      box.height > 0 && box.bottom > 0 && box.top < innerHeight && box.right >= 0 && box.left < innerWidth);
    if (!rect) {
      hidePopup();
      return;
    }

    selectedText = text;
    if (!popup.isConnected) document.body.append(popup);
    popup.hidden = false;
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    popup.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
    popup.style.top = `${Math.max(8, Math.min(rect.top >= height + 14 ? rect.top - height - 6 : rect.bottom + 6, innerHeight - height - 8))}px`;
  }

  function messageFor(node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (element?.closest('button, [role="button"], textarea, input, [contenteditable="true"]')) return null;
    return element?.closest('.ds-message') || element?.closest('.ds-markdown');
  }

  function scheduleSelection() {
    if (!selectionFrame) selectionFrame = requestAnimationFrame(showSelection);
  }

  popup.addEventListener('click', () => {
    if (!sameConversation() || !selectedText) return;
    const composer = findComposer();
    if (!composer) return;
    const text = selectedText;
    hidePopup();
    window.getSelection()?.removeAllRanges();

    if (!quotes.has(text)) {
      quotes.add(text);
      const row = document.createElement('div');
      row.className = 'dsq-quote';
      const excerpt = document.createElement('blockquote');
      excerpt.textContent = text;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', labels.remove);
      remove.title = labels.remove;
      remove.addEventListener('click', () => {
        quotes.delete(text);
        row.remove();
        if (!quotes.size) clearQuotes();
        else syncComposerState();
        findComposer()?.field.focus({ preventScroll: true });
      });
      row.append(excerpt, remove);
      quoteList.append(row);
      placeQuotes();
      observer.observe(document.body, { childList: true, subtree: true });
    }
    syncComposerState();
    composer.field.focus({ preventScroll: true });
  });

  function quotePrefix() {
    return [...quotes].map(text => text.split('\n').map(line => `> ${line}`).join('\n')).join('\n\n');
  }

  function sendAfterFill(field) {
    // React enables the send button after processing our input event, usually within a couple frames.
    let frames = 0;
    function attempt() {
      const composer = findComposer();
      if (!composer) return;
      if (isSendArrow(composer.send) && isSendEnabled(composer.send)) {
        if (document.activeElement !== field) field.focus({ preventScroll: true });
        composer.send.click();
        return;
      }
      if (++frames < 90) requestAnimationFrame(attempt);
    }
    requestAnimationFrame(attempt);
  }

  function includeQuotes(event, composer) {
    const { field, send } = composer;
    // DeepSeek gives Send, Stop and Loading the same button class. Check for the send arrow.
    if (field.readOnly || !isSendArrow(send)) return;

    const prefix = quotePrefix();
    if (!field.value.trim()) {
      // A quote alone is enough to send. Intercept the disabled send action, put the quote into
      // the textarea as normal "> ..." markdown, then trigger Send once React enables the button.
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      setTextareaValue.call(field, prefix);
      field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      if (field.value === prefix) {
        clearQuotes();
        field.focus({ preventScroll: true });
        sendAfterFill(field);
      }
      return;
    }

    if (!isSendEnabled(send)) return;
    const payload = `${prefix}\n\n${field.value}`;
    // Use the native setter and input event so React sees the edit before handling the original send event.
    setTextareaValue.call(field, payload);
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    if (field.value === payload) clearQuotes();
    else {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  document.addEventListener('click', event => {
    if (!sameConversation() || !quotes.size) return;
    const composer = findComposer();
    if (composer?.send.contains(event.target)) includeQuotes(event, composer);
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !popup.hidden) hidePopup();
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey ||
        event.isComposing || event.keyCode === 229 || event.defaultPrevented || !sameConversation() || !quotes.size) return;
    const composer = findComposer();
    if (composer?.field === event.target) includeQuotes(event, composer);
  }, true);

  document.addEventListener('selectionchange', scheduleSelection);
  document.addEventListener('pointerdown', event => {
    if (event.target === popup || event.button !== 0) return;
    selecting = true;
    hidePopup();
  }, true);
  document.addEventListener('pointerup', () => {
    if (!selecting) return;
    selecting = false;
    scheduleSelection();
  }, true);
  document.addEventListener('pointercancel', () => { selecting = false; }, true);
  document.addEventListener('scroll', hidePopup, { capture: true, passive: true });
  window.addEventListener('resize', hidePopup);
  window.addEventListener('blur', () => {
    selecting = false;
    hidePopup();
  });
  window.addEventListener('popstate', sameConversation);
})();
