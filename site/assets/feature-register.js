(() => {
  // A link to a section inside a folded block opens the block first.
  const reveal = () => {
    let id = '';
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
    const target = id && document.getElementById(id);
    const fold = target && target.closest('details.fi-more');
    if (!fold || (fold.open && target !== fold)) return;
    fold.open = true;
    target.scrollIntoView();
  };
  window.addEventListener('hashchange', reveal);
  reveal();
})();
(() => {
  const register = document.getElementById('feature-introduction');
  if (!register) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Play the short ledger sweep once, the first time the register scrolls into view.
  const play = () => {
    register.setAttribute('data-fi-playing', '');
    window.setTimeout(() => register.removeAttribute('data-fi-playing'), 1500);
  };
  if (!('IntersectionObserver' in window)) return play();
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    play();
  }, {threshold: .15});
  observer.observe(register);
})();
