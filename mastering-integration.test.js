const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(require.resolve("./mastering-integration.js"), "utf8");

test("checked export masters WAV only, then restores the original helpers", async () => {
  let clickHandler;
  let downloaded;
  let status;
  let prevented = false;
  let stopped = false;
  const button = { disabled: false, textContent: "Export WAV" };
  const toggle = { checked: true, disabled: false };
  const window = {
    document: { getElementById(id) { return id === "autoMaster" ? toggle : button; } },
    addEventListener(type, handler, capture) {
      assert.equal(type, "click");
      assert.equal(capture, true);
      clickHandler = handler;
    },
    PandaMastering: { async processBuffer(buffer) { return "mastered:" + buffer; } },
    encodeWAV(buffer) { return "wav:" + buffer; },
    downloadBlob(blob, filename) { downloaded = { blob, filename }; },
    async exportWAV() {
      this.downloadBlob(this.encodeWAV("rendered"), "song.wav");
    },
    setStatus(value) { status = value; },
    alert(message) { throw new Error(message); }
  };
  const context = vm.createContext({ window });
  vm.runInContext(source, context);

  await clickHandler({
    target: { closest(selector) { return selector === "#exportAudio" ? button : null; } },
    preventDefault() { prevented = true; },
    stopImmediatePropagation() { stopped = true; }
  });

  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.deepEqual(downloaded, { blob: "wav:mastered:rendered", filename: "song.wav" });
  assert.equal(status, "MASTERED WAV EXPORTED");
  assert.equal(toggle.disabled, false);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, "Export WAV");
});
