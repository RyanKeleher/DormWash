
// Tests for the Dryer page (appComponents/dryer.html, shown at "/") and the
// shared dryer cycle it syncs to (/machines).
// Run with: npm test   (from the repo root)

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startServer, getPage, postReport, pageFunction, issueOptions } = require("./helpers");

let server;
let html;

before(async () => {
  server = await startServer(4103);
  ({ html } = await getPage(server.base, "/"));
});

after(() => server && server.stop());

// ----- The page -----

test("GET / shows the dryer page", async () => {
  const { res, html } = await getPage(server.base, "/");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(html, /<h1 id="machineTitle">Dryer 1 Status<\/h1>/);
});

test("unknown pages fall back to the dryer page", async () => {
  const { res, html } = await getPage(server.base, "/not-a-page");
  assert.equal(res.status, 200);
  assert.match(html, /Dryer 1 Status/);
});

test("dryer page has the Dryer / Washer / Hall / Reports tabs", () => {
  assert.match(html, /<nav class="dw-nav">/);
  assert.match(html, /href="\/hall"/);
  assert.match(html, /href="\/reports"/);
  assert.doesNotMatch(html, /href="\/all"/);
});

test("dryer page is in the file once and works on its own", () => {
  // A page copied into its file more than once runs its script more than once,
  // which sends every report several times.
  assert.equal(html.match(/<!doctype html>/gi).length, 1);
  assert.equal(html.match(/getElementById\("reportForm"\)\.addEventListener/g).length, 1);
  // Nothing left over from the old All tab, which showed this page inside another page
  assert.doesNotMatch(html, /window\.top !== window\.self/);
});

test("dryer page sends reports to /api/reports", () => {
  assert.match(html, /fetch\("\/api\/reports", \{/);
});

test("dryer reports start on machine D1", () => {
  assert.match(html, /<span id="machineType">Dryer<\/span> <span id="machineId">D1<\/span>/);
  assert.match(html, /document.getElementById\("machineId"\).textContent = current.id/);
});

// ----- Shared dryer cycle -----

test("GET /machines returns the dryer's current cycle", async () => {
  const res = await fetch(`${server.base}/machines`);
  assert.equal(res.status, 200);

  const cycle = await res.json();
  assert.equal(cycle.machineName, "Dryer 3");
  assert.equal(cycle.stage, "Drying");
  assert.equal(cycle.totalSeconds, 2700);
  assert.ok(cycle.remainingSeconds >= 0 && cycle.remainingSeconds <= 2700);
});

test("timeRemaining counts down from the selected running machine's synced time", () => {
  const current = { status: "running", remainingSeconds: 2700 };
  const syncedAt = Date.now() - 10_000;

  const timeRemaining = pageFunction(html, "timeRemaining", { current, syncedAt });
  assert.ok(Math.abs(timeRemaining() - 2690) <= 1);
});

test("timeRemaining stops at zero rather than automatically restarting", () => {
  const current = { status: "running", remainingSeconds: 2700 };
  const syncedAt = Date.now() - 2701_000;

  const timeRemaining = pageFunction(html, "timeRemaining", { current, syncedAt });
  assert.equal(timeRemaining(), 0);
});

test("free and done machines do not show a running countdown", () => {
  for (const status of ["free", "done"]) {
    const timeRemaining = pageFunction(html, "timeRemaining", {
      current: { status, remainingSeconds: 1500 },
      syncedAt: Date.now()
    });
    assert.equal(timeRemaining(), 0);
  }
});

test("timeString formats seconds as MM:SS", () => {
  const timeString = pageFunction(html, "timeString");
  assert.equal(timeString(2700), "45:00");
  assert.equal(timeString(125), "02:05");
});

// ----- Report a Problem form -----

test("dryer issue list includes dryer problems", () => {
  const issues = issueOptions(html);
  assert.deepEqual(issues, ["Won't start", "Not heating", "Door stuck", "Other"]);
});

test("the server accepts every issue the dryer form offers", async () => {
  for (const issue of issueOptions(html)) {
    const res = await postReport(server.base, {
      machineID: "D1",
      issue,
      details: "Test report"
    });
    assert.equal(res.status, 201, `server rejected "${issue}"`);
  }
});

test("a dryer report is saved and listed", async () => {
  const res = await postReport(server.base, {
    machineID: "D1",
    issue: "Not heating",
    details: "Clothes still wet"
  });

  assert.equal(res.status, 201);
  const report = await res.json();

  assert.equal(report.machineID, "D1");

  const reports = await (await fetch(`${server.base}/api/reports`)).json();
  assert.ok(reports.some((r) => r.id === report.id));
});

// ----- Machine Picker integration -----

test("dryer page includes a machine picker and fetches the hall's machine data", () => {
  assert.match(html, /<select id="machine"/);
  assert.match(html, /fetch\("\/machines\/all"/);
  assert.match(html, /function selectMachine\(id\)/);
  assert.match(html, /picker.addEventListener\("change"/);
});

test("machine selection updates the maintenance report ID", () => {
  assert.match(html, /document.getElementById\("machineId"\).textContent = current.id/);
  assert.match(html, /machineID: document.getElementById\("machineId"\).textContent/);
});


// ----- Your dryer: one at a time, picked from a dryer-only dropdown -----

const SAMPLE_MACHINES = [
  { id: "W1", name: "Washer 1", type: "washer" }, { id: "W2", name: "Washer 2", type: "washer" },
  { id: "D1", name: "Dryer 1", type: "dryer" }, { id: "D2", name: "Dryer 2", type: "dryer" },
];

test("the dryer dropdown lists only dryers", () => {
  const machinesOfType = pageFunction(html, "machinesOfType");
  assert.deepEqual(machinesOfType(SAMPLE_MACHINES, "dryer").map((m) => m.id), ["D1", "D2"]);
  // No "Washers" / "Dryers" groups mixing both kinds together
  assert.doesNotMatch(html, /optgroup/);
  assert.match(html, /for \(const m of machinesOfType\(machines, TYPE\)\)/);
});

test("the dryer tab shows one dryer: the one picked, else Dryer 1", () => {
  const machinesOfType = pageFunction(html, "machinesOfType");
  const pickMachine = pageFunction(html, "pickMachine", { machinesOfType, TYPE: "dryer", DEFAULT_ID: "D1" });
  assert.equal(pickMachine(SAMPLE_MACHINES, "D2").id, "D2");
  assert.equal(pickMachine(SAMPLE_MACHINES, "").id, "D1");
  // A washer id (or one that doesn't exist) never shows a washer on the dryer tab
  assert.equal(pickMachine(SAMPLE_MACHINES, "W1").id, "D1");
  assert.equal(pickMachine(SAMPLE_MACHINES, "ZZ").id, "D1");
  assert.equal(pickMachine([], "D1"), null);
  assert.match(html, /<h1 id="machineTitle">/);
  assert.equal(html.match(/<h1/g).length, 1);
});

test("the dryer tab remembers your dryer", () => {
  assert.match(html, /SAVE_KEY = "dw-my-dryer"/);
  assert.match(html, /localStorage\.setItem\(SAVE_KEY, id\)/);
  assert.match(html, /picker\.addEventListener\("change", \(\) => \{ saveId\(picker\.value\);/);
  // Link from the Hall page first, then your saved dryer, then Dryer 1
  assert.match(html, /decodeURIComponent\(location\.hash\.slice\(1\)\) \|\| savedId\(\) \|\| DEFAULT_ID/);
  assert.match(html, /<label for="machine">Your dryer<\/label>/);
});


// ----- Start / Picked Up / Cancel -----

test("the dryer tab has Start, Picked Up and Cancel, with Start and Picked Up as the big buttons", () => {
  assert.match(html, /<button type="button" class="btn-big start" id="startBtn" disabled>▶ Start<\/button>/);
  assert.match(html, /<button type="button" class="btn-big picked" id="pickedBtn" disabled>✓ Picked Up<\/button>/);
  assert.match(html, /<button type="button" class="btn-small" id="cancelBtn" disabled>Cancel<\/button>/);
  assert.match(html, /\.btn-big \{[^}]*padding: 22px/);
  assert.match(html, /\.btn-small \{[^}]*padding: 8px 26px/);
});

test("each dryer button only works in the right state", () => {
  const buttonsFor = pageFunction(html, "buttonsFor");
  assert.deepEqual(buttonsFor("free"), { start: true, pickedUp: false, cancel: false });
  assert.deepEqual(buttonsFor("running"), { start: false, pickedUp: false, cancel: true });
  assert.deepEqual(buttonsFor("done"), { start: false, pickedUp: true, cancel: false });
  assert.deepEqual(buttonsFor(undefined), { start: false, pickedUp: false, cancel: false });
});

test("the dryer buttons call the server for the machine on screen", () => {
  assert.match(html, /fetch\("\/machines\/" \+ encodeURIComponent\(current\.id\) \+ "\/" \+ action, \{ method: "POST" \}\)/);
  assert.match(html, /machineAction\("start"\)/);
  assert.match(html, /machineAction\("picked-up"\)/);
  assert.match(html, /machineAction\("cancel"\)/);
});

test("Cancel on the dryer tab asks \"Are you sure?\" first", () => {
  assert.match(html, /cancelBtn\.addEventListener\("click", openConfirm\)/);
  assert.match(html, /getElementById\("confirmYes"\)\.addEventListener\("click", \(\) => \{ closeConfirm\(\); machineAction\("cancel"\); \}\)/);
  assert.match(html, /<button type="button" id="confirmNo">Keep running<\/button>/);
});

test("the dryer tab says what happened after each button", () => {
  const timeString = pageFunction(html, "timeString");
  const doneMessage = pageFunction(html, "doneMessage", { timeString });
  const m = { name: "Dryer 2", totalSeconds: 2700 };
  assert.equal(doneMessage("start", m), "Dryer 2 started. 45:00 to go.");
  assert.equal(doneMessage("picked-up", m), "Dryer 2 is free again. Thanks!");
  assert.equal(doneMessage("cancel", m), "Dryer 2's cycle was cancelled.");
});
