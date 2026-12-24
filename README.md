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
