// Tests for the Reports tab (appComponents/reports.html, shown at "/reports"),
// the /api/reports endpoints, staff sign-in, and saving reports to a file.
// Run with: npm test   (from the repo root)   or   npm run test:reports

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { STAFF_PASSWORD, startServer, getPage, postReport, pageFunction } = require("./helpers");

let server;
let html;

before(async () => {
  server = await startServer(4101);
  ({ html } = await getPage(server.base, "/reports"));
});

after(() => server && server.stop());

function setStatus(id, status, password = STAFF_PASSWORD, base = server.base) {
  const headers = { "Content-Type": "application/json" };
  if (password !== null) headers.Authorization = `Bearer ${password}`;
  return fetch(`${base}/api/reports/${id}`, { method: "PATCH", headers, body: JSON.stringify({ status }) });
}

function signIn(password, base = server.base) {
  return fetch(`${base}/api/staff/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

// ----- The page -----

test("GET /reports shows the Reports page", async () => {
  const { res, html } = await getPage(server.base, "/reports");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(html, /<title>DormWash · Reports<\/title>/);
  assert.match(html, /Maintenance Reports/);
});

test("every page has the Reports tab and no All tab", async () => {
  for (const route of ["/", "/washer", "/hall", "/reports"]) {
    const { html } = await getPage(server.base, route);
    assert.match(html, /<a href="\/reports">Reports<\/a>/, `no Reports tab on ${route}`);
    assert.doesNotMatch(html, /href="\/all"/, `old All tab still on ${route}`);
  }
});

test("the Reports page doesn't embed other pages", () => {
  assert.doesNotMatch(html, /<iframe/);
});

test("old /all links go to the Reports tab", async () => {
  const res = await fetch(`${server.base}/all`, { redirect: "manual" });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "/reports");
});

test("the page has a staff sign-in and reads from /api/reports", () => {
  assert.match(html, /type="password"/);
  assert.match(html, /Staff sign in/);
  assert.match(html, /fetch\("\/api\/reports"/);
  assert.match(html, /fetch\("\/api\/staff\/login"/);
});

test("the page offers the three statuses, spelled right", () => {
  assert.match(html, /const STATUSES = \["Maintenance Needed", "Being Worked On", "Fixed"\];/);
});

test("report text is escaped before it's shown", () => {
  const escapeHtml = pageFunction(html, "escapeHtml");
  assert.equal(escapeHtml("<script>alert('hi')</script>"), "&lt;script&gt;alert(&#39;hi&#39;)&lt;/script&gt;");
  assert.equal(escapeHtml('Tom & "Jerry"'), "Tom &amp; &quot;Jerry&quot;");
});

test("the status filter shows the right reports, newest first", () => {
  const visibleReports = pageFunction(html, "visibleReports");
  const all = [
    { id: 1, status: "Fixed" },
    { id: 2, status: "Maintenance Needed" },
    { id: 3, status: "Maintenance Needed" },
  ];
  assert.deepEqual(visibleReports(all, "All").map((r) => r.id), [3, 2, 1]);
  assert.deepEqual(visibleReports(all, "Maintenance Needed").map((r) => r.id), [3, 2]);
  assert.deepEqual(visibleReports(all, "Being Worked On"), []);
});

// ----- Students send reports -----

test("GET /api/reports returns a list", async () => {
  const res = await fetch(`${server.base}/api/reports`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(await res.json()));
});

test("a new report starts as Maintenance Needed", async () => {
  const res = await postReport(server.base, { machineID: "W2", issue: "Leaking", details: "" });
  assert.equal(res.status, 201);
  const report = await res.json();
  assert.equal(report.status, "Maintenance Needed");
  assert.ok(report.createdAt);
});

test("students can't choose a report's status", async () => {
  const res = await postReport(server.base, { machineID: "W2", issue: "Leaking", status: "Fixed" });
  assert.equal((await res.json()).status, "Maintenance Needed");
});

test("reports from both machine types show up in the list", async () => {
  await postReport(server.base, { machineID: "W4", issue: "Leaking", details: "" });
  await postReport(server.base, { machineID: "3B", issue: "Not heating", details: "" });

  const reports = await (await fetch(`${server.base}/api/reports`)).json();
  assert.ok(reports.some((r) => r.machineID === "W4" && r.issue === "Leaking"));
  assert.ok(reports.some((r) => r.machineID === "3B" && r.issue === "Not heating"));
});

test("the old POST /reports address still works", async () => {
  const res = await fetch(`${server.base}/reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ machineID: "D1", issue: "Door stuck" }),
  });
  assert.equal(res.status, 201);
});

test("saved reports are trimmed", async () => {
  const res = await postReport(server.base, { machineID: "  W4  ", issue: "Other", details: "  Loud banging  " });
  assert.equal(res.status, 201);
  const report = await res.json();
  assert.equal(report.machineID, "W4");
  assert.equal(report.details, "Loud banging");
});

test("bad reports are rejected with a message", async () => {
  const cases = [
    [{ machineID: "", issue: "Leaking" }, "Please enter the machine number."],
    [{ machineID: "W".repeat(11), issue: "Leaking" }, "Machine number is too long."],
    [{ machineID: "W4", issue: "Exploded" }, "Please pick what's wrong."],
    [{ machineID: "W4", issue: "Other", details: " " }, "Please describe the problem."],
    [{ machineID: "W4", issue: "Leaking", details: "a".repeat(501) }, "Description is too long."],
    ["not json", "Invalid request."],
  ];
  for (const [body, message] of cases) {
    const res = await postReport(server.base, body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, message);
  }
});

// ----- Staff change the status -----

test("staff sign-in accepts the right password and rejects a wrong one", async () => {
  assert.equal((await signIn(STAFF_PASSWORD)).status, 200);
  const wrong = await signIn("nope");
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).error, "Wrong staff password.");
});

test("staff can move a report to Being Worked On, then Fixed", async () => {
  const report = await (await postReport(server.base, { machineID: "D2", issue: "Won't start" })).json();

  let res = await setStatus(report.id, "Being Worked On");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "Being Worked On");

  res = await setStatus(report.id, "Fixed");
  const fixed = await res.json();
  assert.equal(fixed.status, "Fixed");
  assert.notEqual(fixed.updatedAt, undefined);

  const reports = await (await fetch(`${server.base}/api/reports`)).json();
  assert.equal(reports.find((r) => r.id === report.id).status, "Fixed");
});

test("students can't change a status without the staff password", async () => {
  const report = await (await postReport(server.base, { machineID: "W1", issue: "Leaking" })).json();

  assert.equal((await setStatus(report.id, "Fixed", null)).status, 401);
  assert.equal((await setStatus(report.id, "Fixed", "wrong-password")).status, 401);

  const reports = await (await fetch(`${server.base}/api/reports`)).json();
  assert.equal(reports.find((r) => r.id === report.id).status, "Maintenance Needed");
});

test("only the three statuses are allowed", async () => {
  const report = await (await postReport(server.base, { machineID: "W1", issue: "Leaking" })).json();
  for (const status of ["Done", "maintenance needed", "Maitenance Needed", ""]) {
    const res = await setStatus(report.id, status);
    assert.equal(res.status, 400, `"${status}" was accepted`);
  }
});

test("changing a report that doesn't exist says so", async () => {
  const res = await setStatus(99999, "Fixed");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "Report not found.");
});

// ----- Saved to a file -----

test("reports are saved to the reports file", async () => {
  const report = await (await postReport(server.base, { machineID: "W3", issue: "Won't drain" })).json();
  await setStatus(report.id, "Being Worked On");
  const saved = JSON.parse(fs.readFileSync(server.reportsFile, "utf8"));
  const match = saved.find((r) => r.id === report.id);
  assert.equal(match.machineID, "W3");
  assert.equal(match.status, "Being Worked On");
});

test("reports and their statuses are still there after a restart", async () => {
  // Both servers use the same reports file, like one server restarting
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dormwash-restart-"));
  const file = path.join(dir, "reports.json");
  try {
    const first = await startServer(4105, { REPORTS_FILE: file });
    const report = await (await postReport(first.base, { machineID: "W2", issue: "Door stuck" })).json();
    await setStatus(report.id, "Fixed", STAFF_PASSWORD, first.base);
    await first.stop();

    const second = await startServer(4106, { REPORTS_FILE: file });
    try {
      const reports = await (await fetch(`${second.base}/api/reports`)).json();
      const match = reports.find((r) => r.id === report.id);
      assert.equal(match.status, "Fixed");
      assert.equal(match.issue, "Door stuck");

      // New reports carry on from the highest saved number
      const next = await (await postReport(second.base, { machineID: "W1", issue: "Leaking" })).json();
      assert.equal(next.id, report.id + 1);
    } finally {
      await second.stop();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ----- No staff password set -----

test("without an ADMIN_PASSWORD, nobody can change a status", async () => {
  const noPassword = await startServer(4108, { ADMIN_PASSWORD: "" });
  try {
    const report = await (await postReport(noPassword.base, { machineID: "W1", issue: "Leaking" })).json();
    const res = await setStatus(report.id, "Fixed", "", noPassword.base);
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /ADMIN_PASSWORD/);
    assert.equal((await signIn("", noPassword.base)).status, 503);
  } finally {
    await noPassword.stop();
  }
});
