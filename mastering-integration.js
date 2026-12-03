// Intercepts only checked WAV exports; live playback and unchecked exports stay untouched.
(function (root) {
  "use strict";
  if (!root || !root.document) return;

  const required = ["encodeWAV", "downloadBlob", "exportWAV"];
  if (required.some(name => typeof root[name] !== "function")) {
    const toggle = root.document.getElementById("autoMaster");
    if (toggle) { toggle.checked = false; toggle.disabled = true; }
    return;
  }

  let exporting = false;
  root.addEventListener("click", async event => {
    const target = event.target;
    const button = target && typeof target.closest === "function"
      ? target.closest("#exportAudio") : null;
    if (!button) return;
    const toggle = root.document.getElementById("autoMaster");
    if (!toggle || !toggle.checked || exporting) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    exporting = true;
    const toggleWasDisabled = toggle.disabled;
    toggle.disabled = true;
    const originalEncode = root.encodeWAV;
    const originalDownload = root.downloadBlob;
    let downloadStarted = false;
    let downloadTask = Promise.resolve();

    root.encodeWAV = buffer => root.PandaMastering.processBuffer(buffer)
      .then(mastered => originalEncode.call(root, mastered));
    root.downloadBlob = (blob, filename) => {
      if (!blob || typeof blob.then !== "function") {
        throw new Error("Mastering failed; the unmastered WAV was not downloaded.");
      }
      downloadStarted = true;
      downloadTask = Promise.resolve(blob)
        .then(masteredBlob => originalDownload.call(root, masteredBlob, filename));
      return downloadTask;
    };

    try {
      await root.exportWAV();
      if (!downloadStarted) return;
      button.disabled = true;
      button.textContent = "Finishing master...";
      await downloadTask;
      if (typeof root.setStatus === "function") root.setStatus("MASTERED WAV EXPORTED");
    } catch (error) {
      root.alert("Mastering failed: " + error.message);
    } finally {
      root.encodeWAV = originalEncode;
      root.downloadBlob = originalDownload;
      toggle.disabled = toggleWasDisabled;
      button.disabled = false;
      button.textContent = "Export WAV";
      exporting = false;
    }
  }, true);
})(typeof window !== "undefined" ? window : null);
