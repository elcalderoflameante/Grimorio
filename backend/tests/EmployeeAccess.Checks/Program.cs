using AutoMapper;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using Grimorio.Application.Features.Employees.Queries;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Employees.Commands;
using Grimorio.Infrastructure.Features.Employees.Queries;
using Grimorio.Infrastructure.Mappings;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Security;
using Grimorio.SharedKernel.Constants;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Grimorio.API.Controllers;
using Grimorio.Application.Features.Users.Commands;
using Grimorio.Infrastructure.Features.Users.Commands;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using MediatR;
using System.Reflection;
using System.Security.Claims;

var connection = Environment.GetEnvironmentVariable("EMPLOYEE_ACCESS_CHECKS_CONNECTION") ?? throw new Exception("Missing isolated connection");
var target = new NpgsqlConnectionStringBuilder(connection);
if (target.Host != "127.0.0.1" || target.Port != 5432 || target.Database != "grimorio_checks" || target.Username != "grimorio_checks")
    throw new Exception("Only the dedicated local grimorio_checks database is allowed");
var options = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).Options;
GrimorioDbContext Db() => new(options);
var mapper = new MapperConfiguration(c => c.AddProfile<MappingProfile>(), NullLoggerFactory.Instance).CreateMapper();
var hashing = new PasswordHashingService();
var count = 0;
void Check(bool value, string label) { if (!value) throw new Exception(label); count++; }
async Task Reject(Func<Task> action, string label) {
    try { await action(); }
    catch (InvalidOperationException) { count++; return; }
    throw new Exception(label);
}
var suffix = Guid.NewGuid().ToString("N");
var branch = new Branch { Name = "Employee access checks", Code = suffix[..10] };
var foreign = new Branch { Name = "Other checks", Code = suffix[10..20] };
var position = new Position { Name = "Waiter", BranchId = branch.Id, BranchIdParent = branch.Id };
var role = new Role { Name = "Waiter", BranchId = branch.Id };
var admin = new Role { Name = AppConstants.Roles.Admin, BranchId = branch.Id };
var foreignRole = new Role { Name = "Foreign role", BranchId = foreign.Id };
await using (var db = Db()) {
    await db.Database.MigrateAsync();
    db.AddRange(branch, foreign, position, role, admin, foreignRole);
    await db.SaveChangesAsync();
}
CreateEmployeeCommand New(EmployeeAccessDto? access = null) => new() {
    BranchId = branch.Id, FirstName = "Maria", LastName = "Checks", IdentificationNumber = Guid.NewGuid().ToString("N")[..10],
    Email = $"staff-{Guid.NewGuid():N}@checks.invalid", Phone = "0999999999", PositionId = position.Id,
    HireDate = DateTime.UtcNow.AddDays(-10), Access = access,
};
EmployeeAccessDto Access(string action = "Create") => new() { Action = action,
    Email = $"user-{Guid.NewGuid():N}@checks.invalid", TemporaryPassword = "Temporary-checks-123", RoleIds = [role.Id] };
async Task<EmployeeDto> Create(CreateEmployeeCommand command) {
    await using var db = Db();
    return await new CreateEmployeeCommandHandler(db, mapper, hashing).Handle(command, default);
}
async Task<EmployeeDto> Update(Guid id, bool active = true, EmployeeAccessDto? access = null, DateTime? termination = null, Guid actor = default) {
    await using var db = Db();
    var employee = await db.Employees.AsNoTracking().SingleAsync(e => e.Id == id);
    return await new UpdateEmployeeCommandHandler(db, mapper, hashing).Handle(new UpdateEmployeeCommand {
        BranchId = branch.Id, EmployeeId = id, ActorId = actor, FirstName = employee.FirstName, LastName = employee.LastName,
        Email = employee.Email, Phone = employee.Phone, IdentificationNumber = employee.IdentificationNumber, PositionId = employee.PositionId,
        IsActive = active, Access = access, TerminationDate = termination,
    }, default);
}
var plain = await Create(New());
Check(plain.UserId == null, "Employees do not require an account");
var credentials = Access();
var created = await Create(New(credentials));
Check(created.UserId.HasValue && created.UserEmail == credentials.Email, "Atomic creation returns linked user");
await using (var db = Db()) {
    var user = await db.Users.Include(u => u.UserRoles).SingleAsync(u => u.Id == created.UserId);
    Check(user.EmployeeId == created.Id && user.MustChangePassword && hashing.VerifyPassword(credentials.TemporaryPassword, user.PasswordHash), "Password is hashed and must change");
    Check(user.UserRoles.Single().RoleId == role.Id, "Role persists atomically");
    db.UserPushTokens.Add(new UserPushToken { BranchId = branch.Id, UserId = user.Id, Token = suffix });
    await db.SaveChangesAsync();
    Check(await UserAccessPolicy.HasCurrentSessionAsync(db, user.Id, branch.Id, user.AuthVersion, true, default), "Initial session works");
}
var duplicate = New(Access()); duplicate.Access!.Email = credentials.Email.ToUpperInvariant();
await Reject(() => Create(duplicate), "Duplicate account accepted");
await using (var db = Db()) Check(!await db.Employees.AnyAsync(e => e.IdentificationNumber == duplicate.IdentificationNumber), "Duplicate email rolls back employee creation");
var invalidRole = New(Access()); invalidRole.Access!.RoleIds = [foreignRole.Id];
await Reject(() => Create(invalidRole), "Foreign role accepted");
await using (var db = Db()) Check(!await db.Employees.AnyAsync(e => e.IdentificationNumber == invalidRole.IdentificationNumber), "Invalid role rolls back employee");
var inactive = await Update(created.Id, false);
Check(!inactive.IsActive && inactive.UserIsActive == false, "Deactivation cascades");
await using (var db = Db()) {
    Check(!await UserAccessPolicy.HasCurrentSessionAsync(db, created.UserId!.Value, branch.Id, 0, true, default), "Old session rejected");
    Check(!await db.UserPushTokens.Where(t => t.UserId == created.UserId).AnyAsync(t => t.IsActive), "Push tokens revoked");
    Check(await db.Users.AnyAsync(u => u.Id == created.UserId && !u.IsDeleted), "Account history preserved");
}
Check((await Update(created.Id)).UserIsActive == false, "Rehiring alone never reactivates access");
Check((await Update(created.Id, access: Access("Reactivate"))).UserIsActive == true, "Explicit reactivation works");
await using (var db = Db()) Check(!await UserAccessPolicy.HasCurrentSessionAsync(db, created.UserId!.Value, branch.Id, 0, true, default), "Reactivation does not resurrect old session");
await Reject(() => Update(created.Id, false, actor: created.UserId!.Value), "Self-deactivation allowed");
await Reject(() => Update(created.Id, termination: DateTime.UtcNow.AddDays(5)), "Future termination allowed");
Check(!(await Update(created.Id, termination: DateTime.UtcNow.AddDays(-1))).IsActive, "Effective termination inactivates employee");
var existing = new User { BranchId = branch.Id, Email = $"link-{suffix}@checks.invalid", PasswordHash = "unused", IsActive = false };
await using (var db = Db()) { db.Users.Add(existing); await db.SaveChangesAsync(); }
Check((await Update(plain.Id, access: new() { Action = "Link", UserId = existing.Id })).UserId == existing.Id, "Existing account linked");
var another = await Create(New());
await Reject(() => Update(another.Id, access: new() { Action = "Link", UserId = existing.Id }), "Linked account reused");
var foreignUser = new User { BranchId = foreign.Id, Email = $"foreign-{suffix}@checks.invalid", PasswordHash = "unused" };
await using (var db = Db()) { db.Users.Add(foreignUser); await db.SaveChangesAsync(); }
await Reject(() => Update(another.Id, access: new() { Action = "Link", UserId = foreignUser.Id }), "Foreign account linked");
var adminAccess = Access(); adminAccess.RoleIds = [admin.Id];
var administrator = await Create(New(adminAccess));
await Reject(() => Update(administrator.Id, false), "Last administrator inactivated");
await using (var db = Db()) Check((await db.Employees.SingleAsync(e => e.Id == administrator.Id)).IsActive, "Last-admin rejection rolls back employee");
var secondAdminAccess = Access(); secondAdminAccess.RoleIds = [admin.Id];
await Create(New(secondAdminAccess));
Check(!(await Update(administrator.Id, false)).IsActive, "An administrator can leave when another remains active");
await using (var db = Db()) {
    var accessOptions = await new GetEmployeeAccessOptionsHandler(db).Handle(new(branch.Id), default);
    Check(accessOptions.Roles.All(r => r.RoleId != foreignRole.Id) && accessOptions.Users.All(u => u.Id != foreignUser.Id), "Options are branch isolated");
    var detail = await new GetEmployeeQueryHandler(db, mapper).Handle(new() { BranchId = branch.Id, EmployeeId = created.Id }, default);
    Check(detail!.UserRoles.Contains(role.Name), "Linked roles shown for review");
}
var technical = new User { BranchId = branch.Id, Email = $"technical-{suffix}@checks.invalid", PasswordHash = "unused" };
await using (var db = Db()) {
    db.AddRange(technical, new UserRole { BranchId = branch.Id, UserId = technical.Id, RoleId = role.Id });
    await db.SaveChangesAsync();
}
foreach (var active in new[] { false, true }) {
    await using var db = Db();
    await new UpdateUserCommandHandler(db).Handle(new() { BranchId = branch.Id, UserId = technical.Id,
        Dto = new() { FirstName = "Technical", LastName = "Checks", IsActive = active } }, default);
}
await using (var db = Db()) Check(!await UserAccessPolicy.HasCurrentSessionAsync(db, technical.Id, branch.Id, 0, true, default),
    "The Users screen also revokes sessions permanently across reactivation");
await using (var db = Db()) await Reject(() => new DeleteUserCommandHandler(db).Handle(new() {
    UserId = foreignUser.Id, BranchId = branch.Id }, default), "Foreign user deletion allowed");
var adminThreeAccess = Access(); adminThreeAccess.RoleIds = [admin.Id];
var thirdAdmin = await Create(New(adminThreeAccess));
Guid otherAdmin;
await using (var db = Db()) otherAdmin = await db.Users.Where(UserAccessPolicy.ActiveAccount)
    .Where(u => u.BranchId == branch.Id && u.Id != thirdAdmin.UserId && u.UserRoles.Any(ur => ur.RoleId == admin.Id))
    .Select(u => u.EmployeeId!.Value).SingleAsync();
async Task<bool> TryLeave(Guid id) { try { await Update(id, false); return true; } catch (InvalidOperationException) { return false; } }
var concurrent = await Task.WhenAll(TryLeave(thirdAdmin.Id), TryLeave(otherAdmin));
Check(concurrent.Count(left => left) == 1, "Concurrent departures cannot remove both administrators");
await using (var db = Db()) {
    var lastAdmin = await db.Users.Where(UserAccessPolicy.ActiveAccount).SingleAsync(u => u.BranchId == branch.Id
        && u.UserRoles.Any(ur => ur.RoleId == admin.Id));
    await Reject(() => new DeleteUserCommandHandler(db).Handle(new() { UserId = lastAdmin.Id, BranchId = branch.Id }, default),
        "The Users screen must also protect the last administrator");
}
await using (var db = Db()) await new DeleteEmployeeCommandHandler(db).Handle(new() { BranchId = branch.Id, EmployeeId = plain.Id }, default);
await using (var db = Db()) Check(await db.Employees.IgnoreQueryFilters().AnyAsync(e => e.Id == plain.Id && e.IsDeleted)
    && await db.Users.AnyAsync(u => u.Id == existing.Id && !u.IsActive && !u.IsDeleted), "Employee soft deletion preserves its inactive account");
EmployeesController Controller(bool update) => new(DispatchProxy.Create<IMediator, NeverMediator>(), new TestAuthorization(update)) {
    ControllerContext = new() { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([
        new Claim("BranchId", branch.Id.ToString()), new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], "checks")) } },
};
Check(await Controller(false).CreateEmployee(new() { Access = Access() }) is ForbidResult, "HR permission cannot create an account");
Check(await Controller(false).UpdateEmployee(another.Id, new() { Access = Access("Reactivate") }) is ForbidResult, "HR permission cannot reactivate an account");
Check(await Controller(true).CreateEmployee(new() { Access = Access() }) is ForbidResult, "Users.Update alone cannot create accounts");
await using (var db = Db()) {
    var sessions = new Grimorio.API.Services.UserSessionRegistry();
    var aborted = 0;
    sessions.Register("employee-connection", created.UserId!.Value, () => aborted++);
    sessions.Register("foreign-connection", foreignUser.Id, () => aborted += 100);
    await sessions.RevokeEmployeeAsync(db, branch.Id, created.Id, default);
    Check(aborted == 1, "Revocation closes only the employee's real-time connections");
    sessions.Revoke(created.UserId.Value);
    Check(aborted == 1, "Closing sessions is idempotent");
}
Console.WriteLine($"Employee access checks passed: {count}. Isolated PostgreSQL; no production services.");

public class NeverMediator : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) => throw new Exception("Unauthorized command reached mediator");
}
public class TestAuthorization(bool allowUpdate) : IAuthorizationService
{
    public Task<AuthorizationResult> AuthorizeAsync(ClaimsPrincipal user, object? resource, string policyName) =>
        Task.FromResult(allowUpdate && policyName == "Admin.Users.Update" ? AuthorizationResult.Success() : AuthorizationResult.Failed());
    public Task<AuthorizationResult> AuthorizeAsync(ClaimsPrincipal user, object? resource, IEnumerable<IAuthorizationRequirement> requirements) =>
        Task.FromResult(AuthorizationResult.Failed());
}
