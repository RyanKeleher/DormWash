const { test } = require("node:test");
const assert = require("node:assert/strict");
const validateMachineId = require("../../Security/ValidateMachineId");

// Calls the middleware with a fake request/response and reports what happened
function run(id) {
  let statusCode = null;
  let body = null;
  let nextCalled = false;
  const req = { params: { id } };
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { body = data; return this; }
  };
  validateMachineId(req, res, () => { nextCalled = true; });
  return { statusCode, body, nextCalled };
}

test("accepts positive whole-number IDs", () => {
  for (const id of ["1", "5", "123", "99999"]) {
    const result = run(id);
    assert.equal(result.nextCalled, true);
    assert.equal(result.statusCode, null);
  }
});

test("rejects invalid IDs with a 400", () => {
  for (const id of ["0", "007", "abc", "-1", "1.5", "", "5; DROP TABLE"]) {
    const result = run(id);
    assert.equal(result.statusCode, 400);
    assert.deepEqual(result.body, { error: "Invalid machine ID" });
    assert.equal(result.nextCalled, false);
  }
});
