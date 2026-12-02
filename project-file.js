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
