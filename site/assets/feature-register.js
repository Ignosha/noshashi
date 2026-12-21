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
