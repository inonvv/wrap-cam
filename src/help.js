// First visit: show the 3-step help screen one time.

const KEY = 'wrapcam-help-seen';

export function showHelpOnFirstVisit() {
  let seen = false;
  try {
    seen = localStorage.getItem(KEY) === '1';
  } catch {
    // Private mode can block storage. Show help again, no harm.
  }
  if (seen) return;

  const help = document.getElementById('help');
  help.hidden = false;
  document.getElementById('help-ok').addEventListener('click', () => {
    help.hidden = true;
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Ignore. Help shows again next visit.
    }
  });
}
