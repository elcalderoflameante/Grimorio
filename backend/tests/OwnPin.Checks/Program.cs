using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Grimorio.API.Authorization;
using Grimorio.API.Controllers;
using Grimorio.API.Services;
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

var connection = Environment.GetEnvironmentVariable("OWN_PIN_CHECKS_CONNECTION")
    ?? "Host=127.0.0.1;Port=15448;Database=own_pin_checks;Username=checks;Password=checks";
var target = new NpgsqlConnectionStringBuilder(connection);
if (target.Host != "127.0.0.1" || target.Port != 15448 || target.Database != "own_pin_checks" || target.Username != "checks")
    throw new InvalidOperationException("Only the disposable localhost:15448 own_pin_checks database is allowed.");
var count = 0;
void Check(bool condition, string name) { if (!condition) throw new Exception(name); count++; }
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Logging.ClearProviders();
const string secret = "own-pin-checks-only-secret-never-use-in-production-1234567890";
builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> {
    ["JwtSettings:SecretKey"] = secret, ["JwtSettings:Issuer"] = "Checks", ["JwtSettings:Audience"] = "Checks",
});
builder.Services.AddDbContext<GrimorioDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddMediatR(options => options.RegisterServicesFromAssembly(typeof(ChangeOwnPinCommandHandler).Assembly));
builder.Services.AddScoped<IPasswordHashingService, PasswordHashingService>();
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
builder.Services.AddAuthorization(options => options.AddPolicy("Admin.Users.Update", policy => policy.RequireRole(AppConstants.Roles.Admin)));
builder.Services.AddRateLimiter(options => {
    options.AddPolicy(OwnPinRateLimit.PolicyName, OwnPinRateLimit.Partition);
    // Legacy inventory login is exercised only to verify the shared credential.
    options.AddPolicy("inventory-pin", _ => RateLimitPartition.GetNoLimiter("inventory-fixture"));
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
});
await using var app = builder.Build();
app.UseAuthentication(); app.UseAuthorization(); app.UseRateLimiter();
app.MapControllers();
app.MapGet("/probe", () => "ok").RequireAuthorization();
var passwords = new PasswordHashingService();
var branch = new Branch { Name = "Own PIN checks", Code = Guid.NewGuid().ToString("N")[..12] };
var foreignBranch = new Branch { Name = "Foreign PIN checks", Code = Guid.NewGuid().ToString("N")[..12] };
User Account(Guid? branchId = null) => new() { BranchId = branchId ?? branch.Id,
    Email = $"{Guid.NewGuid():N}@checks.invalid", FirstName = "PIN", LastName = "Checks",
    PasswordHash = passwords.HashPassword("Test-password-only"), KdsPinHash = passwords.HashPassword("1234") };
var actor = Account(); var foreign = Account(foreignBranch.Id); var validation = Account();
var limited = Account(); var independent = Account(); var racing = Account();
var disabled = Account(); disabled.IsActive = false;
var deleted = Account(); deleted.IsDeleted = true;
var temporary = Account(); temporary.MustChangePassword = true;
var stale = Account(); stale.AuthVersion = 1;
var noPin = Account(); noPin.KdsPinHash = null;
var position = new Position { BranchId = branch.Id, BranchIdParent = branch.Id, Name = "Checks" };
var inactiveEmployee = new Employee { BranchId = branch.Id, PositionId = position.Id, FirstName = "Inactive", LastName = "Checks",
    Email = $"{Guid.NewGuid():N}@checks.invalid", IdentificationNumber = Guid.NewGuid().ToString("N")[..10], IsActive = false };
var linked = Account(); linked.EmployeeId = inactiveEmployee.Id;
var role = new Role { BranchId = branch.Id, Name = AppConstants.Roles.Waiter };
using (var scope = app.Services.CreateScope()) {
    var db = scope.ServiceProvider.GetRequiredService<GrimorioDbContext>();
    await db.Database.MigrateAsync();
    Check(!db.Database.HasPendingModelChanges(), "No database migration is needed for self-service PIN changes");
    db.AddRange(branch, foreignBranch, actor, foreign, validation, limited, independent, racing,
        disabled, deleted, temporary, stale, noPin, position, inactiveEmployee, linked, role);
    db.UserRoles.Add(new() { BranchId = branch.Id, UserId = actor.Id, RoleId = role.Id });
    foreach (var code in new[] { AppConstants.Permissions.PosKitchenView, AppConstants.Permissions.InventoryCountsExecute }) {
        var permission = await db.Permissions.SingleOrDefaultAsync(p => p.Code == code) ?? new Permission { Code = code };
        if (db.Entry(permission).State == EntityState.Detached) db.Permissions.Add(permission);
        db.RolePermissions.Add(new() { BranchId = branch.Id, RoleId = role.Id, PermissionId = permission.Id });
    }
    await db.SaveChangesAsync();
}
string Token(User user, Guid? branchId = null, int version = 0) => new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
    issuer: "Checks", audience: "Checks", claims: [new(ClaimTypes.NameIdentifier, user.Id.ToString()),
        new("BranchId", (branchId ?? user.BranchId).ToString()), new("auth_version", version.ToString()),
        new(ClaimTypes.Role, AppConstants.Roles.Waiter)], expires: DateTime.UtcNow.AddHours(1),
    signingCredentials: new(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)), SecurityAlgorithms.HmacSha256)));
await app.StartAsync();
try {
    var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
    using var client = new HttpClient { BaseAddress = new Uri(address) };
    async Task Expect(HttpStatusCode status, string path, object body, string? token = null) {
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        if (token != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(request);
        Check(response.StatusCode == status, $"{path}: expected {status}, received {response.StatusCode}");
    }
    object Change(string current = "1234", string next = "0042", string? confirmation = null) =>
        new { currentPin = current, newPin = next, confirmPin = confirmation ?? next };
    const string route = "/api/auth/change-pin";
    await Expect(HttpStatusCode.Unauthorized, route, Change());
    foreach (var denied in new[] { disabled, deleted, temporary, stale, linked })
        await Expect(HttpStatusCode.Unauthorized, route, Change(), Token(denied));
    await Expect(HttpStatusCode.Unauthorized, route, Change(), Token(actor, foreignBranch.Id));
    await Expect(HttpStatusCode.BadRequest, route, Change(), Token(noPin));
    await Expect(HttpStatusCode.BadRequest, route, Change("0000"), Token(actor));
    await Expect(HttpStatusCode.BadRequest, route, Change(next: "１２３４"), Token(validation));
    await Expect(HttpStatusCode.BadRequest, route, Change(next: "1234\n"), Token(validation));
    await Expect(HttpStatusCode.BadRequest, route, Change(confirmation: "9999"), Token(validation));
    await Expect(HttpStatusCode.BadRequest, route, new { newPin = "0042", confirmPin = "0042" }, Token(validation));
    await Expect(HttpStatusCode.OK, route, new { currentPin = "1234", newPin = "0042", confirmPin = "0042",
        userId = foreign.Id, branchId = foreignBranch.Id }, Token(actor));
    using (var scope = app.Services.CreateScope()) {
        var db = scope.ServiceProvider.GetRequiredService<GrimorioDbContext>();
        var saved = await db.Users.AsNoTracking().SingleAsync(u => u.Id == actor.Id);
        Check(saved.KdsPinHash != "0042" && passwords.VerifyPassword("0042", saved.KdsPinHash!), "Leading zeros survive and PIN is stored hashed");
        Check(saved.UpdatedBy == actor.Id && saved.UpdatedAt != null, "Actor and timestamp are audited");
        Check(saved.AuthVersion == 0 && !saved.MustChangePassword && passwords.VerifyPassword("Test-password-only", saved.PasswordHash), "PIN change preserves password and active sessions");
        Check(passwords.VerifyPassword("1234", (await db.Users.SingleAsync(u => u.Id == foreign.Id)).KdsPinHash!), "Body cannot target another account or branch");
    }
    using (var request = new HttpRequestMessage(HttpMethod.Get, "/probe")) {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(actor));
        using var response = await client.SendAsync(request);
        Check(response.IsSuccessStatusCode, "Current session remains usable");
    }
    await Expect(HttpStatusCode.BadRequest, route, Change("0042", "0042"), Token(actor));
    await Expect(HttpStatusCode.Forbidden, $"/api/users/{foreign.Id}/kds-pin", new { pin = "5555" }, Token(actor));
    await Expect(HttpStatusCode.Unauthorized, "/api/auth/waitstaff/login", new { branchId = branch.Id, userId = actor.Id, pin = "1234" });
    foreach (var kind in new[] { "waitstaff", "inventory", "kds" })
        await Expect(HttpStatusCode.OK, $"/api/auth/{kind}/login", new { branchId = branch.Id, userId = actor.Id, pin = "0042" });
    for (var i = 0; i < 5; i++) await Expect(HttpStatusCode.BadRequest, route, Change("0000"), Token(limited));
    await Expect(HttpStatusCode.TooManyRequests, route, Change(), Token(limited));
    await Expect(HttpStatusCode.BadRequest, route, Change("0000"), Token(independent));

    using var barrier = new Barrier(2);
    var synchronizedPasswords = new SynchronizedPasswords(passwords, barrier);
    async Task<bool> Race(string pin) {
        using var scope = app.Services.CreateScope();
        var handler = new ChangeOwnPinCommandHandler(scope.ServiceProvider.GetRequiredService<GrimorioDbContext>(), synchronizedPasswords);
        try { return await handler.Handle(new(racing.Id, branch.Id, 0, "1234", pin), default); }
        catch (InvalidOperationException) { return false; }
    }
    var outcomes = await Task.WhenAll(Task.Run(() => Race("5555")), Task.Run(() => Race("6666")));
    Check(outcomes.Count(ok => ok) == 1, "Concurrent changes cannot overwrite each other");
    Console.WriteLine($"Own PIN checks passed: {count}. Isolated PostgreSQL, authenticated HTTP, limiter and concurrency; no production services.");
} finally { await app.StopAsync(); }

sealed class SynchronizedPasswords(IPasswordHashingService inner, Barrier barrier) : IPasswordHashingService {
    public string HashPassword(string password) => inner.HashPassword(password);
    public bool VerifyPassword(string password, string hash) {
        var valid = inner.VerifyPassword(password, hash);
        if (!barrier.SignalAndWait(TimeSpan.FromSeconds(20))) throw new TimeoutException("Concurrent checks did not reach the barrier.");
        return valid;
    }
}
