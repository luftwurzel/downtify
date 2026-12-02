// Downtify Link: runs before a page is painted, so that a theme chosen
// in the settings is there from the first frame. The choice itself is
// kept with the other settings; i18n.js leaves this copy of it where a
// page can read it without waiting.
;(() => {
  try {
    const theme = localStorage.getItem('downtify-link-theme')
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.dataset.theme = theme
    }
  } catch {
    // No storage for pages: the theme comes a moment later.
  }
  // A page stays hidden until its texts are in (theme.css). Should that
  // never happen, show it as it is.
  setTimeout(() => {
    document.documentElement.dataset.ready = ''
  }, 1500)
})()
