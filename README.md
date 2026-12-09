<div align="center">

# 🧺 DormWash

**Book the machine. Track the cycle. Never make a wasted laundry trip again.**

A laundry app for residence halls that lets students reserve a specific washer or dryer, see a live countdown of their cycle, and report broken machines to maintenance.

[![CI/CD](https://github.com/RyanKeleher/DormWash/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/RyanKeleher/DormWash/actions/workflows/ci-cd.yml)
![Swift](https://img.shields.io/badge/Swift-5.9-F05138?logo=swift&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-17%2B-000000?logo=apple&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)
![Render](https://img.shields.io/badge/Hosted_on-Render-46E3B7?logo=render&logoColor=black)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[** Live board**](https://dormwash-nv6w.onrender.com) · [Features](#-features) · [Getting started](#-getting-started) · [API](#-server-api) · [Contributing](#-contributing)

</div>

---

## 📖 Table of Contents

- [About the Project](#-about-the-project)
- [The Problem](#-the-problem)
- [Who It's For](#-who-its-for)
- [Features](#-features)
- [How It Works](#-how-it-works)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Server API](#-server-api)
- [CI/CD](#-cicd)
- [Security Demos](#-security-demos)
- [Contributing](#-contributing)
- [Roadmap](#-roadmap)
- [License](#-license)
- [Sources](#-sources)

---

## 💡 About the Project

Students don't mind doing laundry; it's essential. What they mind is the uncertainty: hauling a full basket to the laundry room only to find every machine running, broken, or tied up by someone's forgotten load.

**DormWash exists to guarantee the machine is free, not just to tell you where the machines are.**

### Product vision (Moore's template)

| Template | DormWash |
|---|---|
| **For** | Students living on campus in dorms or residence halls |
| **Who** | Are tired of wasted trips to the laundry room and machines tied up by forgotten loads |
| **The** | DormWash app is a laundry reservation system |
| **That** | Lets students book a specific machine and time slot, tracks cycle completion, and reminds them before pickup |
| **Unlike** | A paper sign-up sheet, or no system at all |
| **Our product** | Guarantees the machine is free when you arrive and nudges people to clear their laundry on time |

---

##  The Problem

Three questions drove our research:

1. **What actually causes a wasted trip?** Broken machines, no visibility into what's free, or loads left sitting after a cycle ends.
2. **How do students coordinate machine use today?** Paper sign-up sheets, group chats, or just guessing and hoping.
3. **What makes a reservation trustworthy?** Handling no-shows and machines blocked by someone else's finished laundry.

---

##  Who It's For

**Primary: residence hall students**, especially in dorms where machines are scarce compared to the number of residents and peak hours are competitive:

- First-year residents
- Students without a car
- Students with busy class schedules

**Secondary: Residence Life and facilities staff**, who manage machine uptime and want usage data to plan repairs. Reservation and cycle data can flag a chronically broken machine long before a paper complaint would.

---

##  Features

### Available now

| Feature | Where |
|---|---|
| **Live cycle status (iOS)**: the status screen loads the current cycle from the live server and counts it down, with pull-to-refresh and a live/offline indicator | `appComponents/DormWashStatusView.swift` |
| **Washer screen (iOS)**: animated drum with the cycle time and a *Smart Cycle Prediction* toggle (a mock-up that adds 5 minutes) | `appComponents/WasherTimerView.swift` |
| **Report a Problem (iOS)**: pick an issue (won't start, leaking, won't drain, door stuck, other), add details, and the form checks the input before sending | `appComponents/WasherTimerView.swift` |
| **Dryer and Washer web pages**: one machine at a time, picked from a dropdown of just that tab's machines (it remembers yours), with a live countdown, big **Start** and **Picked Up** buttons, a smaller **Cancel** button, and a Report a Problem form that sends to the server | `appComponents/dryer.html`, `appComponents/washer.html` |
| **Laundry Room (Hall) page**: every washer and dryer in the hall and whether it's free, running or done, with live countdowns | `appComponents/hall.html` |
| **Reports tab**: every maintenance report and its status. Students see the list; staff sign in with a password to mark a report *Maintenance Needed*, *Being Worked On* or *Fixed* | `appComponents/reports.html` |
| **Automated checks**: every push and pull request builds the iOS code, runs its unit tests, tests every web page and smoke-tests the server | `.github/workflows/ci-cd.yml` |

### Planned

- Book a specific washer or dryer for a set time slot
- Reminders before pickup so machines get cleared promptly
- Cycle completion tracking to discourage machine-hogging
- Usage data to help facilities staff spot broken or overused machines

> **How machines work:** the laundry room has 4 washers (Washer 1–4, IDs W1–W4) and 4 dryers (Dryer 1–4, IDs D1–D4). Every machine starts **free**. On the Washer or Dryer tab, **Start** runs it for everyone (30 minutes for a washer, 45 for a dryer), it turns **done** when the time runs out, and **Picked Up** makes it free again. **Cancel** stops a running cycle after an "Are you sure?". The Hall page and every other viewer see the change. Reports from the web pages are saved on the server, but the iOS Report a Problem form doesn't send to the server yet, and the older iOS status screen still shows its own repeating 45-minute demo cycle from `GET /machines`.

---

##  How It Works

```mermaid
flowchart LR
    A["📱 iOS app<br/>(SwiftUI)"] <-- "/machines" --> S["🖥️ DormWash server<br/>server.js on Render"]
    B["🌐 Web browser<br/>Dryer · Washer · Hall · Reports"] <-- "pages, /machines/all, /machines/:id/start…, /api/reports" --> S
    S -- "saves reports" --> D[("data/reports.json")]
    G["🐙 GitHub<br/>main branch"] -- "auto-deploy" --> S
```

1. The **iOS app** and the **web pages** ask the server for the machines and their cycles.
2. The **server** works out the time left from the clock, so every viewer sees the same countdown.
3. Reports sent from the web pages are **saved to a file** on the server; staff update their status from the Reports tab.
4. Every merge to `main` **redeploys the server on Render automatically**.

---

##  Project Structure

```
DormWash/
├── appComponents/                   # Every screen, in Swift and as a web page
│   ├── WasherTimerView.swift        # Washer screen + Report a Problem form + request validation
│   ├── DormWashStatusView.swift     # Main status screen, live countdown, server connection
│   ├── dryer.html                   # Dryer web page, shown at "/"
│   ├── washer.html                  # Washer web page, shown at "/washer"
│   ├── hall.html                    # Every washer and dryer, shown at "/hall"
│   └── reports.html                 # Maintenance reports and staff status updates, shown at "/reports"
├── Package.swift                    # Lets Xcode and CI build the Swift code as a package
├── Tests/
│   ├── DormWashTests/               # Swift unit tests for validation, timers, and view models
│   └── web/                         # Node tests for server.js and the web pages
│       ├── helpers.js               # Shared setup: starts a copy of server.js on a given port
│       ├── reports.test.js          # Reports tab, /api/reports, staff sign-in
│       ├── washer.test.js           # Washer page
│       ├── dryer.test.js            # Dryer page and /machines
│       ├── machines.test.js         # Hall page, machines.js, /machines/all and the Start / Picked Up / Cancel endpoints
│       ├── status.test.js           # /status health check
│       └── validateMachineId.test.js
├── Security/                        # CWE examples written for the DormWash domain (see Security Demos)
├── server.js                        # The live server on Render (web pages + /machines + /api/reports + /status)
├── machines.js                      # The 8 machines, their free / running / done state, and Start / Picked Up / Cancel
├── reports.js                       # Maintenance reports: checks them, saves them to data/reports.json
├── package.json                     # Start and test scripts for server.js
├── .nvmrc                           # Node version (22) for `nvm use`
├── server/                          # Older Express API for maintenance reports (not deployed; smoke-tested in CI)
│   ├── index.js
│   ├── smoke-test.js
│   └── package.json
├── .github/workflows/ci-cd.yml      # GitHub Actions: build, test, deploy
└── LICENSE
```

---

##  Getting Started

### Prerequisites

- **macOS with Xcode 15+** for the iOS app
- **Node.js 22 LTS+** for the server and its tests
- **Git** and a code editor (VS Code works well)

### 1. Clone the repository

```bash
cd ~
git clone https://github.com/RyanKeleher/DormWash.git
cd DormWash
```

If Git says the `DormWash` folder already exists, see [Troubleshooting](#troubleshooting).

### 2. Run the iOS app

1. In Xcode, choose **File → Open…** and select the `DormWash` folder. It opens as a Swift package.
2. Open `appComponents/DormWashStatusView.swift` or `appComponents/WasherTimerView.swift` and use the **Canvas** (Option+Cmd+Return) to preview the screens.
3. Press **Cmd+U** to run the unit tests.

### 3. Run the server locally

```bash
npm start
```

Then open [http://localhost:3000](http://localhost:3000) for the Dryer page, or `/washer`, `/hall` and `/reports` for the other tabs. To be able to change report statuses locally, start it with a staff password (see [Staff password](#staff-password)).

To run the maintenance-report API and its tests:

```bash
cd server
npm install
npm test     # smoke-tests every endpoint
npm start    # runs on http://localhost:3000
```

---

##  Running the Unit Tests

Install prerequisites. You need [Git](https://git-scm.com/) and Node.js 22 LTS or newer. Verify with:

```
git --version
node -v
```

If your Node version is wrong, install nvm ([nvm-windows](https://github.com/coreybutler/nvm-windows) on Windows). After cloning, run `nvm install` and `nvm use` from the repository root (the version is read from `.nvmrc`). On nvm-windows, run `nvm install 22` and `nvm use 22` instead.

1. Clone the `main` branch. Start from your home folder (or any folder that doesn't already have a `DormWash` folder in it), and run the two lines one at a time so you can see the clone finish before you `cd`:

```
cd ~
git clone --branch main https://github.com/RyanKeleher/DormWash.git
cd DormWash
```

Check that you're in the right place: `ls` (or `dir` on Windows) should list `package.json`, `server.js` and `Tests`. If it doesn't, see [Troubleshooting](#troubleshooting) below.

There is nothing to `npm install`. The page tests use Node's built-in test runner and only Node's built-in modules.

2. Run all unit tests.

```
npm test
```

Expected: 104 passing tests across the six files in `Tests/web/`. Each file starts its own copy of `server.js` on its own port (4101–4108), so you don't need `npm start` running first, and no internet connection is needed.

| File | Script | Tests |
|---|---|---|
| `reports.test.js` | `npm run test:reports` | 23 |
| `machines.test.js` (Hall + machine buttons) | `npm run test:hall` | 32 |
| `dryer.test.js` | `npm run test:dryer` | 24 |
| `washer.test.js` | `npm run test:washer` | 22 |
| `validateMachineId.test.js` | | 2 |
| `status.test.js` | | 1 |

> **Adding a test that starts a server?** Pick a port no other test file uses. `npm test` runs the files at the same time, so two files on the same port make one of them fail at random with `EADDRINUSE` / `fetch failed`.

3. Run only the Reports page tests.

```
npm run test:reports
```

Expected: 23 passing tests. These check `/reports` (`appComponents/reports.html`) and `/api/reports`: every page has the Reports tab, new reports start as *Maintenance Needed*, only staff with the password can change a status, only the three statuses are allowed, reports are saved to the file and are still there after a restart, report text is escaped, and bad reports are rejected with the right message.

4. Run only the Washer page tests.

```
npm run test:washer
```

Expected: 22 passing tests. These check `/washer` (`appComponents/washer.html`): the dropdown lists only washers, the tab shows one washer and remembers yours, the Start / Picked Up / Cancel buttons and when each can be used, the timer and its `MM:SS` format, the Report a Problem validation rules, and that the server accepts every washer issue in the dropdown.

5. Run only the Dryer page tests.

```
npm run test:dryer
```

Expected: 24 passing tests. These check `/` (`appComponents/dryer.html`) and `/machines`: the dropdown lists only dryers, the tab shows one dryer and remembers yours, the Start / Picked Up / Cancel buttons and when each can be used, the shared dryer cycle, the countdown and its restart at 45:00, and that the server accepts every dryer issue in the dropdown.

6. Run only the Hall page tests.

```
npm run test:hall
```

Expected: 32 passing tests. These check `/hall` (`appComponents/hall.html`), `machines.js`, `/machines/all` and the Start / Picked Up / Cancel endpoints: 4 washers and 4 dryers with different names, every machine starts free, Start runs a washer for 30:00 and a dryer for 45:00, each button only works in the right state, machine states survive a restart, and machine names are escaped before they're shown.

You can also run any one file with Node directly, for example `node --test Tests/web/washer.test.js`. `Tests/web/helpers.js` holds the setup the test files share and isn't a test file itself.

### Running the Tests on Another Computer

Clone `main` and run the tests:

```
git clone --branch main https://github.com/RyanKeleher/DormWash.git
cd DormWash
npm test
```

You should see `ℹ tests 104` and `ℹ pass 104` at the end. The tests work on macOS, Windows, and Linux. They start the real `server.js` locally, so no phone, simulator, Xcode, or Render account is needed. On Windows, run the commands in PowerShell, Git Bash, or Command Prompt.

> **Windows PowerShell:** if you see *"npm.ps1 cannot be loaded because running scripts is disabled on this system"*, type `npm.cmd` instead of `npm` (for example `npm.cmd test` or `npm.cmd run test:washer`), or allow local scripts once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### Troubleshooting

**`fatal: destination path 'DormWash' already exists and is not an empty directory.`**

You already have a `DormWash` folder where you're cloning, so Git downloaded nothing. If you run `cd DormWash` next anyway, you end up in that old folder (or a folder inside it), not a fresh copy. Pick one fix:

- Update the copy you have, if it's a clone of this repo: `cd DormWash`, then `git pull`.
- Or set the old folder aside and clone fresh:

  ```
  mv DormWash DormWash-old
  git clone --branch main https://github.com/RyanKeleher/DormWash.git
  cd DormWash
  ```

  On Windows Command Prompt, use `ren DormWash DormWash-old` instead of `mv`.

**`npm error enoent Could not read package.json`**

You're not in the repository's top folder. Look at the path in the error: it should end in `DormWash/package.json`. Run `ls` (or `dir`) and check for `package.json`. If it isn't there, `cd` up a level or into the right folder, or follow the fix above for a fresh clone. On a Mac, folder names ignore capital letters, so `cd DormWash` can land you in a different folder with a similar name.

**`node --test` doesn't find any tests, or the test command errors on `*.test.js`**

Your Node is older than 22. Check with `node -v`, then update Node (see the nvm note above).

---

##  Server API

The live server is at **https://dormwash-nv6w.onrender.com**.

| Method | Endpoint | Returns |
|---|---|---|
| `GET` | `/` | The Dryer page (unknown pages also show it) |
| `GET` | `/washer` | The Washer page |
| `GET` | `/hall` | The Laundry Room page: every washer and dryer and whether it's free, running or done |
| `GET` | `/machines` | The current cycle as JSON |
| `GET` | `/machines/all` | Every machine as JSON: `id`, `name`, `type`, `status` (`free`, `running` or `done`), and `remainingSeconds` / `totalSeconds` while running |
| `POST` | `/machines/:id/start` | **Start** button: a free machine starts its cycle (washer 30 min, dryer 45 min). `409` with a message if it's running or done |
| `POST` | `/machines/:id/picked-up` | **Picked Up** button: a done machine becomes free. `409` if it's free or still running |
| `POST` | `/machines/:id/cancel` | **Cancel** button: a running machine stops and becomes free. `409` if it isn't running |
| `GET` | `/reports` | The Reports page |
| `GET` | `/status` | A health check: `{"message": "DormWash server is running"}` |
| `GET` | `/api/reports` | Every maintenance report as JSON, each with a `status` |
| `POST` | `/api/reports` | Sends a report. Body: `{ "machineID": "W4", "issue": "Leaking", "details": "..." }`. It starts as `Maintenance Needed` |
| `PATCH` | `/api/reports/:id` | **Staff only.** Changes a report's status. Header `Authorization: Bearer <staff password>`, body `{ "status": "Being Worked On" }`. Status must be `Maintenance Needed`, `Being Worked On` or `Fixed` |
| `POST` | `/api/staff/login` | Checks the staff password. Body: `{ "password": "..." }` |

`/all` (the old All tab) now redirects to `/reports`, and `POST /reports` still works for anything using the old address.

### Staff password

Only staff can change a report's status. The password is **not** in the code: the server reads it from an `ADMIN_PASSWORD` setting.

- **On Render:** open the service, go to **Environment**, add `ADMIN_PASSWORD` with the password you want, and save. Render restarts the server with it.
- **On your computer:** `ADMIN_PASSWORD=pick-a-password npm start` (PowerShell: `$env:ADMIN_PASSWORD="pick-a-password"; npm start`).

If `ADMIN_PASSWORD` isn't set, students can still send and see reports, but nobody can change a status. After 5 wrong passwords from one address, sign-in is locked for 15 minutes.

### Where reports and machine states are saved

Reports are saved to `data/reports.json` and machine states (which machines are running or done) to `data/machines.json`. Git ignores this folder. Set `REPORTS_FILE` or `MACHINES_FILE` to save them somewhere else. They survive a restart of the server on the same computer.

> ⚠️ **Render's free tier doesn't keep files.** Saved reports and machine states are wiped whenever Render redeploys, restarts, or wakes the server from sleep (every machine goes back to free). To keep them on Render, add a [persistent disk](https://render.com/docs/disks) (paid plans) and set `REPORTS_FILE` and `MACHINES_FILE` to paths on it, such as `/var/data/reports.json` and `/var/data/machines.json`, or move them to a database.

**Example: `GET /machines`**

```json
{
  "machineName": "Dryer 3",
  "stage": "Drying",
  "remainingSeconds": 1590,
  "totalSeconds": 2700
}
```

The Express API in `server/` adds endpoints for maintenance reports. It isn't deployed yet and stores reports in memory only:

| Method | Endpoint | What it does |
|---|---|---|
| `POST` | `/maintenance-requests` | Saves a report. Body: `{ "machineID": "W4", "issue": "Leaking", "details": "..." }` |
| `GET` | `/maintenance-requests` | Lists saved reports |

> ⏳ The server runs on Render's free tier, so it goes to sleep after about 15 minutes without visitors. The first request after that can take up to a minute while it wakes up.

---

##  CI/CD

Every push and pull request runs the [CI/CD workflow](.github/workflows/ci-cd.yml) on GitHub Actions:

| Job | What it does |
|---|---|
| **iOS build & tests** | Builds the SwiftUI code on a Mac runner and runs the unit tests in `Tests/DormWashTests` on an iPhone simulator |
| **Server smoke test** | Installs the server in `server/` and checks every endpoint with `npm test` |
| **Web page tests** | Starts `server.js` and runs the Reports, Washer, Dryer, Hall and status tests in `Tests/web` |
| **Security demos** | Compiles and runs every Java demo in `Security/`, so a demo that stops compiling or crashes shows as a red check |
| **Deploy** | Runs only on `main`, after all checks pass. It packages the server as a downloadable build, and redeploys on Render if a `RENDER_DEPLOY_HOOK_URL` repository secret is set |

Render also redeploys `server.js` automatically whenever `main` changes.

The **CI/CD badge** at the top shows the latest finished run on `main`. On `main`, a run that has started always finishes: a push made while it's running waits its turn (if several pile up, only the newest runs). On a pull request, pushing again cancels the older run, which then shows as cancelled; that's expected. A cancelled iOS job with no steps usually means no Mac runner was free; use **Re-run failed jobs**.

> When you add a new `.swift` file to `appComponents/`, add its name to `sources` in `Package.swift` so CI builds it.

---

##  Security Demos

The `Security/` folder holds stand-alone examples of common weaknesses ([CWE](https://cwe.mitre.org/)) set in DormWash, each showing the vulnerable version and the fix. They aren't part of the app, but CI compiles and runs every one of them (the **Security demos** job).

| File | Weakness | Example |
|---|---|---|
| `MissingAuthentication.java` | CWE-306: Missing Authentication for Critical Function | Starting or stopping machines and cancelling reservations without a verified session |
| `MissingAuthorization.java` | CWE-862: Missing Authorization | A logged-in student acting on someone else's reservation; only RAs may override |
| `OutOfBoundsRead.java` | CWE-125: Out-of-bounds Read | Unchecked dryer numbers and hour slots from the client |
| `ValidateMachineId.js` | Input validation | Express middleware that only accepts positive whole-number machine IDs (tested in `Tests/web/validateMachineId.test.js`) |

Run a Java demo from the `Security/` folder with `javac <Name>.java && java <Name>`, for example `javac OutOfBoundsRead.java && java OutOfBoundsRead`. When you add a demo, give its public class the same name as the file, or it won't compile.

---

##  Contributing

We use a **branch → pull request → merge** workflow. Never commit straight to `main`.

```bash
# 1. Start from the latest main
git checkout main
git pull origin main

# 2. Create a branch for your change (no spaces in the name)
git checkout -b my-feature

# 3. Make your changes, then check what changed
git status
git diff

# 4. Stage and commit
git add appComponents/WasherTimerView.swift
git commit -m "feat: describe your change"

# 5. Push your branch
git push -u origin my-feature
```

6. On GitHub, click **Compare & pull request**, describe your change, and create the PR.
7. Wait for the CI checks to pass, get a teammate to review, then **Merge**.
8. Render redeploys automatically after the merge.

---

##  Roadmap

- [x] Product vision and research questions
- [x] Washer timer and Report a Problem screens
- [x] Live server on Render with a web board
- [x] Status screen connected to the server
- [x] CI/CD with GitHub Actions
- [ ] **Validate the research questions**: short resident survey on peak-hour frustration and current coordination habits
- [ ] **Booking flow**: wireframe the reserve-a-slot and cycle-reminder experience for one laundry room
- [x] **Machine map**: a live view of a hall's washers and dryers (Hall page)
- [x] Machine picker on the Washer and Dryer pages
- [x] Reports tab with staff status updates (web)
- [ ] Store machines, reservations, and reports in a real database
- [ ] Send the iOS Report a Problem form to the server
- [ ] Pickup reminders with push notifications

---

##  License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.

---

##  Sources

- A. Pratts and S. Moquino, "ADVICE COLUMN: Campus laundry is the college experience no one talks about," *Hilltop Views*, Oct. 12, 2025.
- "Blocked," *Refinery29.com*, 2026.
- "5 Challenges Of Doing Laundry In College (And The Effortless Solution)," *The WashRoom Laundry Service*, Aug. 22, 2025.

---

<div align="center">

Made with 🧺 by the DormWash team · [View contributors](https://github.com/RyanKeleher/DormWash/graphs/contributors)

</div>
