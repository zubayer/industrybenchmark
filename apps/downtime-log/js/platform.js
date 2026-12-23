// What depends on where the page runs: keeping entries, handing over files and working offline.
const STORE = 'downtime-log';

export const store = {
  read: () => localStorage.getItem(STORE),
  write: (text) => localStorage.setItem(STORE, text),
  /** Keep an unreadable log aside, so nothing is overwritten. */
  setAside: (text) => localStorage.setItem(`${STORE}-unreadable`, text),
  /** Called when another tab saves. */
  onOtherTab: (callback) => window.addEventListener('storage', (event) => { if (event.key === STORE && event.newValue) callback(event.newValue); }),
  about: 'Entries are saved in this browser, on this device, and are never sent anywhere. Clearing the browser’s data deletes them, and Safari can delete them after seven days of use in which this page isn’t opened. The home screen icon described below is meant to avoid that. Back up often.',
};

/** Hands a file over: the share sheet on phones, a download elsewhere. Returns what to tell the person. */
export async function deliver(name, text, type) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return `${name} was handed over.`;
    } catch (error) {
      if (error.name === 'AbortError') return 'Nothing was saved.';
    }
  }
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return `${name} is in your downloads.`;
}

/** Stores the page on the device. Calls `report` with where that stands. */
export async function goOffline(report) {
  if (!('serviceWorker' in navigator)) return report('This browser can’t open the page without a connection.');
  report('Storing the page for use without a connection…');
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    report('Ready to open without a connection on this device.');
    navigator.storage?.persist?.(); // asks the browser not to clear the entries when space runs low
  } catch {
    report('The page could not be stored for use without a connection. It still works online.');
  }
}
