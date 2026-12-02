const assert = require("node:assert/strict");
const { serializeProjectFile, parseProjectFile } = require("./project-file.js");

(async () => {
  const project = {
    name: "Test Song",
    bpm: 96,
    tracks: [{ id: 3, name: "Test Melody", type: "Melody", clips: [{ start: 1, length: 2 }], melody: [60, ...Array(15).fill(null)] }],
    pattern: Array.from({ length: 4 }, (_, row) => Array.from({ length: 16 }, (_, step) => row === 0 && step === 0)),
    nextTrackId: 4
  };
  const sourceAudio = new Blob([Uint8Array.from([0, 1, 127, 128, 255])], {
    type: "audio/webm;codecs=opus"
  });

  const json = await serializeProjectFile(project, sourceAudio);
  const decoded = parseProjectFile(json);
  assert.deepEqual(decoded.project, project);
  assert.equal(decoded.recording.type, "audio/webm");
  assert.deepEqual(
    [...new Uint8Array(await decoded.recording.arrayBuffer())],
    [...new Uint8Array(await sourceAudio.arrayBuffer())],
    "recording bytes survive project-file round trip"
  );

  const withoutAudio = parseProjectFile(await serializeProjectFile(project, null));
  assert.deepEqual(withoutAudio.project, project);
  assert.equal(withoutAudio.recording, null);
  assert.throws(() => parseProjectFile("{}"), /valid Panda Studio project/);
  assert.throws(() => parseProjectFile(JSON.stringify({ ...project, pattern: [[true]] })), /incomplete or damaged/);
  assert.throws(() => parseProjectFile(JSON.stringify({ ...project, recordingDataURL: "data:text/plain;base64,QQ==" })), /supported audio file/);

  console.log("PASS: portable project JSON round-trips project and audio; rejects invalid files.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
