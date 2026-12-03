// Small, transparent WAV mastering helpers: gentle bus compression is applied
// by the Web Audio graph; this module then applies a safe whole-mix peak target.
(function (root) {
  "use strict";

  const TARGET_PEAK_DBFS = -1;
  const MAX_MAKEUP_DB = 12;

  function configureMasterCompressor(compressor) {
    if (!compressor || !compressor.threshold || !compressor.ratio) {
      throw new TypeError("A Web Audio DynamicsCompressorNode is required.");
    }
    compressor.threshold.value = -18;
    compressor.knee.value = 6;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.2;
    return compressor;
  }

  // Mutates the rendered export buffer. Measure all channels together so the
  // stereo image is preserved and no channel can exceed the ceiling.
  function normalizePeak(buffer) {
    if (!buffer || !Number.isInteger(buffer.numberOfChannels) ||
        buffer.numberOfChannels < 1 || typeof buffer.getChannelData !== "function") {
      throw new TypeError("A non-empty audio buffer is required.");
    }

    const channels = [];
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      if (!samples || typeof samples.length !== "number") {
        throw new TypeError("The audio buffer contains an invalid channel.");
      }
      channels.push(samples);
      for (let i = 0; i < samples.length; i++) {
        const sample = Number.isFinite(samples[i]) ? samples[i] : 0;
        if (Math.abs(sample) > peak) peak = Math.abs(sample);
      }
    }

    // Keep digital silence silent; do not amplify near-silence/noise without limit.
    if (peak < 1e-8) {
      for (const samples of channels) {
        for (let i = 0; i < samples.length; i++) {
          if (!Number.isFinite(samples[i])) samples[i] = 0;
        }
      }
      return { peakBefore: peak, peakAfter: peak, gain: 1, targetDbfs: TARGET_PEAK_DBFS };
    }

    const target = Math.pow(10, TARGET_PEAK_DBFS / 20);
    const requestedGain = target / peak;
    const maxMakeupGain = Math.pow(10, MAX_MAKEUP_DB / 20);
    // Attenuate peaks as needed, but limit makeup gain to avoid lifting noise.
    const gain = peak > target ? requestedGain : Math.min(requestedGain, maxMakeupGain);
    let peakAfter = 0;

    for (const samples of channels) {
      for (let i = 0; i < samples.length; i++) {
        const sample = Number.isFinite(samples[i]) ? samples[i] : 0;
        const processed = Math.max(-target, Math.min(target, sample * gain));
        samples[i] = processed;
        if (Math.abs(processed) > peakAfter) peakAfter = Math.abs(processed);
      }
    }

    return { peakBefore: peak, peakAfter, gain, targetDbfs: TARGET_PEAK_DBFS };
  }

  async function processBuffer(buffer) {
    if (!buffer || !Number.isInteger(buffer.numberOfChannels) ||
        buffer.numberOfChannels < 1 || !Number.isInteger(buffer.length) ||
        buffer.length < 1 || !Number.isFinite(buffer.sampleRate)) {
      throw new TypeError("A valid rendered audio buffer is required.");
    }
    const OfflineContext = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!OfflineContext) throw new Error("Offline audio mastering is not supported in this browser.");
    const offline = new OfflineContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    const compressor = configureMasterCompressor(offline.createDynamicsCompressor());
    source.connect(compressor);
    compressor.connect(offline.destination);
    source.start(0);
    const mastered = await offline.startRendering();
    normalizePeak(mastered);
    return mastered;
  }

  const api = { TARGET_PEAK_DBFS, MAX_MAKEUP_DB, configureMasterCompressor, normalizePeak, processBuffer };
  root.PandaMastering = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
