const assert = require("assert");
const S = require("./speech-core.js");

const EXPECTED_ACTIONS = [
  "doll_rest",
  "doll_wake",
  "dance",
  "dive",
  "run",
  "derp",
  "interact",
  "alarm",
];
const EXPECTED_SKINS = ["base", "crystal_rose", "soul_fighter", "cafe_cuties"];

assert.deepStrictEqual(S.ACTIONS, EXPECTED_ACTIONS);
assert.deepStrictEqual(S.SKINS, EXPECTED_SKINS);

// 1. Every action x skin has 3 non-empty unique lines (96 lines total)
let totalLines = 0;
for (const action of EXPECTED_ACTIONS) {
  const bucket = S.SPEECH_LINES[action];
  assert.ok(bucket, `Missing action: ${action}`);
  for (const skin of EXPECTED_SKINS) {
    const lines = bucket[skin];
    assert.ok(Array.isArray(lines) && lines.length === 3, `Expected 3 lines for ${action}.${skin}`);
    for (const line of lines) {
      assert.strictEqual(typeof line, "string");
      assert.ok(line.trim().length > 0, `Empty line in ${action}.${skin}`);
      totalLines++;
    }
    assert.strictEqual(new Set(lines).size, 3, `Duplicate line in ${action}.${skin}`);
  }
}
assert.strictEqual(totalLines, 96);

// 2. Consecutive picks for the same (action, skin) never repeat back-to-back
const picker = S.createPicker();
for (const action of EXPECTED_ACTIONS) {
  for (const skin of EXPECTED_SKINS) {
    let prev = picker.pickLine(action, skin);
    assert.ok(S.SPEECH_LINES[action][skin].includes(prev));
    for (let i = 0; i < 50; i++) {
      const next = picker.pickLine(action, skin);
      assert.ok(S.SPEECH_LINES[action][skin].includes(next));
      assert.notStrictEqual(next, prev, `Repeated line for ${action}.${skin}: ${next}`);
      prev = next;
    }
  }
}

// 3. Fallbacks: unknown skin falls back to base; unknown action returns ""
const unknownSkinLine = picker.pickLine("interact", "unknown_skin");
assert.ok(S.SPEECH_LINES.interact.base.includes(unknownSkinLine));
assert.strictEqual(picker.pickLine("nonexistent", "base"), "");

console.log("speech-core.test.js: all assertions passed (96 lines verified)");
