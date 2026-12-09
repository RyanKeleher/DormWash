// Shared helpers for the web page tests (reports.test.js, washer.test.js, dryer.test.js, ...).
// Each test file starts its own copy of server.js on its own port, with its own
// empty reports file, so the files can run at the same time without sharing reports.

const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const SERVER = path.join(__dirname, "..", "..", "server.js");

// The staff password the test servers use.
const STAFF_PASSWORD = "test-staff-password";

// Starts server.js on `port` and waits up to 10 seconds for it to say it's ready.
// Reports and machine states are saved to new temporary files (removed by stop()),
// so every test server starts with no reports and every machine free.
// Pass `env` to change settings, e.g. { ADMIN_PASSWORD: "" } for no staff password.
// Returns { base, reportsFile, machinesFile, stop }.
//
// Every test file runs at the same time, so each server needs its own port.
// Ports in use: 4101 reports, 4102 washer, 4103 dryer, 4104 machines,
// 4105 status, 4106-4108 reports (extra servers). Pick a new one for a new test.
// It waits for this server's own "Server running" message (not just any answer
// on the port), so a port mix-up fails with a clear error instead of at random.
function startServer(port, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dormwash-test-"));
  const reportsFile = path.join(dir, "reports.json");
  const machinesFile = path.join(dir, "machines.json");
  const server = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env, PORT: String(port), REPORTS_FILE: reportsFile, MACHINES_FILE: machinesFile,
      ADMIN_PASSWORD: STAFF_PASSWORD, ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = `http://127.0.0.1:${port}`;
  const cleanUp = () => fs.rmSync(dir, { recursive: true, force: true });

  let exited = false;
  const exitPromise = new Promise((resolve) => server.once("exit", () => { exited = true; cleanUp(); resolve(); }));
  const stop = () => { if (!exited) server.kill(); return exitPromise; };

  return new Promise((resolve, reject) => {
    let output = "";
    let errors = "";
    const timer = setTimeout(() => { server.kill(); reject(new Error(`server.js on port ${port} did not start in 10 seconds`)); }, 10000);

    server.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes("Server running on port")) {
        clearTimeout(timer);
        resolve({ base, reportsFile, machinesFile, stop });
      }
    });
    server.stderr.on("data", (chunk) => { errors += chunk; process.stderr.write(chunk); });
    server.once("exit", (code) => {
      clearTimeout(timer);
      const hint = errors.includes("EADDRINUSE") ? ` Port ${port} is already in use: give this test its own port.` : "";
      reject(new Error(`server.js on port ${port} stopped (exit code ${code}).${hint}`));
    });
  });
}

async function getPage(base, route) {
  const res = await fetch(base + route);
  return { res, html: await res.text() };
}

function postReport(base, body) {
  return fetch(`${base}/api/reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

// Pulls `function name(...) { ... }` out of a page's <script> so its logic can
// be tested here. `globals` are the page variables the function reads.
function pageFunction(html, name, globals = {}) {
  const start = html.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found in page`);
  let depth = 0;
  let end = html.indexOf("{", start);
  for (; end < html.length; end++) {
    if (html[end] === "{") depth++;
    if (html[end] === "}" && --depth === 0) break;
  }
  const source = html.slice(start, end + 1);
  const names = Object.keys(globals);
  return new Function(...names, `${source}\nreturn ${name};`)(...Object.values(globals));
}

// The options in the page's "What's wrong?" dropdown.
function issueOptions(html) {
  const select = html.match(/<select id="issue">([\s\S]*?)<\/select>/);
  return [...select[1].matchAll(/<option>(.*?)<\/option>/g)].map((m) => m[1]);
}

module.exports = { STAFF_PASSWORD, startServer, getPage, postReport, pageFunction, issueOptions };
