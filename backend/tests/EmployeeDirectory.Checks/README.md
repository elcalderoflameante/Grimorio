# Employee Directory Checks

Validates real pagination totals, server-side name/email/identification search,
active filters, branch isolation, stable ordering, invalid inputs and compatibility
with the existing list query used by apps. Only `127.0.0.1:5432/grimorio_checks`
with user `grimorio_checks` is accepted. Test fixtures are rolled back.

Keep connection details in an ignored JSON file with `host`, `port`, `database`,
`username`, `password`. Do not commit credentials.

```powershell
dotnet run --project backend/tests/EmployeeDirectory.Checks --no-launch-profile -- C:\Projects\Grimorio\.tmp\checks-connection.json
```

The web directory uses `GET /api/employees/paged`, returning `items`, `totalCount`,
`pageNumber`, `pageSize`. The legacy `GET /api/employees` array contract is unchanged.
Both require `RRHH.Employees.View`; no schema change is required.

For isolated browser checks, start Vite on port 5183 and run from the repo root:

```powershell
node frontend/tests/personal.browser.mjs
```

Every API call in the browser checks is intercepted. No actual employee,
schedule, payroll or biometric records are created or changed.
