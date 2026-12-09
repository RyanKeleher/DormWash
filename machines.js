// Machines in the laundry room and what each one is doing.
// Used by GET /machines/all, the Start / Picked Up / Cancel buttons on the
// Washer and Dryer tabs, and the Hall page (appComponents/hall.html).
//
// Every machine is in one of three states, shared by everyone:
//   free     -> nobody is using it.                      Start makes it running.
//   running  -> a cycle is counting down.                Cancel makes it free.
//   done     -> the cycle finished, clothes still inside. Picked Up makes it free.
// A running machine turns into done by itself when its time runs out.
//
// The states are saved to data/machines.json (or wherever MACHINES_FILE points),
// so a server restart doesn't lose them.

const fs = require("fs");
const path = require("path");

const STATUSES = ["free", "running", "done"];
const TYPES = ["washer", "dryer"];

// How long one cycle lasts after tapping Start
const CYCLE_SECONDS = { washer: 30 * 60, dryer: 45 * 60 };

const MACHINES = [
  { id: "W1", name: "Washer 1", type: "washer" },
  { id: "W2", name: "Washer 2", type: "washer" },
  { id: "W3", name: "Washer 3", type: "washer" },
  { id: "W4", name: "Washer 4", type: "washer" },
  { id: "D1", name: "Dryer 1", type: "dryer" },
  { id: "D2", name: "Dryer 2", type: "dryer" },
  { id: "D3", name: "Dryer 3", type: "dryer" },
  { id: "D4", name: "Dryer 4", type: "dryer" },
];

const DEFAULT_FILE = path.join(__dirname, "data", "machines.json");

// What a machine looks like at time `nowMs`, given when its cycle started
// (`startedAt` in milliseconds, or null if nobody started it).
function statusAt(machine, startedAt, nowMs = Date.now()) {
  const { id, name, type } = machine;
  if (typeof startedAt !== "number") return { id, name, type, status: "free" };

  const totalSeconds = CYCLE_SECONDS[type];
  const endsAt = startedAt + totalSeconds * 1000;
  if (nowMs < endsAt) {
    const remainingSeconds = Math.min(totalSeconds, Math.ceil((endsAt - nowMs) / 1000));
    return { id, name, type, status: "running", remainingSeconds, totalSeconds };
  }
  return { id, name, type, status: "done" };
}

// Makes the laundry room, saved to `file`. Loads any states already saved there.
function createMachineStore(file = process.env.MACHINES_FILE || DEFAULT_FILE) {
  const startedAt = load();   // machine id -> when its cycle started (ms), for machines in use

  function load() {
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      const known = {};
      for (const m of MACHINES) {
        if (Number.isFinite(saved[m.id])) known[m.id] = saved[m.id];
      }
      return known;
    } catch (error) {
      if (error.code !== "ENOENT") console.error(`Could not read ${file}, starting with every machine free:`, error.message);
      return {};
    }
  }

  // Writes to a temporary file first, then swaps it in, so a crash halfway
  // through never leaves a half-written file.
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(startedAt, null, 2));
    fs.renameSync(temp, file);
  }

  function get(id, nowMs = Date.now()) {
    const machine = MACHINES.find((m) => m.id === id);
    return machine ? statusAt(machine, startedAt[id], nowMs) : null;
  }

  function list(nowMs = Date.now()) {
    return MACHINES.map((m) => statusAt(m, startedAt[m.id], nowMs));
  }

  // The three buttons. Each returns { machine } or { error, code }.
  // `code` is 404 for an unknown machine and 409 if the machine isn't in the
  // right state (for example, someone else already started it).

  function start(id, nowMs = Date.now()) {
    const machine = get(id, nowMs);
    if (!machine) return { error: "Machine not found.", code: 404 };
    if (machine.status === "running") return { error: `${machine.name} is already running.`, code: 409 };
    if (machine.status === "done") return { error: `${machine.name} still has laundry in it. Tap Picked Up first.`, code: 409 };
    startedAt[id] = nowMs;
    save();
    return { machine: get(id, nowMs) };
  }

  function pickUp(id, nowMs = Date.now()) {
    const machine = get(id, nowMs);
    if (!machine) return { error: "Machine not found.", code: 404 };
    if (machine.status === "running") return { error: `${machine.name} isn't finished yet.`, code: 409 };
    if (machine.status === "free") return { error: `${machine.name} is already empty.`, code: 409 };
    delete startedAt[id];
    save();
    return { machine: get(id, nowMs) };
  }

  function cancel(id, nowMs = Date.now()) {
    const machine = get(id, nowMs);
    if (!machine) return { error: "Machine not found.", code: 404 };
    if (machine.status !== "running") return { error: `${machine.name} isn't running.`, code: 409 };
    delete startedAt[id];
    save();
    return { machine: get(id, nowMs) };
  }

  return { list, get, start, pickUp, cancel, file };
}

// True if a machine has everything the Hall page needs.
function isValidMachine(m) {
  if (!m || typeof m !== "object") return false;
  if (typeof m.id !== "string" || !m.id.trim()) return false;
  if (typeof m.name !== "string" || !m.name.trim()) return false;
  if (!TYPES.includes(m.type)) return false;
  if (!STATUSES.includes(m.status)) return false;
  if (m.status === "running") {
    if (!Number.isInteger(m.remainingSeconds) || m.remainingSeconds < 0) return false;
    if (!Number.isInteger(m.totalSeconds) || m.remainingSeconds > m.totalSeconds) return false;
  }
  return true;
}

// How many machines are free, running and done.
function summarize(list) {
  const summary = { free: 0, running: 0, done: 0 };
  for (const m of list) {
    if (m.status in summary) summary[m.status]++;
  }
  return summary;
}

module.exports = {
  STATUSES, TYPES, CYCLE_SECONDS, MACHINES,
  statusAt, createMachineStore, isValidMachine, summarize,
};
