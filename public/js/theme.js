// Sets the last used theme before anything is drawn, so the page never flashes.
try {
  document.documentElement.dataset.theme = localStorage.getItem('board-theme') === 'light' ? 'light' : 'dark';
} catch (error) {}
