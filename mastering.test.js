const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  TARGET_PEAK_DBFS, MAX_MAKEUP_DB, configureMasterCompressor, normalizePeak, processBuffer
} = require("./mastering.js");

function bufferOf(...channels) {
  return {
    numberOfChannels: channels.length,
    length: channels[0] ? channels[0].length : 0,
    sampleRate: 44100,
    getChannelData(index) { return channels[index]; }
  };
}

const compressor = {
  threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}
};
assert.equal(configureMasterCompressor(compressor), compressor);
assert.deepEqual(compressor, {
  threshold: { value: -18 }, knee: { value: 6 }, ratio: { value: 3 },
  attack: { value: 0.01 }, release: { value: 0.2 }
});
assert.throws(() => configureMasterCompressor({}), /DynamicsCompressorNode/);

const target = 10 ** (TARGET_PEAK_DBFS / 20);
const mix = bufferOf(Float32Array.from([0.5, -0.25]), Float32Array.from([0.1, -0.95]));
const result = normalizePeak(mix);
assert.ok(Math.abs(result.peakAfter - target) < 1e-6, "loud mix peaks at the -1 dBFS target");
assert.ok(Math.abs(mix.getChannelData(1)[1] + target) < 1e-6, "linked gain preserves stereo balance");
assert.ok(result.gain < 1, "over-target material is attenuated");

const quiet = bufferOf(Float32Array.from([0.001, -0.0005]));
const quietResult = normalizePeak(quiet);
assert.ok(quietResult.gain <= 10 ** (MAX_MAKEUP_DB / 20));
assert.ok(quietResult.gain > 1, "quiet program gets bounded makeup gain");

const silence = bufferOf(Float32Array.from([0, 0, Number.NaN]));
const silenceResult = normalizePeak(silence);
assert.equal(silenceResult.gain, 1, "silence is not boosted");
assert.deepEqual([...silence.getChannelData(0)], [0, 0, 0], "non-finite samples are made safe");

const empty = bufferOf(new Float32Array(0));
assert.equal(normalizePeak(empty).gain, 1, "empty channels do not cause invalid arithmetic");
assert.throws(() => normalizePeak(null), /audio buffer/);

test("processBuffer uses an offline compressor and normalizes the rendered mix", async () => {
  const previous = global.OfflineAudioContext;
  const input = bufferOf(Float32Array.from([0.5, -0.95]));
  let source;
  let compressorNode;
  global.OfflineAudioContext = class {
    constructor(channels, length, sampleRate) {
      assert.equal(channels, 1);
      assert.equal(length, 2);
      assert.equal(sampleRate, 44100);
      this.destination = {};
    }
    createBufferSource() {
      source = { buffer: null, connect() {}, start() {} };
      return source;
    }
    createDynamicsCompressor() {
      compressorNode = { threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect() {} };
      return compressorNode;
    }
    async startRendering() { return source.buffer; }
  };
  try {
    const mastered = await processBuffer(input);
    assert.equal(mastered, input);
    assert.deepEqual(compressorNode, {
      threshold: { value: -18 }, knee: { value: 6 }, ratio: { value: 3 },
      attack: { value: 0.01 }, release: { value: 0.2 }, connect: compressorNode.connect
    });
    const peak = Math.max(...mastered.getChannelData(0).map(Math.abs));
    assert.ok(Math.abs(peak - target) < 1e-6);
  } finally {
    if (previous === undefined) delete global.OfflineAudioContext;
    else global.OfflineAudioContext = previous;
  }
});

console.log("PASS: compressor settings, linked peak target, bounded makeup, silence and invalid input.");
