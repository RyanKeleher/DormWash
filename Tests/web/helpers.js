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

// Starts server.js on `port` and waits up to 10 seconds for it to answer.
// Reports are saved to a new temporary file (removed by stop()).
// Pass `env` to change settings, e.g. { ADMIN_PASSWORD: "" } for no staff password.
// Returns { base, reportsFile, stop }.
async function startServer(port, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dormwash-test-"));
  const reportsFile = path.join(dir, "reports.json");
  const server = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: String(port), REPORTS_FILE: reportsFile, ADMIN_PASSWORD: STAFF_PASSWORD, ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const base = `http://127.0.0.1:${port}`;

  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`${base}/status`);
      const stop = () => new Promise((resolve) => {
        server.once("exit", () => { fs.rmSync(dir, { recursive: true, force: true }); resolve(); });
        server.kill();
      });
      return { base, reportsFile, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
  throw new Error("server.js did not start");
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
