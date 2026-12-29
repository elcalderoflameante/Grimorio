# KDS Session Checks

Only the disposable PostgreSQL database `kds_session_checks` on
`127.0.0.1:15449` with user `checks` is accepted.

```powershell
docker run --detach --rm --name grimorio_kds_session_checks --publish 127.0.0.1:15449:5432 --env POSTGRES_DB=kds_session_checks --env POSTGRES_USER=checks --env POSTGRES_PASSWORD=checks --tmpfs /var/lib/postgresql/data postgres:15
dotnet run --project backend/tests/KdsSession.Checks -c Release
docker stop grimorio_kds_session_checks
```

Real HTTP checks cover eight-hour renewal, expired/revoked sessions, active
accounts and roles, current kitchen permission, branch boundaries, client type,
PIN availability and unchanged database schema. No production services are used.
