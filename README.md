# Rosterline

**A smart monthly roster management system for multi-brand operations.**

Rosterline helps operations teams plan, generate, validate, and update monthly rosters across brands, processes, employees, and pods.

## Repository

- [Source repository](https://github.com/thisismoin7/Smart-Roaster-Management-System)
- [Initial commit](https://github.com/thisismoin7/Smart-Roaster-Management-System/commit/e64079ba3422710c583da96b97e9e8522d5b7e79)

- React frontend
- Node.js backend with no runtime dependencies
- Deterministic scheduling engine
- JSON-file persistence

## Features

- Generate monthly rosters from configurable coverage rules
- Manage employees, pods, brands, processes, assignments, leave, and holidays
- View rosters by company, pod, brand, process, or employee
- Detect mandatory conflicts and soft warnings
- Revalidate manual edits immediately
- Preview and repair changes after a roster is generated
- Compare plans, publish rosters, and export CSV files

## Quick start

### Development

Node.js 18 or newer is required.

Start the API:

```bash
cd backend
npm start
```

The API is available at `http://localhost:3001`.

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
```

The frontend is available at `http://localhost:5173` and proxies `/api` requests to port `3001`.

### Production

Build the frontend and serve it with the API from one URL:

```bash
npm run install:all
npm run build
npm start
```

Open `http://localhost:3001`.

The Node server serves `frontend/dist` and `/api`. To run the frontend and API separately, set `VITE_API_URL` during the frontend build and `ALLOW_ORIGIN` for the API. Example environment files are included in the `frontend` and `backend` directories.

## Docker

The included Dockerfile creates a single-container production image:

```bash
docker build -t rosterline .
docker run --rm -p 3001:3001 -v rosterline-data:/data rosterline
```

Open `http://localhost:3001`.

## Tests

Run the backend test suite with Node's built-in test runner:

```bash
cd backend
npm test
```

No test dependencies need to be installed.

## Sample data

The seed data demonstrates a realistic mix of staffing patterns:

- 34 employees
- 25 brands
- 4 pods
- 20 single-resource brands
- 5 brands with 2-3 assigned employees
- Shared processes
- 3 employees assigned to 2 brands

See `backend/src/seed.js` to inspect or modify the sample setup.

## Project structure

```text
frontend/
  React and Vite UI

backend/src/
  server.js  - HTTP API, validation, persistence, and view model
  engine.js  - Pure scheduling, validation, repair, and suggestion functions
  seed.js    - Fictional sample data
```

The scheduling engine is pure: it accepts JSON-like data and returns JSON-like results without performing I/O. This keeps generation and validation consistent between tests and the API.

The frontend does not schedule rosters. Every mutating API response includes a freshly analysed view model, preventing the UI from displaying data that has not been validated.

## How scheduling works

### 1. Configuration model

The application uses six main collections:

| Collection | Purpose |
|---|---|
| `employees` | Pod, weekly-off count, preferred days, skills, and floating status |
| `brands` | Groups of processes; a brand does not own staff directly |
| `processes` | Brand membership, operating calendar, and staffing requirements |
| `pods` | Leads and groups of employees |
| `assignments` | Many-to-many employee-to-process assignments |
| `absences` | Leave, comp-offs, holidays, and other fixed unavailability |

An employee can own several processes or brands. A process can have several assigned employees.

### 2. Roster generation

A roster stores deviations instead of every shift assignment:

- Weekly offs
- Holiday work
- Cover assignments

Leave, comp-offs, and holiday offs are derived from source data. The engine therefore keeps these values consistent when configuration changes.

Generation places weekly offs one week at a time, choosing the lowest-cost valid day. The cost:

- Penalises process gaps and overloaded teams
- Rewards preferred off days
- Distributes coverage across the organisation

A repair pass then fills remaining gaps by shifting weekly offs or assigning backup cover.

### 3. Validation

`analyze()` is the single validation source. It compares required and available staff for every process and day, then reports:

- Missing or understaffed coverage
- Missing weekly rest
- Runs longer than allowed
- Process and workload overload
- Invalid or unskilled cover
- Missed employee preferences

Issues are separated into:

- **Errors:** mandatory coverage and rule failures
- **Warnings:** soft limits and operational risks
- **Preferences:** missed optional preferences

## Scheduling rules

These assumptions are configurable in **Setup** and **Rules**:

- Weeks run Monday through Sunday.
- Employees receive `weeklyOffs` rest days per week by default: 1.
- Partial weeks with fewer than 4 days are not checked.
- Leave, comp-off, and public-holiday offs count as rest.
- An employee may work at most 6 consecutive days.
- An employee may handle at most 4 processes per day.
- An employee may cover at most 2 processes outside their normal assignments per day.
- Public holidays use one global calendar.
- A `365 days` process operates on holidays; other processes close.
- Cover requires a matching skill: CS, ACC, NDR, or RET.
- Approved leave and comp-offs are fixed. The system does not move or cancel them.
- Each pod has one floating backup who is not assigned to a specific brand.
- The current model supports one shift per day.

## Sample edge cases

### Single-resource brands

When only one employee owns a brand, leave or a weekly off on a required day creates a gap.

The resolver looks for cover in this order:

1. Another employee assigned to the brand
2. A pod floating backup
3. A same-pod employee
4. An employee from another pod

Brands with multiple employees distribute weekly offs based on available slack, making it easier to maintain minimum coverage.

### Fixed leave

Approved leave and comp-offs cannot be scheduled away. A required process becomes a coverage gap, and the engine:

1. Reports the unavailability clearly
2. Checks for a skilled employee who is working
3. Applies workload limits
4. Leaves unresolved gaps open for manager review

Publishing unresolved critical gaps requires explicit acknowledgement.

## Automation and human decisions

### Automated

- Weekly-off placement
- Backup cover suggestions
- Minimal repair after changes
- Plan comparison
- Coverage and rule validation

### Manual

- Approving or moving leave
- Accepting cover assignments
- Resolving gaps that no rule can solve
- Publishing a roster

Automatic cover assignments are tagged so they can be reviewed and removed.

## API

The API is available under `/api`. Mutating endpoints use `PATCH`, `POST`, and `DELETE` and return the full, freshly analysed view model.

| Area | Operations |
|---|---|
| Roster | Generate, validate, edit, repair, publish |
| Employees | Add, edit, remove |
| Pods and brands | Add, edit, remove |
| Processes | Add, edit, remove |
| Assignments | Add and remove |
| Absences | Add, edit, remove |
| Holidays and rules | Configure and update |

