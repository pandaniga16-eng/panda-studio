// ======================================
// PANDA STUDIO - MAIN AUDIO ENGINE
// ======================================

const $ = id => document.getElementById(id);

let audioContext;
let masterGain;
let playing = false;
let beatTimer = null;
let playbackTimer = null;
let recordingBlob = null;
let recordingSource = null;
let recordingBusy = false;
let beatStep = 0;
let sequencerPlaying = false;
let tracks = [];
let nextTrackId = 1;
let melodyTrackId = null;
let mediaRecorder = null;
let recordedChunks = [];
let recordingStream = null;
let recordingURL = null;

const drumNames = ["Kick", "Snare", "Hi-hat", "Clap"];

let pattern = drumNames.map(() => Array(16).fill(false));

const pianoNotes = [
  ["C4", 261.63], ["C#4", 277.18],
  ["D4", 293.66], ["D#4", 311.13],
  ["E4", 329.63], ["F4", 349.23],
  ["F#4", 369.99], ["G4", 392.00],
  ["G#4", 415.30], ["A4", 440.00],
  ["A#4", 466.16], ["B4", 493.88],
  ["C5", 523.25], ["C#5", 554.37]
];

const keyMap = {
  a: 0, w: 1, s: 2, e: 3, d: 4,
  f: 5, t: 6, g: 7, y: 8, h: 9,
  u: 10, j: 11, k: 12, o: 13
};

// ======================================
// AUDIO INITIALIZATION
// ======================================

async function initAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext ||
      window.webkitAudioContext)();

    masterGain = audioContext.createGain();
    masterGain.gain.value = 0.75;
    masterGain.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }

  return audioContext;
}

function setStatus(message) {
  $("status").textContent = "● " + message;
}

// ======================================
// SYNTHESIZER
// ======================================

async function playNote(frequency, duration = 0.4) {
  await initAudio();

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = $("instrument").value;
  oscillator.frequency.setValueAtTime(
    frequency, audioContext.currentTime
  );

  const now = audioContext.currentTime;

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.22, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(
    0.0001, now + duration
  );

  oscillator.connect(gain);
  gain.connect(masterGain);

  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

function createPiano() {
  const piano = $("piano");

  pianoNotes.forEach(([name, frequency], index) => {
    const button = document.createElement("button");

    button.className = "key " +
      (name.includes("#") ? "black" : "");

    button.textContent = name;

    button.addEventListener("pointerdown", () => {
      playNote(frequency);
    });

    piano.appendChild(button);
  });
}

document.addEventListener("keydown", event => {
  if (event.repeat) return;

  if (
    event.target.tagName === "INPUT" ||
    event.target.tagName === "SELECT" ||
    event.target.tagName === "TEXTAREA"
  ) return;

  const index = keyMap[event.key.toLowerCase()];

  if (index !== undefined) {
    playNote(pianoNotes[index][1]);
  }
});

// ======================================
// DRUM SOUNDS
// ======================================

async function playDrum(type, when) {
  await initAudio();

  const now = when ?? audioContext.currentTime;
  const gain = audioContext.createGain();

  gain.connect(masterGain);

  if (type === 0) {
    const osc = audioContext.createOscillator();

    osc.type = "sine";
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.16);

    gain.gain.setValueAtTime(0.8, now);
    gain.gain.exponentialRampToValueAtTime(
      0.001, now + 0.2
    );

    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.21);
    return;
  }

  const duration = type === 2 ? 0.07 : 0.2;
  const buffer = audioContext.createBuffer(
    1,
    Math.floor(audioContext.sampleRate * duration),
    audioContext.sampleRate
  );

  const data = buffer.getChannelData(0);

  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = audioContext.createBufferSource();
  noise.buffer = buffer;

  const filter = audioContext.createBiquadFilter();
  filter.type = type === 2 ? "highpass" : "bandpass";
  filter.frequency.value = type === 2 ? 8500 : 1800;

  noise.connect(filter);
  filter.connect(gain);

  gain.gain.setValueAtTime(
    type === 2 ? 0.25 : 0.4, now
  );

  gain.gain.exponentialRampToValueAtTime(
    0.001, now + duration
  );

  noise.start(now);
}

function createSequencer() {
  const container = $("sequencer");
  container.innerHTML = "";

  drumNames.forEach((name, row) => {
    const line = document.createElement("div");
    line.className = "drum-row";

    const label = document.createElement("span");
    label.className = "drum-name";
    label.textContent = name;
    line.appendChild(label);

    pattern[row].forEach((active, step) => {
      const button = document.createElement("button");

      button.className = "step" + (active ? " active" : "");
      button.title = name + " step " + (step + 1);

      button.addEventListener("click", () => {
        pattern[row][step] = !pattern[row][step];

        button.classList.toggle("active");
      });

      line.appendChild(button);
    });

    container.appendChild(line);
  });
}

$("clearBeats").addEventListener("click", () => {
  pattern = drumNames.map(() => Array(16).fill(false));
  createSequencer();
});

$("playBeats").addEventListener("click", async () => {
  if (sequencerPlaying) {
    stopSequencer();
    return;
  }

  stopPlayback();
  await initAudio();
  sequencerPlaying = true;
  beatStep = 0;

  $("playBeats").textContent = "■ Stop Beats";

  const interval = 60000 /
    Number($("bpm").value || 120) / 4;

  beatTimer = setInterval(() => {
    for (let row = 0; row < 4; row++) {
      if (pattern[row][beatStep]) {
        playDrum(row);
      }
    }

    beatStep = (beatStep + 1) % 16;
  }, interval);
});

function stopSequencer() {
  sequencerPlaying = false;
  clearInterval(beatTimer);
  beatTimer = null;
  $("playBeats").textContent = "▶ Play Beats";
}

// ======================================
// TRACK MANAGEMENT
// ======================================

function addTrack(type = "Synth") {
  const track = {
    id: nextTrackId++,
    name: type + " " + tracks.filter(t => t.name.startsWith(type)).length,
    type,
    muted: false,
    solo: false,
    volume: 0.75,
    clips: [{ start: 1, length: 2 }]
  };

  tracks.push(track);
  renderTracks();
}

function renderTracks() {
  renderMelodyEditor();
  const container = $("tracks");
  container.innerHTML = "";

  if (tracks.length === 0) {
    container.innerHTML =
      '<div style="padding:25px;color:#999;text-align:center">Your studio is empty. Add an instrument to start creating.</div>';
    return;
  }

  tracks.forEach(track => {
    const row = document.createElement("div");
    row.className = "track-row";

    const info = document.createElement("div");
    info.className = "track-info";

    info.innerHTML = `
      <strong>${escapeHTML(track.name)}</strong>
      <small>${escapeHTML(track.type)}</small>
      <div class="track-controls">
        <button class="${track.muted ? "active" : ""}" data-action="mute">M</button>
        <button class="${track.solo ? "active" : ""}" data-action="solo">S</button>
        <button data-action="delete">×</button>
      </div>
    `;

    info.querySelectorAll("button").forEach(button => {
      button.addEventListener("click", () => {
        const action = button.dataset.action;

        if (action === "mute") track.muted = !track.muted;
        if (action === "solo") track.solo = !track.solo;

        if (action === "delete") {
          tracks = tracks.filter(t => t.id !== track.id);
        }

        renderTracks();
      });
    });

    const lane = document.createElement("div");
    lane.className = "track-lane";

    track.clips.forEach(clip => {
      const block = document.createElement("div");
      block.className = "clip " + track.type.toLowerCase();

      block.style.gridColumn =
        `${clip.start} / span ${clip.length}`;

      block.textContent = track.name;

      block.title = "Click to remove this clip";

      block.addEventListener("click", () => {
        track.clips = track.clips.filter(c => c !== clip);
        renderTracks();
      });

      lane.appendChild(block);
    });

    row.appendChild(info);
    row.appendChild(lane);
    container.appendChild(row);
  });
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

document.querySelectorAll("[data-add]").forEach(button => {
  button.addEventListener("click", () => {
    addTrack(button.dataset.add);
  });
});

$("addTrack").addEventListener("click", () => {
  addTrack("Synth");
});

// Original 16-step drum loops. Rows are kick, snare, hi-hat and clap.
const drumLoops = {
  afro:   [[0, 6, 10, 14], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [7, 15]],
  hiphop: [[0, 7, 10], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14, 15], [12]],
  dance:  [[0, 4, 8, 12], [4, 12], [2, 6, 10, 14], [4, 12]],
  chill:  [[0, 10], [4, 12], [0, 4, 8, 12], [12]],
  reggae: [[6, 14], [4, 12], [2, 6, 10, 14], [7, 15]],
  afro2: [[0, 3, 6, 10, 14], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [3, 7, 11, 15]],
  piano: [[0, 6, 10], [4, 12], [0, 3, 6, 8, 11, 14], [4, 12, 15]],
  dancehall: [[0, 3, 10], [4, 12], [2, 6, 10, 14], [7, 15]],
  trap: [[0, 7, 10, 15], [8], [0, 2, 4, 5, 6, 8, 10, 11, 12, 14, 15], [8]],
  house: [[0, 4, 8, 12], [4, 12], [2, 6, 10, 14], [7, 12, 15]],
  rnb: [[0, 6, 11], [4, 12], [0, 2, 5, 6, 8, 10, 13, 14], [12]],
  rock: [[0, 8, 10], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [4, 12]],
  bongo: [[0, 3, 8, 11], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [6, 14]]
};

document.querySelectorAll("[data-loop]").forEach(button => {
  button.addEventListener("click", () => {
    const loop = drumLoops[button.dataset.loop];
    if (!loop) return;
    const replacement = loop.map(steps => Array.from({ length: 16 }, (_, i) => steps.includes(i)));
    const changed = JSON.stringify(replacement) !== JSON.stringify(pattern);
    if (changed && pattern.some(row => row.some(Boolean)) &&
        !confirm("Replace the current drum pattern with " + button.textContent + "? Save your project first to keep the current pattern.")) return;
    pattern = replacement;
    if (!tracks.some(track => track.type === "Drums")) addTrack("Drums");
    createSequencer();
    $("drumPanel").hidden = false;
    $("drumPanel").scrollIntoView({ behavior: "smooth" });
    setStatus(button.textContent.toUpperCase() + " LOOP READY");
  });
});

// Original one-bar melodic patterns, MIDI note numbers on 16 steps.
const melodicLoops = {
  bright: { name: "Bright Keys", wave: "triangle", notes: [60,null,64,null,67,null,72,null,71,null,67,null,64,null,62,null] },
  afro:   { name: "Afro Melody", wave: "sine", notes: [60,null,64,67,null,null,69,null,67,null,64,62,null,null,67,null] },
  dream:  { name: "Dreamy Keys", wave: "sine", notes: [69,null,null,null,72,null,76,null,74,null,null,null,72,null,67,null] },
  bass:   { name: "Bass Bounce", wave: "sawtooth", notes: [48,null,null,48,null,55,null,null,57,null,55,null,52,null,55,null] },
  retro:  { name: "Retro Arp", wave: "square", notes: [60,null,64,null,67,null,72,null,67,null,64,null,62,null,67,null] },
  sunrise: { name: "Afro Sunrise", wave: "triangle", notes: [64,null,67,69,null,67,null,64,62,null,64,null,67,null,72,null] },
  moonlight: { name: "Moonlight Keys", wave: "sine", notes: [69,null,72,null,76,null,null,74,72,null,71,null,69,null,64,null] },
  mellow: { name: "Mellow Piano", wave: "triangle", notes: [60,null,null,64,67,null,64,null,62,null,null,65,69,null,67,null] },
  highlife: { name: "Highlife Lead", wave: "triangle", notes: [67,null,69,72,null,69,67,null,64,67,null,69,72,null,67,null] },
  nightbass: { name: "Night Bass", wave: "sine", notes: [45,null,null,45,52,null,55,null,53,null,null,52,48,null,52,null] },
  bells: { name: "Soft Bells", wave: "sine", notes: [72,null,76,null,null,79,null,76,74,null,null,72,null,69,null,67] },
  arpeggio: { name: "Dance Arp", wave: "sawtooth", notes: [60,64,67,72,67,64,67,72,62,65,69,74,69,65,69,74] },
  soul: { name: "Soul Melody", wave: "triangle", notes: [64,null,67,null,69,null,67,64,62,null,60,null,62,64,null,67] }
};

function renderMelodyEditor() {
  const available = tracks.filter(t => t.type === "Melody" && Array.isArray(t.melody));
  if (!available.some(t => t.id === melodyTrackId)) melodyTrackId = available[0]?.id ?? null;
  const track = available.find(t => t.id === melodyTrackId);
  const chooser = $("melodyTrack");
  chooser.replaceChildren();
  available.forEach(t => {
    const option = document.createElement("option");
    option.value = t.id;
    option.textContent = t.name;
    chooser.appendChild(option);
  });
  chooser.disabled = !track;
  $("melodySound").disabled = !track;
  $("melodyEmpty").hidden = !!track;
  $("melodySteps").replaceChildren();
  if (!track) return;
  chooser.value = String(track.id);
  $("melodySound").value = track.waveform || "triangle";
  for (let step = 0; step < 16; step++) {
    const label = document.createElement("label");
    label.className = "melody-step";
    label.append("Step " + (step + 1));
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Melody step " + (step + 1));
    const rest = document.createElement("option");
    rest.value = "";
    rest.textContent = "Rest";
    select.appendChild(rest);
    const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
    for (let midi = 36; midi <= 84; midi++) {
      const option = document.createElement("option");
      option.value = String(midi);
      option.textContent = names[midi % 12] + (Math.floor(midi / 12) - 1);
      select.appendChild(option);
    }
    select.value = track.melody[step] == null ? "" : String(track.melody[step]);
    select.addEventListener("change", () => {
      track.melody[step] = select.value === "" ? null : Number(select.value);
    });
    label.appendChild(select);
    $("melodySteps").appendChild(label);
  }
}

$("melodyTrack").addEventListener("change", event => {
  melodyTrackId = Number(event.target.value);
  renderMelodyEditor();
});
$("melodySound").addEventListener("change", event => {
  const track = tracks.find(t => t.id === melodyTrackId && t.type === "Melody");
  if (track) track.waveform = event.target.value;
});

document.querySelectorAll("[data-melody]").forEach(button => {
  button.addEventListener("click", () => {
    const preset = melodicLoops[button.dataset.melody];
    if (!preset) return;
    const track = {
      id: nextTrackId++, name: preset.name, type: "Melody", muted: false,
      solo: false, volume: 0.75, clips: [{ start: 1, length: 8 }],
      melody: [...preset.notes], waveform: preset.wave
    };
    tracks.push(track);
    melodyTrackId = track.id;
    renderTracks();
    $("melodyPanel").scrollIntoView({ behavior: "smooth" });
    setStatus(preset.name.toUpperCase() + " ADDED");
  });
});

function playMelodyNote(midi, duration, waveform, volume) {
  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = waveform || "triangle";
  oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.18 * volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}

// ======================================
// TRANSPORT AND ARRANGEMENT PLAYBACK
// ======================================

async function startPlayback() {
  if (playing) return;
  if (recordingBusy) { alert("Finish recording before playing."); return; }
  stopSequencer();
  await initAudio();
  let recordingBuffer = null;
  if (recordingBlob) {
    try { recordingBuffer = await audioContext.decodeAudioData(await recordingBlob.arrayBuffer()); }
    catch (error) { alert("Cannot play this recording: " + error.message); return; }
  }

  playing = true;
  beatStep = 0;

  $("playButton").textContent = "▶ PLAYING";
  setStatus("PLAYING");

  const bpm = Math.max(40, Math.min(
    240, Number($("bpm").value) || 120
  ));

  const interval = 60000 / bpm / 4;
  let elapsedSteps = 0;

  if (recordingBuffer) {
    recordingSource = audioContext.createBufferSource();
    recordingSource.buffer = recordingBuffer;
    recordingSource.connect(masterGain);
    recordingSource.start();
  }
  const totalSteps = Math.max(128, recordingBuffer ? Math.ceil(recordingBuffer.duration * bpm * 4 / 60) : 0);
  playbackTimer = setInterval(() => {
    const hasSolo = tracks.some(t => t.solo);
    const step = elapsedSteps % 16;

    // Drum pattern
    for (let row = 0; row < 4; row++) {
      if (pattern[row][step]) {
        const drumsAllowed = tracks.some(t =>
          t.type === "Drums" &&
          !t.muted &&
          (!hasSolo || t.solo)
        );

        if (drumsAllowed) playDrum(row);
      }
    }

    // Basic musical track playback
    tracks.forEach(track => {
      if (track.muted || (hasSolo && !track.solo)) return;

      const active = track.clips.some(clip => {
        const start = (clip.start - 1) * 16;
        const end = start + clip.length * 16;

        return elapsedSteps >= start &&
          elapsedSteps < end;
      });

      if (!active) return;

      if (track.type === "Melody" && Array.isArray(track.melody)) {
        const midi = track.melody[step];
        if (midi != null) playMelodyNote(midi, interval / 1000 * 1.6, track.waveform, track.volume);
      }

      if (track.type === "Synth") {
        if (step % 4 === 0) {
          playNote(261.63 * Math.pow(2, step / 16));
        }
      }

      if (track.type === "Bass" && step % 4 === 0) {
        playNote(82.41, 0.3);
      }
    });

    elapsedSteps++;

    if (elapsedSteps >= totalSteps) {
      stopPlayback();
    }

  }, interval);
}

function stopPlayback() {
  playing = false;
  clearInterval(playbackTimer);
  playbackTimer = null;
  if (recordingSource) {
    try { recordingSource.stop(); } catch (_) {}
    recordingSource.disconnect();
    recordingSource = null;
  }

  $("playButton").textContent = "▶ PLAY";
  setStatus("READY");
}

$("playButton").addEventListener("click", startPlayback);
$("stopButton").addEventListener("click", stopPlayback);

// ======================================
// MASTER VOLUME
// ======================================

$("masterVolume").addEventListener("input", event => {
  if (masterGain) {
    masterGain.gain.setTargetAtTime(
      Number(event.target.value) / 100,
      audioContext.currentTime,
      0.02
    );
  }
});

// ======================================
// MICROPHONE RECORDING
// ======================================

function showRecording(blob) {
  if (recordingURL) URL.revokeObjectURL(recordingURL);
  recordingURL = null;
  const player = $("recordedAudio");
  player.removeAttribute("src");
  player.load();
  if (!blob) {
    $("recordStatus").textContent = "Microphone not recording.";
    return;
  }
  recordingURL = URL.createObjectURL(blob);
  player.src = recordingURL;
  $("recordStatus").textContent = "Recording added at the start of the song. Save the project to keep it.";
  const download = document.createElement("a");
  download.href = recordingURL;
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
  download.download = "panda-recording." + ext;
  download.textContent = " Download Recording";
  download.style.color = "#bba3ff";
  $("recordStatus").appendChild(download);
}

$("startRecording").addEventListener("click", async () => {
  if (recordingBusy) return;
  if (recordingBlob && !confirm("Replace your current recording? Save it first if you want to keep it.")) return;
  recordingBusy = true;
  $("startRecording").disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error("Microphone recording is not supported here.");
    }
    stopPlayback();
    stopSequencer();
    recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const preferred = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    const recorder = new MediaRecorder(recordingStream, preferred ? { mimeType: preferred } : {});
    mediaRecorder = recorder;
    recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
    recorder.onstop = () => {
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) throw new Error("No audio was captured. The previous recording was kept.");
        recordingBlob = blob;
        showRecording(recordingBlob);
      } catch (error) {
        $("recordStatus").textContent = "Recording error: " + error.message;
      } finally {
        if (recordingStream) recordingStream.getTracks().forEach(track => track.stop());
        recordingStream = null;
        recordingBusy = false;
        $("startRecording").disabled = false;
        $("stopRecording").disabled = true;
      }
    };
    recorder.onerror = event => {
      $("recordStatus").textContent = "Recording error: " + (event.error?.message || "Recording stopped unexpectedly.");
    };
    recorder.start();
    $("stopRecording").disabled = false;
    $("recordStatus").textContent = "● Recording...";
  } catch (error) {
    if (recordingStream) recordingStream.getTracks().forEach(track => track.stop());
    recordingStream = null;
    recordingBusy = false;
    $("startRecording").disabled = false;
    $("stopRecording").disabled = true;
    $("recordStatus").textContent = "Recording error: " + error.message;
  }
});

$("stopRecording").addEventListener("click", () => {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    $("stopRecording").disabled = true;
    $("recordStatus").textContent = "Finishing recording...";
    mediaRecorder.stop();
  }
});

// ======================================
// PROJECT SAVE AND LOAD
// ======================================

function getProject() {
  return {
    name: $("projectName").value,
    bpm: Number($("bpm").value),
    tracks,
    pattern,
    nextTrackId
  };
}

function openProjectDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("pandaStudio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Storage is blocked by another tab."));
  });
}

async function saveProject() {
  if (recordingBusy) { alert("Finish recording before saving."); return; }
  let db;
  try {
    db = await openProjectDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("projects", "readwrite");
      tx.objectStore("projects").put({ project: getProject(), recording: recordingBlob }, "current");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Save cancelled."));
    });
    setStatus("PROJECT SAVED");
  } catch (error) {
    alert("Could not save project: " + error.message);
  } finally { if (db) db.close(); }
}

async function loadProject() {
  if (recordingBusy) { alert("Finish recording before loading."); return; }
  let db;
  try {
    db = await openProjectDB();
    let saved = await new Promise((resolve, reject) => {
      const tx = db.transaction("projects", "readonly");
      const request = tx.objectStore("projects").get("current");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!saved) {
      const legacy = localStorage.getItem("pandaStudioProject");
      if (legacy) saved = { project: JSON.parse(legacy), recording: null };
    }
    if (!saved || !saved.project) { alert("No saved Panda Studio project was found."); return; }
    const project = saved.project;
    stopPlayback();
    stopSequencer();
    $("projectName").value = project.name || "Untitled Project";
    $("bpm").value = project.bpm || 120;
    tracks = Array.isArray(project.tracks) ? project.tracks : [];
    pattern = Array.isArray(project.pattern) ? project.pattern : drumNames.map(() => Array(16).fill(false));
    nextTrackId = project.nextTrackId || Math.max(0, ...tracks.map(t => t.id)) + 1;
    recordingBlob = saved.recording instanceof Blob ? saved.recording : null;
    showRecording(recordingBlob);
    renderTracks();
    createSequencer();
    setStatus("PROJECT LOADED");
  } catch (error) {
    alert("The saved project could not be loaded: " + error.message);
  } finally { if (db) db.close(); }
}

$("saveProject").addEventListener("click", saveProject);
$("loadProject").addEventListener("click", loadProject);

// Project JSON includes the recording for safekeeping; Load restores the local save.
$("saveProject").addEventListener("contextmenu", async event => {
  event.preventDefault();
  if (recordingBusy) { alert("Finish recording before downloading."); return; }
  try {
    const project = getProject();
    if (recordingBlob) {
      project.recordingDataURL = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(recordingBlob);
      });
    }
    downloadBlob(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), "panda-studio-project.json");
  } catch (error) { alert("Could not download project: " + error.message); }
});

// ======================================
// NEW PROJECT
// ======================================

$("newProject").addEventListener("click", () => {
  if (recordingBusy) { alert("Finish recording before starting a new project."); return; }
  if (!confirm("Start a new project? Unsaved changes will be lost.")) {
    return;
  }

  stopPlayback();
  stopSequencer();

  tracks = [];
  nextTrackId = 1;
  recordingBlob = null;
  showRecording(null);
  pattern = drumNames.map(() => Array(16).fill(false));

  $("projectName").value = "Untitled Project";
  $("bpm").value = 120;

  renderTracks();
  createSequencer();
});

// ======================================
// WAV EXPORT
// Renders the sequenced arrangement
// ======================================

function encodeWAV(buffer) {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;

  const dataSize = frames * channels * bytesPerSample;
  const output = new ArrayBuffer(44 + dataSize);
  const view = new DataView(output);

  function writeString(offset, string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;

  for (let i = 0; i < frames; i++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(
        1, buffer.getChannelData(channel)[i]
      ));

      view.setInt16(
        offset,
        sample < 0 ? sample * 32768 : sample * 32767,
        true
      );

      offset += 2;
    }
  }

  return new Blob([output], { type: "audio/wav" });
}

async function exportWAV() {
  if (recordingBusy) { alert("Finish recording before exporting."); return; }
  const button = $("exportAudio");
  button.disabled = true;
  button.textContent = "Rendering...";

  try {
    const bpm = Math.max(40, Math.min(
      240, Number($("bpm").value) || 120
    ));

    const secondsPerBeat = 60 / bpm;
    const sampleRate = 44100;
    let recordedBuffer = null;
    if (recordingBlob) {
      const decoder = new OfflineAudioContext(1, 1, sampleRate);
      try { recordedBuffer = await decoder.decodeAudioData(await recordingBlob.arrayBuffer()); }
      catch (error) { throw new Error("This browser cannot decode the microphone recording. " + error.message); }
    }
    const totalSeconds = Math.max(secondsPerBeat * 4 * 8 + 1, recordedBuffer ? recordedBuffer.duration + 1 : 0);

    const offline = new OfflineAudioContext(
      2,
      Math.ceil(sampleRate * totalSeconds),
      sampleRate
    );

    const master = offline.createGain();
    master.gain.value =
      Number($("masterVolume").value) / 100;
    master.connect(offline.destination);
    if (recordedBuffer) {
      const source = offline.createBufferSource();
      source.buffer = recordedBuffer;
      source.connect(master);
      source.start(0);
    }

    function offlineNote(freq, start, duration, waveform, volume) {
      const osc = offline.createOscillator();
      const gain = offline.createGain();

      osc.type = waveform;
      osc.frequency.value = freq;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(
        volume, start + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001, start + duration
      );

      osc.connect(gain);
      gain.connect(master);

      osc.start(start);
      osc.stop(start + duration + 0.03);
    }

    function offlineDrum(type, start) {
      const duration = type === 2 ? 0.07 : 0.2;
      const gain = offline.createGain();
      gain.connect(master);

      if (type === 0) {
        const osc = offline.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, start);
        osc.frequency.exponentialRampToValueAtTime(
          40, start + 0.16
        );
        gain.gain.setValueAtTime(0.8, start);
        gain.gain.exponentialRampToValueAtTime(
          0.001, start + 0.2
        );
        osc.connect(gain);
        osc.start(start);
        osc.stop(start + 0.21);
        return;
      }

      const buffer = offline.createBuffer(
        1,
        Math.ceil(sampleRate * duration),
        sampleRate
      );

      const data = buffer.getChannelData(0);

      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = offline.createBufferSource();
      const filter = offline.createBiquadFilter();

      noise.buffer = buffer;
      filter.type = type === 2 ? "highpass" : "bandpass";
      filter.frequency.value = type === 2 ? 8500 : 1800;

      noise.connect(filter);
      filter.connect(gain);

      gain.gain.setValueAtTime(0.4, start);
      gain.gain.exponentialRampToValueAtTime(
        0.001, start + duration
      );

      noise.start(start);
    }

    const hasSolo = tracks.some(t => t.solo);

    for (let step = 0; step < 128; step++) {
      const time = step * secondsPerBeat / 4;
      const bar = Math.floor(step / 16) + 1;
      const localStep = step % 16;

      const drumActive = tracks.some(t =>
        t.type === "Drums" &&
        !t.muted &&
        (!hasSolo || t.solo)
      );

      if (drumActive) {
        for (let row = 0; row < 4; row++) {
          if (pattern[row][localStep]) {
            offlineDrum(row, time);
          }
        }
      }

      tracks.forEach(track => {
        if (track.muted || (hasSolo && !track.solo)) return;

        const active = track.clips.some(clip =>
          step >= (clip.start - 1) * 16 &&
          step < (clip.start - 1 + clip.length) * 16
        );

        if (!active) return;
        if (track.type === "Melody" && Array.isArray(track.melody)) {
          const midi = track.melody[localStep];
          if (midi != null) offlineNote(440 * Math.pow(2, (midi - 69) / 12), time, secondsPerBeat / 4 * 1.6, track.waveform || "triangle", 0.18 * track.volume);
        }
        if (localStep % 4 !== 0) return;

        if (track.type === "Synth") {
          offlineNote(
            261.63 * Math.pow(2, localStep / 16),
            time, 0.35, "triangle", 0.18 * track.volume
          );
        }

        if (track.type === "Bass") {
          offlineNote(
            82.41, time, 0.35, "sawtooth",
            0.18 * track.volume
          );
        }
      });
    }

    const rendered = await offline.startRendering();
    const wav = encodeWAV(rendered);

    downloadBlob(
      wav,
      ($("projectName").value || "panda-studio")
        .replace(/[^a-z0-9-_]/gi, "_") + ".wav"
    );

    setStatus("WAV EXPORTED");
  } catch (error) {
    alert("Export failed: " + error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Export WAV";
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

$("exportAudio").addEventListener("click", exportWAV);

// ======================================
// PANEL CONTROLS
// ======================================

$("openPiano").addEventListener("click", () => {
  $("pianoPanel").hidden = false;
  $("pianoPanel").scrollIntoView({ behavior: "smooth" });
});

$("openDrums").addEventListener("click", () => {
  $("drumPanel").hidden = false;
  $("drumPanel").scrollIntoView({ behavior: "smooth" });
});

$("recordButton").addEventListener("click", () => {
  document.querySelector(".recording-panel").scrollIntoView({
    behavior: "smooth"
  });
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    const panel = $(button.dataset.close);
    panel.hidden = true;
  });
});

// ======================================
// STARTUP
// ======================================

createPiano();
createSequencer();
renderTracks();

console.log("🐼 PANDA STUDIO is ready!");
