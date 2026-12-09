// ============================================================
// 5. ТЕМА
// ============================================================
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme', theme);
  $themeBtn.innerHTML = theme === 'dark'
    ? '<svg class="icon"><use href="#i-moon"/></svg>'
    : '<svg class="icon"><use href="#i-sun"/></svg>';
  localStorage.setItem(THEME_KEY, theme);
  const d = document.getElementById('hljs-dark');
  const l = document.getElementById('hljs-light');
  if(d) d.disabled = theme !== 'dark';
  if(l) l.disabled = theme !== 'light';
}

function toggleTheme(){
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}
function initTheme(){
  const saved = localStorage.getItem(THEME_KEY);
  if(saved === 'light' || saved === 'dark') applyTheme(saved);
  else {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
  }
}

