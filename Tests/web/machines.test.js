// Tests for the machine list: machines.js, GET /machines/all and the Hall page
// (appComponents/hall.html, shown at "/hall").
// Run with: npm test   (from the repo root)   or   npm run test:hall

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServer, getPage, pageFunction } = require("./helpers");
const {
  MACHINES, CYCLE_SECONDS, statusAt, createMachineStore, isValidMachine, summarize,
} = require("../../machines");

let server;
let html;

before(async () => {
  server = await startServer(4104);
  ({ html } = await getPage(server.base, "/hall"));
});

after(() => server && server.stop());

// A machine store saved to a new temporary file, for testing without a server.
// Times are passed in (T0, T0 + ...), so results don't depend on when tests run.
const T0 = 1_800_000_000_000;
const minutes = (n) => n * 60 * 1000;
function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dormwash-machines-"));
  const file = path.join(dir, "machines.json");
  return { store: createMachineStore(file), file, dir };
}

// ----- The machines -----

test("there are 4 washers and 4 dryers, named and numbered in order", () => {
  assert.deepEqual(MACHINES.map((m) => `${m.id} ${m.name}`), [
    "W1 Washer 1", "W2 Washer 2", "W3 Washer 3", "W4 Washer 4",
    "D1 Dryer 1", "D2 Dryer 2", "D3 Dryer 3", "D4 Dryer 4",
  ]);
});

test("machine names are all different", () => {
  const names = MACHINES.map((m) => m.name);
  assert.equal(new Set(names).size, names.length);
});

test("machine ids are all different", () => {
  const ids = MACHINES.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("a washer cycle is 30 minutes and a dryer cycle is 45 minutes", () => {
  assert.deepEqual(CYCLE_SECONDS, { washer: 1800, dryer: 2700 });
});

test("every machine starts free", () => {
  const { store, dir } = tempStore();
  try {
    assert.deepEqual(summarize(store.list(T0)), { free: 8, running: 0, done: 0 });
    for (const m of store.list(T0)) assert.ok(isValidMachine(m), JSON.stringify(m));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ----- Start, Picked Up, Cancel -----

test("Start runs a washer for 30:00, counting down, then it's done", () => {
  const { store, dir } = tempStore();
  try {
    const { machine } = store.start("W2", T0);
    assert.equal(machine.status, "running");
    assert.equal(machine.remainingSeconds, 1800);
    assert.equal(machine.totalSeconds, 1800);
    assert.equal(store.get("W2", T0 + 10_000).remainingSeconds, 1790);
    assert.ok(isValidMachine(store.get("W2", T0 + 10_000)));
    assert.equal(store.get("W2", T0 + minutes(30) - 1).status, "running");
    assert.equal(store.get("W2", T0 + minutes(30)).status, "done");
    assert.equal(store.get("W2", T0 + minutes(30)).remainingSeconds, undefined);
    // Other machines aren't touched
    assert.equal(store.get("W1", T0).status, "free");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Start runs a dryer for 45:00", () => {
  const { store, dir } = tempStore();
  try {
    assert.equal(store.start("D3", T0).machine.remainingSeconds, 2700);
    assert.equal(store.get("D3", T0 + minutes(44)).status, "running");
    assert.equal(store.get("D3", T0 + minutes(45)).status, "done");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a done machine stays done until someone taps Picked Up", () => {
  const { store, dir } = tempStore();
  try {
    store.start("W1", T0);
    assert.equal(store.get("W1", T0 + minutes(600)).status, "done");
    const { machine } = store.pickUp("W1", T0 + minutes(600));
    assert.equal(machine.status, "free");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Cancel stops a running machine and makes it free", () => {
  const { store, dir } = tempStore();
  try {
    store.start("D1", T0);
    assert.equal(store.cancel("D1", T0 + minutes(5)).machine.status, "free");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("each button only works in the right state", () => {
  const { store, dir } = tempStore();
  try {
    // Free: no Picked Up, no Cancel
    assert.deepEqual(store.pickUp("W1", T0), { error: "Washer 1 is already empty.", code: 409 });
    assert.deepEqual(store.cancel("W1", T0), { error: "Washer 1 isn't running.", code: 409 });
    // Running: no Start, no Picked Up
    store.start("W1", T0);
    assert.deepEqual(store.start("W1", T0 + 1000), { error: "Washer 1 is already running.", code: 409 });
    assert.deepEqual(store.pickUp("W1", T0 + 1000), { error: "Washer 1 isn't finished yet.", code: 409 });
    // Done: no Start, no Cancel
    const later = T0 + minutes(31);
    assert.deepEqual(store.start("W1", later), { error: "Washer 1 still has laundry in it. Tap Picked Up first.", code: 409 });
    assert.deepEqual(store.cancel("W1", later), { error: "Washer 1 isn't running.", code: 409 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("unknown machines are reported as not found", () => {
  const { store, dir } = tempStore();
  try {
    for (const action of ["start", "pickUp", "cancel"]) {
      assert.deepEqual(store[action]("ZZ9", T0), { error: "Machine not found.", code: 404 });
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("machine states are saved, so a restart keeps them", () => {
  const { store, file, dir } = tempStore();
  try {
    store.start("W3", T0);
    store.start("D2", T0);
    store.cancel("D2", T0 + 1000);
    const reloaded = createMachineStore(file);
    assert.equal(reloaded.get("W3", T0 + minutes(10)).status, "running");
    assert.equal(reloaded.get("W3", T0 + minutes(10)).remainingSeconds, 1200);
    assert.equal(reloaded.get("D2", T0 + minutes(10)).status, "free");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a broken or unknown saved file starts with every machine free", () => {
  const { file, dir } = tempStore();
  try {
    fs.writeFileSync(file, JSON.stringify({ W1: "yesterday", XX: 5, D1: T0 }));
    const store = createMachineStore(file);
    assert.equal(store.get("W1", T0).status, "free");
    assert.equal(store.get("D1", T0).status, "running");
    assert.equal(store.list(T0).length, 8);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("statusAt: free when not started, running, then done", () => {
  const w = MACHINES[0];
  assert.equal(statusAt(w, null, T0).status, "free");
  assert.equal(statusAt(w, T0, T0).status, "running");
  assert.equal(statusAt(w, T0, T0 + minutes(30)).status, "done");
});

// ----- The buttons through the server -----

function press(base, id, action) {
  return fetch(`${base}/machines/${id}/${action}`, { method: "POST" });
}

test("POST /machines/:id/start, /cancel and /picked-up change the machine for everyone", async () => {
  let res = await press(server.base, "W4", "start");
  assert.equal(res.status, 200);
  const started = await res.json();
  assert.equal(started.status, "running");
  assert.equal(started.totalSeconds, 1800);

  // Everyone sees it: the list the Hall page and other tabs load
  let list = await (await fetch(`${server.base}/machines/all`)).json();
  assert.equal(list.find((m) => m.id === "W4").status, "running");

  // Starting it again is refused with a message
  res = await press(server.base, "W4", "start");
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "Washer 4 is already running.");

  res = await press(server.base, "W4", "cancel");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "free");

  res = await press(server.base, "W4", "picked-up");
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "Washer 4 is already empty.");

  list = await (await fetch(`${server.base}/machines/all`)).json();
  assert.equal(list.find((m) => m.id === "W4").status, "free");
});

test("pressing a button on an unknown machine says so", async () => {
  const res = await press(server.base, "ZZ9", "start");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "Machine not found.");
});

test("GET /machines (iOS status screen) still sends its demo cycle", async () => {
  const cycle = await (await fetch(`${server.base}/machines`)).json();
  assert.equal(cycle.totalSeconds, 2700);
  assert.ok(cycle.remainingSeconds >= 0 && cycle.remainingSeconds <= 2700);
});

// ----- isValidMachine -----

test("isValidMachine accepts a good running machine", () => {
  assert.ok(isValidMachine({ id: "W9", name: "Washer 9", type: "washer", status: "running", remainingSeconds: 60, totalSeconds: 2700 }));
});

test("isValidMachine rejects an unknown status", () => {
  assert.equal(isValidMachine({ id: "W9", name: "Washer 9", type: "washer", status: "broken" }), false);
});

test("isValidMachine rejects an unknown type", () => {
  assert.equal(isValidMachine({ id: "X1", name: "Oven", type: "oven", status: "free" }), false);
});

test("isValidMachine rejects a missing id or name", () => {
  assert.equal(isValidMachine({ id: "", name: "Washer 9", type: "washer", status: "free" }), false);
  assert.equal(isValidMachine({ id: "W9", name: "  ", type: "washer", status: "free" }), false);
});

test("isValidMachine rejects a running machine without a valid countdown", () => {
  assert.equal(isValidMachine({ id: "W9", name: "Washer 9", type: "washer", status: "running" }), false);
  assert.equal(isValidMachine({ id: "W9", name: "Washer 9", type: "washer", status: "running", remainingSeconds: -5, totalSeconds: 2700 }), false);
  assert.equal(isValidMachine({ id: "W9", name: "Washer 9", type: "washer", status: "running", remainingSeconds: 3000, totalSeconds: 2700 }), false);
});

test("isValidMachine rejects things that aren't machines", () => {
  assert.equal(isValidMachine(null), false);
  assert.equal(isValidMachine("W1"), false);
});

// ----- summarize -----

test("summarize counts free, running and done machines", () => {
  const list = [{ status: "free" }, { status: "running" }, { status: "running" }, { status: "done" }];
  assert.deepEqual(summarize(list), { free: 1, running: 2, done: 1 });
});

test("summarize of an empty list is all zeros", () => {
  assert.deepEqual(summarize([]), { free: 0, running: 0, done: 0 });
});

// ----- GET /machines/all -----

test("GET /machines/all returns every machine as JSON", async () => {
  const res = await fetch(`${server.base}/machines/all`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const list = await res.json();
  assert.equal(list.length, MACHINES.length);
  for (const m of list) assert.ok(isValidMachine(m), `bad machine from server: ${JSON.stringify(m)}`);
});

// ----- The Hall page -----

test("GET /hall shows the laundry room page", async () => {
  const { res, html } = await getPage(server.base, "/hall");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(html, /<h1>Laundry Room<\/h1>/);
});

test("Hall page reads from /machines/all", () => {
  assert.match(html, /fetch\("\/machines\/all"\)/);
});

test("every page has the Hall tab", async () => {
  for (const route of ["/", "/washer", "/hall", "/reports"]) {
    const { html } = await getPage(server.base, route);
    assert.match(html, /<a href="\/hall">Hall<\/a>/, `no Hall tab on ${route}`);
  }
});

test("timeString formats the countdown as MM:SS", () => {
  const timeString = pageFunction(html, "timeString");
  assert.equal(timeString(2700), "45:00");
  assert.equal(timeString(65), "01:05");
  assert.equal(timeString(0), "00:00");
});

test("secondsLeft counts down from when the list was loaded, and stops at 0", () => {
  const syncedAt = 1_000_000;
  const secondsLeft = pageFunction(html, "secondsLeft", { syncedAt });
  const m = { remainingSeconds: 100 };
  assert.equal(secondsLeft(m, syncedAt), 100);
  assert.equal(secondsLeft(m, syncedAt + 30_000), 70);
  assert.equal(secondsLeft(m, syncedAt + 500_000), 0);
});

test("escapeHtml makes machine names safe to show", () => {
  const escapeHtml = pageFunction(html, "escapeHtml");
  assert.equal(escapeHtml('<b>"W1"</b>'), "&lt;b&gt;&quot;W1&quot;&lt;/b&gt;");
});
