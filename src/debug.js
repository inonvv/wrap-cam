// Loads the Eruda phone console only when the URL has ?debug=1.

export function loadDebugConsole() {
  if (new URLSearchParams(location.search).get('debug') !== '1') return;
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/eruda';
  script.onload = () => window.eruda.init();
  document.head.appendChild(script);
}
