

(() => {
  const page = window.location.pathname.replace(/\/+$/, "") || "/";

  document.querySelectorAll("footer :is([data-field-path], a[data-nav-link])")
    .forEach(item => {
      const path = item.dataset.fieldPath || item.pathname;
      if (path === page) {
        item.setAttribute("aria-current", "page");
      }
    });
})();