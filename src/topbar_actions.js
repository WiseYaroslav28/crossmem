// Shared by the desktop hosts. Each host owns its anchors, badges and positioning.
window.bindCrossmemTopbar = function bindCrossmemTopbar({ buttons, handlers, signal }) {
  const events = new AbortController();
  const labels = new Map();
  const keys = {
    search: 'navSearch', chronicle: 'navMemory', bookmarks: 'chatBookmarksLbl',
    context: 'cmCtxTitle', settings: 'navSettings',
  };
  function dispose() {
    events.abort();
    signal?.removeEventListener('abort', dispose);
  }
  if (signal?.aborted) dispose();
  else signal?.addEventListener('abort', dispose, { once: true });
  for (const key of Object.keys(keys)) {
    const button = buttons[key];
    const handle = handlers[key];
    if (!button || typeof handle !== 'function') continue;
    const activate = event => {
      event.stopPropagation();
      if (!button.disabled && button.getAttribute('aria-disabled') !== 'true') handle(button, event);
    };
    button.addEventListener('click', activate, { signal: events.signal });
    // Native buttons already dispatch click on keyboard activation.
    if (button.tagName !== 'BUTTON' && button.getAttribute('role') === 'button') {
      button.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) activate(event);
      }, { signal: events.signal });
    }
  }
  function setLabel(key, title) {
    const button = buttons[key];
    if (!button || !title) return;
    button.title = title;
    button.setAttribute('aria-label', title);
    labels.set(key, title);
  }
  function setLanguage(lang, shortcut = '', overrides = {}) {
    const dictionary = window.CROSSMEM_I18N?.strings;
    const strings = dictionary?.[lang] || dictionary?.en;
    for (const [key, label] of Object.entries(keys)) {
      const button = buttons[key];
      if (!button) continue;
      // Preserve a dynamic title supplied by the host (e.g. usage or project name).
      if (!overrides[key] && button.title && button.title !== labels.get(key)) continue;
      const text = overrides[key] || strings?.[label] || dictionary?.en?.[label];
      if (text) setLabel(key, key === 'search' && shortcut ? text + ' (' + shortcut + ')' : text);
    }
  }
  return { setLanguage, setLabel, dispose };
};
