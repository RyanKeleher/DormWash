
// Tests for the Washer page (appComponents/washer.html, shown at "/washer").
// Run with: npm test   (from the repo root)

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startServer, getPage, postReport, pageFunction, issueOptions } = require("./helpers");

let server;
let html;

before(async () => {
  server = await startServer(4102);
  ({ html } = await getPage(server.base, "/washer"));
});

after(() => server && server.stop());

// ----- The page -----

test("GET /washer shows the washer page", async () => {
  const { res, html } = await getPage(server.base, "/washer");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(html, /<h1 id="machineTitle">Washer 1 Status<\/h1>/);
});

test("washer page has the Dryer / Washer / Hall / Reports tabs", () => {
  assert.match(html, /<nav class="dw-nav">/);
  assert.match(html, /href="\/"/);
  assert.match(html, /href="\/washer"/);
  assert.match(html, /href="\/hall"/);
  assert.match(html, /href="\/reports"/);
  assert.doesNotMatch(html, /href="\/all"/);
});

test("washer page is in the file once and works on its own", () => {
  // A page copied into its file more than once runs its script more than once,
  // which sends every report several times.
  assert.equal(html.match(/<!doctype html>/gi).length, 1);
  assert.equal(html.match(/getElementById\("reportForm"\)\.addEventListener/g).length, 1);
  // Nothing left over from the old All tab, which showed this page inside another page
  assert.doesNotMatch(html, /window\.top !== window\.self/);
});

test("washer page sends reports to /api/reports", () => {
  assert.match(html, /fetch\("\/api\/reports", \{/);
});

test("washer page shows --:-- until the washer has loaded", () => {
  assert.match(html, /<div class="time" id="time">--:--<\/div>/);
});

test("washer reports start on machine W1", () => {
  assert.match(html, /<span id="machineType">Washer<\/span> <span id="machineId">W1<\/span>/);
  assert.match(html, /document.getElementById\("machineId"\).textContent = current.id/);
});

// ----- Timer -----

test("timeString formats seconds as MM:SS", () => {
  const timeString = pageFunction(html, "timeString");
  assert.equal(timeString(2700), "45:00");
  assert.equal(timeString(65), "01:05");
  assert.equal(timeString(0), "00:00");
});

test("Smart Cycle Prediction adds 5 minutes to the shown time", () => {
  assert.match(html, /ai\.checked \? 300 : 0/);
  assert.match(html, /timeString\(left \+ /);
});

// ----- Report a Problem form -----

test("washer issue list includes washer problems", () => {
  const issues = issueOptions(html);
  assert.deepEqual(issues, ["Won't start", "Leaking", "Won't drain", "Door stuck", "Other"]);
});

test("form validation matches the Swift rules", () => {
  const validate = pageFunction(html, "validate", { MAX_DETAILS: 500 });

  assert.equal(validate({ machineID: "W4", issue: "Leaking", details: "" }), null);
  assert.equal(validate({ machineID: "  ", issue: "Leaking", details: "" }), "Please enter the machine number.");
  assert.equal(validate({ machineID: "W".repeat(11), issue: "Leaking", details: "" }), "Machine number is too long.");
  assert.equal(validate({ machineID: "W4", issue: "Other", details: " " }), "Please describe the problem.");
  assert.equal(validate({ machineID: "W4", issue: "Other", details: "Smells like smoke" }), null);
  assert.equal(validate({ machineID: "W4", issue: "Leaking", details: "a".repeat(501) }), "Description is too long.");
});

test("the server accepts every issue the washer form offers", async () => {
  for (const issue of issueOptions(html)) {
    const res = await postReport(server.base, {
      machineID: "W4",
      issue,
      details: "Test report"
    });
    assert.equal(res.status, 201, `server rejected "${issue}"`);
  }
});

test("a washer report is saved and listed", async () => {
  const res = await postReport(server.base, {
    machineID: "W4",
    issue: "Won't drain",
    details: "Water left in the drum"
  });

  assert.equal(res.status, 201);
  const report = await res.json();

  assert.equal(report.machineID, "W4");
  assert.equal(report.issue, "Won't drain");

  const reports = await (await fetch(`${server.base}/api/reports`)).json();
  assert.ok(reports.some((r) => r.id === report.id));
});

// ----- Machine Picker integration -----

test("washer page includes a machine picker and fetches the hall's machine data", () => {
  assert.match(html, /<select id="machine"/);
  assert.match(html, /fetch\("\/machines\/all"/);
  assert.match(html, /function selectMachine\(id\)/);
  assert.match(html, /picker.addEventListener\("change"/);
});

test("machine selection updates the maintenance report ID", () => {
  assert.match(html, /document.getElementById\("machineId"\).textContent = current.id/);
  assert.match(html, /machineID: document.getElementById\("machineId"\).textContent/);
});


// ----- Your washer: one at a time, picked from a washer-only dropdown -----

const SAMPLE_MACHINES = [
  { id: "W1", name: "Washer 1", type: "washer" }, { id: "W2", name: "Washer 2", type: "washer" },
  { id: "D1", name: "Dryer 1", type: "dryer" }, { id: "D2", name: "Dryer 2", type: "dryer" },
];

test("the washer dropdown lists only washers", () => {
  const machinesOfType = pageFunction(html, "machinesOfType");
  assert.deepEqual(machinesOfType(SAMPLE_MACHINES, "washer").map((m) => m.id), ["W1", "W2"]);
  // No "Washers" / "Dryers" groups mixing both kinds together
  assert.doesNotMatch(html, /optgroup/);
  assert.match(html, /for \(const m of machinesOfType\(machines, TYPE\)\)/);
});

test("the washer tab shows one washer: the one picked, else Washer 1", () => {
  const machinesOfType = pageFunction(html, "machinesOfType");
  const pickMachine = pageFunction(html, "pickMachine", { machinesOfType, TYPE: "washer", DEFAULT_ID: "W1" });
  assert.equal(pickMachine(SAMPLE_MACHINES, "W2").id, "W2");
  assert.equal(pickMachine(SAMPLE_MACHINES, "").id, "W1");
  // A dryer id (or one that doesn't exist) never shows a dryer on the washer tab
  assert.equal(pickMachine(SAMPLE_MACHINES, "D1").id, "W1");
  assert.equal(pickMachine(SAMPLE_MACHINES, "ZZ").id, "W1");
  assert.equal(pickMachine([], "W1"), null);
  assert.match(html, /<h1 id="machineTitle">/);
  assert.equal(html.match(/<h1/g).length, 1);
});

test("the washer tab remembers your washer", () => {
  assert.match(html, /SAVE_KEY = "dw-my-washer"/);
  assert.match(html, /localStorage\.setItem\(SAVE_KEY, id\)/);
  assert.match(html, /picker\.addEventListener\("change", \(\) => \{ saveId\(picker\.value\);/);
  // Link from the Hall page first, then your saved washer, then Washer 1
  assert.match(html, /decodeURIComponent\(location\.hash\.slice\(1\)\) \|\| savedId\(\) \|\| DEFAULT_ID/);
  assert.match(html, /<label for="machine">Your washer<\/label>/);
});


// ----- Start / Picked Up / Cancel -----

test("the washer tab has Start, Picked Up and Cancel, with Start and Picked Up as the big buttons", () => {
  assert.match(html, /<button type="button" class="btn-big start" id="startBtn" disabled>▶ Start<\/button>/);
  assert.match(html, /<button type="button" class="btn-big picked" id="pickedBtn" disabled>✓ Picked Up<\/button>/);
  assert.match(html, /<button type="button" class="btn-small" id="cancelBtn" disabled>Cancel<\/button>/);
  assert.match(html, /\.btn-big \{[^}]*padding: 22px/);
  assert.match(html, /\.btn-small \{[^}]*padding: 8px 26px/);
});

test("each washer button only works in the right state", () => {
  const buttonsFor = pageFunction(html, "buttonsFor");
  assert.deepEqual(buttonsFor("free"), { start: true, pickedUp: false, cancel: false });
  assert.deepEqual(buttonsFor("running"), { start: false, pickedUp: false, cancel: true });
  assert.deepEqual(buttonsFor("done"), { start: false, pickedUp: true, cancel: false });
  assert.deepEqual(buttonsFor(undefined), { start: false, pickedUp: false, cancel: false });
});

test("the washer buttons call the server for the machine on screen", () => {
  assert.match(html, /fetch\("\/machines\/" \+ encodeURIComponent\(current\.id\) \+ "\/" \+ action, \{ method: "POST" \}\)/);
  assert.match(html, /machineAction\("start"\)/);
  assert.match(html, /machineAction\("picked-up"\)/);
  assert.match(html, /machineAction\("cancel"\)/);
});

test("Cancel on the washer tab asks \"Are you sure?\" first", () => {
  assert.match(html, /cancelBtn\.addEventListener\("click", openConfirm\)/);
  assert.match(html, /getElementById\("confirmYes"\)\.addEventListener\("click", \(\) => \{ closeConfirm\(\); machineAction\("cancel"\); \}\)/);
  assert.match(html, /<button type="button" id="confirmNo">Keep running<\/button>/);
});

test("the washer tab says what happened after each button", () => {
  const timeString = pageFunction(html, "timeString");
  const doneMessage = pageFunction(html, "doneMessage", { timeString });
  const m = { name: "Washer 2", totalSeconds: 1800 };
  assert.equal(doneMessage("start", m), "Washer 2 started. 30:00 to go.");
  assert.equal(doneMessage("picked-up", m), "Washer 2 is free again. Thanks!");
  assert.equal(doneMessage("cancel", m), "Washer 2's cycle was cancelled.");
});
