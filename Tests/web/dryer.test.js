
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
  assert.match(html, /<h1 id="machineTitle">Dryer 3B Status<\/h1>/);
});

test("unknown pages fall back to the dryer page", async () => {
  const { res, html } = await getPage(server.base, "/not-a-page");
  assert.equal(res.status, 200);
  assert.match(html, /Dryer 3B Status/);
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

test("dryer reports are for machine 3B", () => {
  assert.match(html, /<span id="machineType">Dryer<\/span> <span id="machineId">3B<\/span>/);
  assert.match(html, /document.getElementById\("machineId"\).textContent = current.id/);
});

// ----- Shared dryer cycle -----

test("GET /machines returns the dryer's current cycle", async () => {
  const res = await fetch(`${server.base}/machines`);
  assert.equal(res.status, 200);

  const cycle = await res.json();
  assert.equal(cycle.machineName, "Dryer 3B");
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
      machineID: "3B",
      issue,
      details: "Test report"
    });
    assert.equal(res.status, 201, `server rejected "${issue}"`);
  }
});

test("a dryer report is saved and listed", async () => {
  const res = await postReport(server.base, {
    machineID: "3B",
    issue: "Not heating",
    details: "Clothes still wet"
  });

  assert.equal(res.status, 201);
  const report = await res.json();

  assert.equal(report.machineID, "3B");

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
