using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using Grimorio.API.Controllers;
using Grimorio.API.Services;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Auth.Commands;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Auth.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Security;
using Grimorio.SharedKernel.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

var connection = Environment.GetEnvironmentVariable("KDS_SESSION_CHECKS_CONNECTION")
    ?? "Host=127.0.0.1;Port=15449;Database=kds_session_checks;Username=checks;Password=checks";
var target = new NpgsqlConnectionStringBuilder(connection);
if (target.Host != "127.0.0.1" || target.Port != 15449 || target.Database != "kds_session_checks" || target.Username != "checks")
    throw new InvalidOperationException("Only the disposable localhost:15449 kds_session_checks database is allowed.");
var count = 0;
void Check(bool condition, string name) { if (!condition) throw new Exception(name); count++; }
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Logging.ClearProviders();
const string secret = "kds-session-checks-test-only-never-use-in-production-1234567890";
builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> {
    ["JwtSettings:SecretKey"] = secret, ["JwtSettings:Issuer"] = "Checks", ["JwtSettings:Audience"] = "Checks",
    ["JwtSettings:AccessTokenExpirationMinutes"] = "480",
});
builder.Services.AddDbContext<GrimorioDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddMediatR(options => options.RegisterServicesFromAssembly(typeof(RenewKdsSessionCommandHandler).Assembly));
builder.Services.AddScoped<IJwtService, JwtService>();
builder.Services.AddControllers().AddApplicationPart(typeof(AuthController).Assembly);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options => {
    options.TokenValidationParameters = new() {
        ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),
        ValidateIssuer = true, ValidIssuer = "Checks", ValidateAudience = true, ValidAudience = "Checks",
        ValidateLifetime = true, ClockSkew = TimeSpan.Zero,
    };
    options.Events = new JwtBearerEvents { OnTokenValidated = UserSessionValidation.ValidateAsync };
});
builder.Services.AddAuthorization(options => options.AddPolicy(AppConstants.Permissions.PosKitchenView,
    policy => policy.RequireClaim(AppConstants.Claims.Permissions, AppConstants.Permissions.PosKitchenView)));
await using var app = builder.Build();
app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
var branch = new Branch { Name = "KDS session checks", Code = Guid.NewGuid().ToString("N")[..12] };
var otherBranch = new Branch { Name = "Other KDS", Code = Guid.NewGuid().ToString("N")[..12] };
var actor = new User { BranchId = branch.Id, FirstName = "Chef", LastName = "Checks", Email = $"{Guid.NewGuid():N}@checks.invalid", PasswordHash = "test", KdsPinHash = "test-pin-hash" };
var role = new Role { BranchId = branch.Id, Name = "KDS checks" };
var permission = new Permission { BranchId = branch.Id, Code = AppConstants.Permissions.PosKitchenView, Category = "POS" };
var permissionLink = new RolePermission { BranchId = branch.Id, RoleId = role.Id, PermissionId = permission.Id };
var roleLink = new UserRole { BranchId = branch.Id, UserId = actor.Id, RoleId = role.Id };
var position = new Position { BranchId = branch.Id, BranchIdParent = branch.Id, Name = "KDS checks" };
var employee = new Employee { BranchId = branch.Id, PositionId = position.Id, FirstName = "Chef", LastName = "Checks",
    IdentificationNumber = Guid.NewGuid().ToString("N")[..10], Email = $"{Guid.NewGuid():N}@checks.invalid" };
actor.EmployeeId = employee.Id;
using (var scope = app.Services.CreateScope()) {
    var db = scope.ServiceProvider.GetRequiredService<GrimorioDbContext>();
    await db.Database.MigrateAsync();
    Check(!db.Database.HasPendingModelChanges(), "Renewal needs no migration");
    db.AddRange(branch, otherBranch, actor, role, permission, permissionLink, roleLink, position, employee);
    await db.SaveChangesAsync();
}
await app.StartAsync();
var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
using var http = new HttpClient { BaseAddress = new Uri(address) };
string Token(DateTime? expires = null, string? client = AppConstants.ClientTypes.Kds, int version = 0, Guid? branchId = null, bool kitchen = true)
{
    var claims = new List<Claim> {
        new(ClaimTypes.NameIdentifier, actor.Id.ToString()), new("BranchId", (branchId ?? branch.Id).ToString()),
        new("auth_version", version.ToString()),
    };
    if (client != null) claims.Add(new(AppConstants.Claims.ClientType, client));
    if (kitchen) claims.Add(new(AppConstants.Claims.Permissions, AppConstants.Permissions.PosKitchenView));
    claims.Add(new(AppConstants.Claims.Permissions, AppConstants.Permissions.PosOrdersCancel));
    return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken("Checks", "Checks", claims,
        expires: expires ?? DateTime.UtcNow.AddMinutes(4), signingCredentials: new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)), SecurityAlgorithms.HmacSha256)));
}
async Task<HttpResponseMessage> Renew(string? token)
{
    using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/kds/renew");
    if (token != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    return await http.SendAsync(request);
}
async Task Change(Func<GrimorioDbContext, Task> change)
{
    using var scope = app.Services.CreateScope(); await change(scope.ServiceProvider.GetRequiredService<GrimorioDbContext>());
}
var original = Token();
using (var response = await Renew(original)) {
    Check(response.StatusCode == HttpStatusCode.OK, "Valid KDS session renews without a PIN");
    var result = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    var parsed = new JwtSecurityTokenHandler().ReadJwtToken(result.AccessToken);
    Check(parsed.ValidTo > DateTime.UtcNow.AddHours(8).AddSeconds(-5) && parsed.ValidTo <= DateTime.UtcNow.AddHours(8), "Eight hours are counted from renewal");
    Check(result.UserId == actor.Id && result.Permissions.SequenceEqual([AppConstants.Permissions.PosKitchenView]), "User identity and fresh permissions are returned");
    Check(parsed.Claims.Any(c => c.Type == AppConstants.Claims.ClientType && c.Value == AppConstants.ClientTypes.Kds), "Renewed token stays KDS-scoped");
    Check(string.IsNullOrEmpty(result.RefreshToken), "No unvalidated refresh token is issued");
    using var again = await Renew(result.AccessToken);
    Check(again.StatusCode == HttpStatusCode.OK, "The new signed token is usable");
}
using (var response = await Renew(null)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Anonymous renewal is rejected");
using (var response = await Renew(Token(DateTime.UtcNow.AddMinutes(-1)))) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Expired token is rejected by authentication middleware");
foreach (var client in new string?[] { null, "web", AppConstants.ClientTypes.Inventory, AppConstants.ClientTypes.Waitstaff })
    using (var response = await Renew(Token(client: client))) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Non-KDS client cannot renew through KDS");
using (var response = await Renew(Token(kitchen: false))) Check(response.StatusCode == HttpStatusCode.Forbidden, "Kitchen claim is required");
using (var response = await Renew(Token(branchId: otherBranch.Id))) Check(response.StatusCode == HttpStatusCode.Unauthorized, "A foreign branch cannot be selected in the session");
await Change(db => db.RolePermissions.Where(p => p.Id == permissionLink.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsDeleted, true)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Removed database permission rejects still-valid cached claims");
await Change(db => db.RolePermissions.IgnoreQueryFilters().Where(p => p.Id == permissionLink.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsDeleted, false)));
await Change(db => db.Roles.Where(r => r.Id == role.Id).ExecuteUpdateAsync(u => u.SetProperty(r => r.IsActive, false)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Inactive role cannot renew");
await Change(db => db.Roles.Where(r => r.Id == role.Id).ExecuteUpdateAsync(u => u.SetProperty(r => r.IsActive, true)));
await Change(db => db.Users.Where(u => u.Id == actor.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsActive, false)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Disabled account is rejected");
await Change(db => db.Users.Where(u => u.Id == actor.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsActive, true).SetProperty(p => p.MustChangePassword, true)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Temporary password requirement cannot be bypassed");
await Change(db => db.Users.Where(u => u.Id == actor.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.MustChangePassword, false).SetProperty(p => p.AuthVersion, 1)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Revoked session cannot renew");
await Change(db => db.Users.Where(u => u.Id == actor.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.AuthVersion, 0).SetProperty(p => p.KdsPinHash, (string?)null)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Account without operational PIN cannot renew");
await Change(db => db.Users.Where(u => u.Id == actor.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.KdsPinHash, "test-pin-hash")));
await Change(db => db.Employees.Where(e => e.Id == employee.Id).ExecuteUpdateAsync(u => u.SetProperty(e => e.IsActive, false)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Inactive employee cannot renew");
await Change(db => db.Employees.Where(e => e.Id == employee.Id).ExecuteUpdateAsync(u => u.SetProperty(e => e.IsActive, true).SetProperty(e => e.BranchId, otherBranch.Id)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Employee branch mismatch cannot renew");
await Change(db => db.Employees.Where(e => e.Id == employee.Id).ExecuteUpdateAsync(u => u.SetProperty(e => e.BranchId, branch.Id)));
await Change(db => db.Branches.Where(b => b.Id == branch.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.IsActive, false)));
using (var response = await Renew(original)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "Inactive branch cannot renew");
await app.StopAsync();
Console.WriteLine($"KDS session checks passed: {count}. Real HTTP and isolated PostgreSQL.");
