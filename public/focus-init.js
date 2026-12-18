// Bypass Chrome's native Omnibox focus lock on New Tab pages (chrome_url_overrides)
// Only when the user has Auto-Focus enabled in extension settings.
(function () {
  try {
    if (typeof window === 'undefined' || !window.location) return;

    // 1. Only execute in browser extension context (Chrome / Edge / Firefox extension newtab)
    var isExtension =
      window.location.protocol === 'chrome-extension:' ||
      window.location.protocol === 'moz-extension:' ||
      window.location.protocol === 'edge-extension:';

    if (!isExtension) return;

    // Detect if this session is a browser page reload (F5 / Ctrl+R / ⟳ reload button)
    var isReload = false;
    try {
      var navEntries = performance.getEntriesByType('navigation');
      if (navEntries && navEntries.length > 0) {
        isReload = navEntries[0].type === 'reload';
      } else if (window.performance && window.performance.navigation) {
        isReload = window.performance.navigation.type === 1;
      }
    } catch {}

    // On reload, persist reload marker for React and NEVER perform location replace.
    // Chrome does NOT lock omnibox focus on reloaded tabs, and redirecting would
    // wipe out the browser's native reload navigation timing.
    if (isReload) {
      try {
        sessionStorage.setItem('aura_tab_reloaded_once', '1');
      } catch {}
      return;
    }

    var rawSettings = localStorage.getItem('aura_customizer_settings_v1');
    var isAutoFocusEnabled = true;

    if (rawSettings) {
      try {
        var parsed = JSON.parse(rawSettings);
        if (parsed.showSearch === false || parsed.searchAutoFocus === false) {
          isAutoFocusEnabled = false;
        }
      } catch {
        // Fallback to default
      }
    }

    var search = window.location.search || '';
    var params = new URLSearchParams(search);
    var hash = window.location.hash || '';

    // 2. When Auto-Focus is turned OFF by the user:
    // Do NOT redirect. Clean any residual focus parameter so Chrome preserves
    // its native omnibox focus and clean address bar.
    if (!isAutoFocusEnabled) {
      if (params.has('focus')) {
        params.delete('focus');
        var remaining = params.toString();
        var cleanUrl = window.location.pathname + (remaining ? '?' + remaining : '') + hash;
        window.history.replaceState(null, '', cleanUrl);
      }
      return;
    }

    // 3. When Auto-Focus IS enabled on a brand new tab:
    // Only in extension context on initial new tab creation, replace URL once with '?focus=1'
    // to break Chrome's omnibox focus lock and relinquish focus to the page
    if (!params.has('focus')) {
      params.set('focus', '1');
      window.location.replace(window.location.pathname + '?' + params.toString() + hash);
    }
  } catch {
    // Safe fallback
  }
})();
