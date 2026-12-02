// Portable project-file helpers shared by the UI and the local Node tests.
(function (root) {
  function encodeBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return root.btoa(binary);
  }

  function decodeBase64(value) {
    const binary = root.atob(value.replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function serializeProjectFile(project, recordingBlob) {
    const portable = JSON.parse(JSON.stringify(project));
    if (recordingBlob) {
      const bytes = new Uint8Array(await recordingBlob.arrayBuffer());
      portable.recordingDataURL = `data:${recordingBlob.type || "audio/webm"};base64,${encodeBase64(bytes)}`;
    }
    return JSON.stringify(portable, null, 2);
  }

  function parseProjectFile(text) {
    const portable = JSON.parse(text);
    if (!portable || typeof portable !== "object" || Array.isArray(portable) ||
        !Array.isArray(portable.tracks) || !Array.isArray(portable.pattern)) {
      throw new Error("This file is not a valid Panda Studio project.");
    }
    const validPattern = portable.pattern.length === 4 && portable.pattern.every(row =>
      Array.isArray(row) && row.length === 16 && row.every(step => typeof step === "boolean")
    );
    const validTracks = portable.tracks.every(track =>
      track && typeof track === "object" && Number.isFinite(track.id) &&
      typeof track.name === "string" && typeof track.type === "string" &&
      Array.isArray(track.clips) && track.clips.every(clip =>
        clip && Number.isInteger(clip.start) && clip.start > 0 &&
        Number.isInteger(clip.length) && clip.length > 0
      ) && (track.melody === undefined || (Array.isArray(track.melody) &&
        track.melody.length === 16 && track.melody.every(note =>
          note === null || (Number.isInteger(note) && note >= 0 && note <= 127)
        )))
    );
    if (!validPattern || !validTracks) {
      throw new Error("The project data is incomplete or damaged.");
    }
    const project = { ...portable };
    let recording = null;
    if (portable.recordingDataURL != null) {
      if (typeof portable.recordingDataURL !== "string") {
        throw new Error("The project recording data is invalid.");
      }
      const match = portable.recordingDataURL.match(/^data:(audio\/[^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
      if (!match) throw new Error("The project recording is not a supported audio file.");
      let bytes;
      try { bytes = decodeBase64(match[2]); }
      catch (_) { throw new Error("The project recording data is damaged."); }
      if (!bytes.length) throw new Error("The project recording is empty.");
      recording = new Blob([bytes], { type: match[1] });
      delete project.recordingDataURL;
    }
    return { project, recording };
  }

  const api = { serializeProjectFile, parseProjectFile };
  root.PandaProjectFiles = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

if (typeof window !== "undefined") window.addEventListener("DOMContentLoaded", () => {
// Portable project files work on desktop and touch devices, and preserve mic audio.
$("downloadProject").addEventListener("click", async () => {
  if (recordingBusy) { alert("Finish recording before downloading."); return; }
  try {
    const json = await PandaProjectFiles.serializeProjectFile(getProject(), recordingBlob);
    const filename = ($("projectName").value || "panda-studio-project")
      .replace(/[^a-z0-9-_]/gi, "_") + ".json";
    downloadBlob(new Blob([json], { type: "application/json" }), filename);
    setStatus("PROJECT DOWNLOADED");
  } catch (error) { alert("Could not download project: " + error.message); }
});

$("importProject").addEventListener("click", () => $("projectFile").click());
$("projectFile").addEventListener("change", async event => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (recordingBusy) {
    alert("Finish recording before importing a project.");
    event.target.value = "";
    return;
  }
  if (!confirm("Replace the current project with this file? Unsaved changes will be lost.")) {
    event.target.value = "";
    return;
  }
  try {
    const imported = PandaProjectFiles.parseProjectFile(await file.text());
    const project = imported.project;
    stopPlayback();
    stopSequencer();
    $("projectName").value = project.name || "Untitled Project";
    $("bpm").value = project.bpm || 120;
    tracks = project.tracks;
    pattern = project.pattern;
    nextTrackId = project.nextTrackId || Math.max(0, ...tracks.map(t => t.id)) + 1;
    recordingBlob = imported.recording;
    showRecording(recordingBlob);
    renderTracks();
    createSequencer();
    setStatus("PROJECT IMPORTED — SAVE TO KEEP");
  } catch (error) {
    alert("Could not import project: " + error.message);
  } finally {
    event.target.value = "";
  }
});


});
