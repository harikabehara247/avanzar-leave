# Avanzar Leave

Leave and attendance portal for the Avanzar team. This is a **front-end prototype**: names and emails are the real team, but joining dates, balances, leave and attendance are sample data.

## Run it

Needs Node.js 22 or newer.

    npm install
    npm run dev      # http://localhost:3000
    npm test
    npm run build    # output in dist/

## How it is organised

- `src/core`: people, roles, approvals, notifications, activity log and the data layer
- `src/modules/leave`: leave rules, screens and sample data
- `src/modules/attendance`, `tasks`, `records`, `payroll`: optional modules, switched on or off by a manager under Modules
- `src/ui`: shared components and charts

## Before real use

- **The sign-in is not secure.** The password is shared and checked in the browser. Production needs a separate password for each person, checked on the server.
- **Data stays in each visitor's browser.** One person's request is not visible on another device.
- Replace `src/core/localStorageRepos.ts` with an API and database behind the same interfaces in `src/core/repositories.ts`, and check permissions on the server.
- Delete `src/modules/leave/data/sampleData.ts`.
