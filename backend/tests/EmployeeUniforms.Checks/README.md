# Employee Uniform Checks

Runs custody, partial return, concurrency, idempotency, branch isolation and
HTTP authorization checks against an isolated PostgreSQL database. It applies
migrations and adds uniquely named test fixtures; it never resets the database.
It rejects any target except `127.0.0.1:5432/grimorio_checks` with user
`grimorio_checks`. Keep connection credentials in a Git-ignored local JSON file
with keys `host`, `port`, `database`, `username`, and `password`.

From the repository root (use an absolute connection file path):

```powershell
dotnet run --project backend/tests/EmployeeUniforms.Checks --no-launch-profile -- C:\Projects\Grimorio\.tmp\checks-connection.json
```

For browser checks, start Vite in `frontend` on port 5180 and run from the root:

```powershell
node frontend/tests/employeeUniforms.browser.mjs
```

The browser test intercepts every API request and does not write real employee
data. It uses local Edge and Playwright from the ignored browser tools directory.
Override `EMPLOYEE_TEST_URL` or `PLAYWRIGHT_MODULE` for other local setups.
