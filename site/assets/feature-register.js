(() => {
  const register = document.getElementById('feature-introduction');
  if (!register) return;
  const replay = register.querySelector('[data-fi-replay]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer;
  const play = () => {
    clearTimeout(timer);
    register.removeAttribute('data-fi-playing');
    if (motion.matches) return;
    // Force style resolution so explicit replay restarts the short animation.
    void register.offsetWidth;
    register.setAttribute('data-fi-playing', '');
    timer = window.setTimeout(() => register.removeAttribute('data-fi-playing'), 1500);
  };
  const sync = () => {
    replay.hidden = motion.matches;
    if (motion.matches) {
      clearTimeout(timer);
      register.removeAttribute('data-fi-playing');
    }
  };
  replay.addEventListener('click', play);
  motion.addEventListener('change', sync);
  sync();
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    }, {threshold: .15});
    observer.observe(register);
  } else {
    play();
  }
})();
