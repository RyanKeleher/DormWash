// Maintenance reports: checking them, saving them to a file, and changing
// their status. Used by server.js (the /api/reports endpoints) and the
// Reports page (appComponents/reports.html).
//
// Reports are saved as JSON in data/reports.json (or wherever REPORTS_FILE
// points), so they survive a server restart on the same disk.

const fs = require("fs");
const path = require("path");

const ISSUES = ["Won't start", "Leaking", "Won't drain", "Not heating", "Door stuck", "Other"];

// Every report starts as "Maintenance Needed". Only staff can change it.
const REPORT_STATUSES = ["Maintenance Needed", "Being Worked On", "Fixed"];
const DEFAULT_STATUS = REPORT_STATUSES[0];

const DEFAULT_FILE = path.join(__dirname, "data", "reports.json");

// Same rules as validate() in WasherTimerView.swift
function validateReport(r) {
  if (!r || typeof r !== "object") return "Invalid request.";
  const id = String(r.machineID || "").trim();
  const details = String(r.details || "").trim();
  if (!id) return "Please enter the machine number.";
  if (id.length > 10) return "Machine number is too long.";
  if (!ISSUES.includes(r.issue)) return "Please pick what's wrong.";
  if (r.issue === "Other" && !details) return "Please describe the problem.";
  if (details.length > 500) return "Description is too long.";
  return null;
}

// Makes a report store backed by `file`. Loads any reports already saved there.
function createReportStore(file = process.env.REPORTS_FILE || DEFAULT_FILE) {
  let reports = load();

  function load() {
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(saved)) throw new Error("not a list");
      // Reports saved before statuses existed start as "Maintenance Needed"
      return saved.map((r) => ({ ...r, status: REPORT_STATUSES.includes(r.status) ? r.status : DEFAULT_STATUS }));
    } catch (error) {
      if (error.code !== "ENOENT") console.error(`Could not read ${file}, starting with no reports:`, error.message);
      return [];
    }
  }

  // Writes to a temporary file first, then swaps it in, so a crash halfway
  // through never leaves a half-written reports file.
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(reports, null, 2));
    fs.renameSync(temp, file);
  }

  function list() {
    return reports.map((r) => ({ ...r }));
  }

  // Adds a new report. Returns { report } or { error }.
  function add(data) {
    const problem = validateReport(data);
    if (problem) return { error: problem };
    const now = new Date().toISOString();
    const report = {
      id: reports.reduce((max, r) => Math.max(max, r.id || 0), 0) + 1,
      machineID: String(data.machineID).trim(),
      issue: data.issue,
      details: String(data.details || "").trim(),
      status: DEFAULT_STATUS,
      createdAt: now,
      updatedAt: now,
    };
    reports.push(report);
    save();
    return { report: { ...report } };
  }

  // Changes a report's status. Returns { report }, or { error, code }.
  function setStatus(id, status) {
    if (!REPORT_STATUSES.includes(status)) {
      return { error: `Status must be one of: ${REPORT_STATUSES.join(", ")}.`, code: 400 };
    }
    const report = reports.find((r) => r.id === id);
    if (!report) return { error: "Report not found.", code: 404 };
    report.status = status;
    report.updatedAt = new Date().toISOString();
    save();
    return { report: { ...report } };
  }

  return { list, add, setStatus, file };
}

module.exports = { ISSUES, REPORT_STATUSES, DEFAULT_STATUS, validateReport, createReportStore };
