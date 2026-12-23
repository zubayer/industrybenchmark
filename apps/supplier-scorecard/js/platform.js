// What depends on where the page runs: keeping entries, handing over files and printing.
const STORE = 'supplier-scorecard';

export const store = {
  read: () => localStorage.getItem(STORE),
  write: (text) => localStorage.setItem(STORE, text),
  /** Keep an unreadable save aside, so nothing is overwritten. */
  setAside: (text) => localStorage.setItem(`${STORE}-unreadable`, text),
  /** Called when another tab saves. */
  onOtherTab: (callback) => window.addEventListener('storage', (event) => { if (event.key === STORE && event.newValue) callback(event.newValue); }),
  about: 'Entries are saved in this browser, on this device, and this page never sends them anywhere. Clearing the browser’s data deletes them, and Safari can delete them after seven days of use in which this page isn’t opened. Save the suppliers as CSV often, and keep the file somewhere safe.',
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

export const printPage = () => window.print();
