const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createMachineStore } = require("./machines");
const { createReportStore } = require("./reports");
const { isValidMachineId } = require("./Security/ValidateMachineId");

// Tabs added to the top of each page so you can switch between them.
// Each page works on its own; none of them depends on another page.
const navBar = `
  <style>
    .dw-nav { display: flex; gap: 4px; padding: 4px; margin-bottom: 24px; border-radius: 999px;
      background: rgba(127,127,127,.14); font: 600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .dw-nav a { color: inherit; text-decoration: none; padding: 7px 14px; border-radius: 999px; opacity: .7; }
    .dw-nav a:hover { opacity: 1; }
    .dw-nav a.on { background: rgba(127,127,127,.28); opacity: 1; }
  </style>
  <nav class="dw-nav"><a href="/">Dryer</a><a href="/washer">Washer</a><a href="/hall">Hall</a><a href="/reports">Reports</a></nav>
  <script>
    document.querySelectorAll(".dw-nav a").forEach(a => {
      if (a.getAttribute("href") === location.pathname) a.classList.add("on");
    });
  </script>`;

function withNav(html) {
  return html.replace("<body>", "<body>" + navBar);
}

// The web pages live in appComponents/ next to the Swift screens
const pagesDir = path.join(__dirname, "appComponents");
const page = (file) => withNav(fs.readFileSync(path.join(pagesDir, file), "utf8"));

const dryerPage = page("dryer.html");     // shown at "/"
const washerPage = page("washer.html");   // web version of WasherTimerView.swift, shown at "/washer"
const hallPage = page("hall.html");       // every washer and dryer, shown at "/hall"
const reportsPage = page("reports.html"); // maintenance reports, shown at "/reports"

// Maintenance reports, saved to data/reports.json (see reports.js)
const reports = createReportStore();

// What every washer and dryer is doing, saved to data/machines.json (see machines.js)
const machines = createMachineStore();

// ----- Staff sign-in -----
// Students can send reports and see their status. Only staff can change the
// status. The staff password comes from the ADMIN_PASSWORD setting (on Render:
// Environment > Environment Variables). It is never stored in the code.

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest();

function isStaffPassword(password) {
  if (!ADMIN_PASSWORD || typeof password !== "string") return false;
  return crypto.timingSafeEqual(sha256(password), sha256(ADMIN_PASSWORD));
}

// Slows down password guessing: 5 wrong tries from one address locks it out for 15 minutes.
const MAX_FAILED_TRIES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const failedTries = new Map();   // address -> { count, since }

function isLockedOut(address) {
  const entry = failedTries.get(address);
  if (!entry) return false;
  if (Date.now() - entry.since > LOCKOUT_MS) { failedTries.delete(address); return false; }
  return entry.count >= MAX_FAILED_TRIES;
}

function recordFailedTry(address) {
  const entry = failedTries.get(address);
  if (!entry || Date.now() - entry.since > LOCKOUT_MS) failedTries.set(address, { count: 1, since: Date.now() });
  else entry.count++;
}

// Checks the "Authorization: Bearer <password>" header on a staff request.
// Returns null if it's OK, or [statusCode, message] if not.
function checkStaff(req) {
  if (!ADMIN_PASSWORD) return [503, "Staff sign-in isn't set up. Add an ADMIN_PASSWORD setting to the server."];
  const address = req.socket.remoteAddress;
  if (isLockedOut(address)) return [429, "Too many wrong passwords. Try again in 15 minutes."];
  const header = req.headers.authorization || "";
  const password = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!isStaffPassword(password)) {
    recordFailedTry(address);
    return [401, "Wrong staff password."];
  }
  failedTries.delete(address);
  return null;
}

// ----- Helpers -----

function sendJson(res, status, data) {
  res.setHeader("Content-Type", "application/json");
  res.writeHead(status);
  res.end(data === undefined ? "" : JSON.stringify(data));
}

function sendHtml(res, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.writeHead(200);
  res.end(html);
}

// Reads a JSON request body. Calls back with the parsed value, or null if it isn't valid JSON.
function readJson(req, callback) {
  let body = "";
  let tooBig = false;
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > 10000) { tooBig = true; req.destroy(); }   // ignore oversized requests
  });
  req.on("end", () => {
    if (tooBig) return;
    let data;
    try { data = JSON.parse(body); } catch { data = null; }
    callback(data);
  });
}

// ----- Demo cycle for the iOS status screen (GET /machines) -----

const port = process.env.PORT || 3000;

// Demo cycle used only by the iOS status screen: runs 45:00 down to 0:00,
// then starts over at 45:00. The website's machines don't use it; they're
// started and stopped with the Start / Picked Up / Cancel buttons.
// It's based on the clock, so every viewer sees the same time and
// a server restart doesn't reset it.
const CYCLE_SECONDS = 45 * 60;

function secondsLeftInCycle() {
  // CYCLE_SECONDS + 1 steps so both 45:00 and 0:00 are shown
  const elapsed = Math.floor(Date.now() / 1000) % (CYCLE_SECONDS + 1);
  return CYCLE_SECONDS - elapsed;
}

// ----- Routes -----

const server = http.createServer((req, res) => {
  const route = new URL(req.url, "http://localhost").pathname;
  const method = req.method;

  // Pages
  if (method === "GET" && route === "/washer") return sendHtml(res, washerPage);
  if (method === "GET" && route === "/hall") return sendHtml(res, hallPage);
  if (method === "GET" && route === "/reports") return sendHtml(res, reportsPage);

  // The old All tab became the Reports tab; send old links there
  if (method === "GET" && route === "/all") {
    res.writeHead(301, { Location: "/reports" });
    return res.end();
  }

  // Machines
  if (method === "GET" && route === "/machines/all") return sendJson(res, 200, machines.list());

  // The Washer and Dryer tabs' buttons. Anyone can use them.
  //   POST /machines/W2/start       free -> running
  //   POST /machines/W2/picked-up   done -> free
  //   POST /machines/W2/cancel      running -> free
  const action = route.match(/^\/machines\/([A-Za-z0-9]{1,10})\/(start|picked-up|cancel)$/);
  if (method === "POST" && action) {
    const [, id, name] = action;
        if (!isValidMachineId(id)) return sendJson(res, 400, { error: "Invalid machine ID" });
    const result = name === "start" ? machines.start(id) : name === "picked-up" ? machines.pickUp(id) : machines.cancel(id);
    if (result.error) return sendJson(res, result.code, { error: result.error });
    return sendJson(res, 200, result.machine);
  }

  if (method === "GET" && route === "/machines") {
    return sendJson(res, 200, {
      machineName: "Dryer 3",
      stage: "Drying",
      remainingSeconds: secondsLeftInCycle(),
      totalSeconds: CYCLE_SECONDS
    });
  }

  if (method === "GET" && route === "/status") {
    return sendJson(res, 200, { message: "DormWash server is running" });
  }

  // Reports: anyone can read the list and send a new report
  if (method === "GET" && route === "/api/reports") return sendJson(res, 200, reports.list());

  // POST /reports is kept so anything still using the old address keeps working
  if (method === "POST" && (route === "/api/reports" || route === "/reports")) {
    return readJson(req, (data) => {
      const { report, error } = reports.add(data);
      if (error) return sendJson(res, 400, { error });
      sendJson(res, 201, report);
    });
  }

  // Staff: check the password (used by the Reports page's Staff sign-in)
  if (method === "POST" && route === "/api/staff/login") {
    if (!ADMIN_PASSWORD) return sendJson(res, 503, { error: "Staff sign-in isn't set up. Add an ADMIN_PASSWORD setting to the server." });
    return readJson(req, (data) => {
      const address = req.socket.remoteAddress;
      if (isLockedOut(address)) return sendJson(res, 429, { error: "Too many wrong passwords. Try again in 15 minutes." });
      if (!data || !isStaffPassword(data.password)) {
        recordFailedTry(address);
        return sendJson(res, 401, { error: "Wrong staff password." });
      }
      failedTries.delete(address);
      sendJson(res, 200, { ok: true });
    });
  }

  // Staff only: change a report's status. Body: { "status": "Being Worked On" }
  const statusRoute = route.match(/^\/api\/reports\/(\d+)$/);
  if (method === "PATCH" && statusRoute) {
    const denied = checkStaff(req);
    if (denied) return sendJson(res, denied[0], { error: denied[1] });
    return readJson(req, (data) => {
      if (!data) return sendJson(res, 400, { error: "Invalid request." });
      const { report, error, code } = reports.setStatus(Number(statusRoute[1]), data.status);
      if (error) return sendJson(res, code, { error });
      sendJson(res, 200, report);
    });
  }

  // Anything else shows the dryer page
  sendHtml(res, dryerPage);
});

server.listen(port, () => {
  console.log(`Server running on port ${port}`);
  console.log(`Reports are saved in ${reports.file}`);
  console.log(`Machine states are saved in ${machines.file}`);
  if (!ADMIN_PASSWORD) console.log("No ADMIN_PASSWORD set, so staff can't change report statuses.");
});
