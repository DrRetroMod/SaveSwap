// Gives the page the same “save”, “copy”, “update” and “theme” hooks the Mac app has, backed by Main.java.
(() => {
  const waiting = new Map(); let next = 0;
  window.androidSaved = (id, ok) => { waiting.get(id)?.(ok); waiting.delete(id); };
  window.androidAnswer = window.androidSaved;
  window.webkit = { messageHandlers: {
    save: { postMessage: ({ name, data }) => new Promise((done) => { next += 1; waiting.set(next, done); Android.save(next, name, data); }) },
    update: { postMessage: (name) => new Promise((done) => { next += 1; waiting.set(next, done); Android.update(next, name); }) },
    theme: { postMessage: async (mode) => { Android.theme(mode); return true; } },
    second: { has: () => Android.hasSecond(), close: () => Android.closeSecond() },
    copy: { postMessage: async (text) => { Android.copy(text); return true; } },
  } };
  // Files that Android hands over: one save, or everything in a folder.
  window.androidOpened = (folder) => {
    const files = JSON.parse(Android.names()).map((name, i) => ({ name, data: Android.data(i) })); Android.clear();
    if (folder) window.openSaveFolder(folder, files); else if (files.length) window.openSave(files[0].name, files[0].data);
  };
  // A web view cannot pick folders, so the button opens Android’s folder picker.
  document.addEventListener('DOMContentLoaded', () => { const works = typeof window.openSave === 'function'; if (works) document.getElementById('folder').click = () => Android.pickFolder(); Android.ready(works); });
})();
