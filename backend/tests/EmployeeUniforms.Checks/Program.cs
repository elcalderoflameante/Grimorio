using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Employees;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

if (args.Length != 1) throw new Exception("Pass an ignored checks connection JSON file.");
using var settings = JsonDocument.Parse(await File.ReadAllTextAsync(args[0]));
var c = settings.RootElement;
var target = new NpgsqlConnectionStringBuilder { Host = c.GetProperty("host").GetString(), Port = c.GetProperty("port").GetInt32(),
    Database = c.GetProperty("database").GetString(), Username = c.GetProperty("username").GetString(), Password = c.GetProperty("password").GetString() };
if (target.Host != "127.0.0.1" || target.Port != 5432 || target.Database != "grimorio_checks" || target.Username != "grimorio_checks")
    throw new Exception("Only the isolated localhost grimorio_checks database/user are permitted.");
var builder = WebApplication.CreateBuilder(); builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(target.ConnectionString));
builder.Services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(GetEmployeeUniformsHandler).Assembly));
builder.Services.AddControllers();
builder.Services.AddAuthentication("Checks").AddScheme<AuthenticationSchemeOptions, ChecksAuth>("Checks", _ => {});
builder.Services.AddAuthorization(o => {
    o.AddPolicy("RRHH.Employees.View", p => p.RequireClaim("access", "view", "manage"));
    o.AddPolicy("RRHH.Employees.Update", p => p.RequireClaim("access", "manage"));
});
await using var app = builder.Build(); app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
GrimorioDbContext Db() => new(new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(target.ConnectionString).Options);
async Task<T> Send<T>(IRequest<T> request) { await using var scope = app.Services.CreateAsyncScope(); return await scope.ServiceProvider.GetRequiredService<IMediator>().Send(request); }
var checks = 0;
void Check(bool value, string label) { if (!value) throw new Exception(label); checks++; Console.WriteLine($"PASS {label}"); }
async Task Reject(Func<Task> action, string message) {
    try { await action(); } catch (Exception e) when (e is InvalidOperationException or KeyNotFoundException) {
        if (e.Message.Contains(message, StringComparison.OrdinalIgnoreCase)) { Check(true, $"Reject {message}"); return; }
        throw;
    }
    throw new Exception($"Expected rejection: {message}");
}
await using (var db = Db()) { await db.Database.MigrateAsync(); Check(!db.Database.HasPendingModelChanges(), "Migration matches model"); }
var branch = new Branch { Name = "Uniform checks", Code = Guid.NewGuid().ToString("N")[..10] }; branch.BranchId = branch.Id;
var other = new Branch { Name = "Other uniforms", Code = Guid.NewGuid().ToString("N")[..10] }; other.BranchId = other.Id;
var position = new Position { BranchId = branch.Id, BranchIdParent = branch.Id, Name = "Checks" };
var otherPosition = new Position { BranchId = other.Id, BranchIdParent = other.Id, Name = "Checks" };
var actor = new User { BranchId = branch.Id, FirstName = "HR", LastName = "Checks", Email = $"{Guid.NewGuid()}@checks.invalid", PasswordHash = "checks" };
var employee = new Employee { BranchId = branch.Id, FirstName = "Uniform", LastName = "Employee", Email = $"{Guid.NewGuid()}@checks.invalid",
    IdentificationNumber = Guid.NewGuid().ToString("N")[..10], PositionId = position.Id, BaseSalary = 500, HireDate = DateTime.UtcNow.AddDays(-20) };
var foreign = new Employee { BranchId = other.Id, FirstName = "Foreign", LastName = "Employee", Email = $"{Guid.NewGuid()}@checks.invalid",
    IdentificationNumber = Guid.NewGuid().ToString("N")[..10], PositionId = otherPosition.Id, HireDate = DateTime.UtcNow.AddDays(-20) };
long stockBefore, paymentsBefore;
await using (var db = Db()) { db.AddRange(branch, other, position, otherPosition, actor, employee, foreign); await db.SaveChangesAsync();
    stockBefore = await db.StockMovements.LongCountAsync(); paymentsBefore = await db.OrderPayments.LongCountAsync(); }
var day = BranchTimeZone.DateFromUtc(DateTime.UtcNow, branch.TimeZoneId);
CreateUniformDeliveryDto Data() => new() { RequestId = Guid.NewGuid(), DeliveryDate = day,
    Notes = "Entrega inicial", Items = [
        new() { Garment = " Camisa ", Size = "M", Quantity = 2, UsageState = "New", Condition = "Excellent", Notes = "Sin manchas" },
        new() { Garment = "Delantal", Quantity = 1, UsageState = "Used", Condition = "Good", Notes = "Costura reparada" },
        new() { Garment = "Gorro", Quantity = 1, UsageState = "Used", Condition = "Fair", RequiresReturn = false },
    ] };
Task<EmployeeUniformDeliveryDto> Deliver(CreateUniformDeliveryDto data, Guid? emp = null, Guid? b = null, Guid? a = null) => Send(new CreateUniformDeliveryCommand(b ?? branch.Id, emp ?? employee.Id, a ?? actor.Id, data));
Task<EmployeeUniformHistoryDto> History() => Send(new GetEmployeeUniformsQuery(branch.Id, employee.Id));
Task<EmployeeUniformReturnDto> Return(Guid item, int quantity, Guid? request = null, DateOnly? date = null) => Send(new CreateUniformReturnCommand(branch.Id, employee.Id, item, actor.Id,
    new() { RequestId = request ?? Guid.NewGuid(), ReturnDate = date ?? day, Quantity = quantity, UsageState = "Used", Condition = "Good", Notes = "Recibido" }));
Check((await History()).InPossessionQuantity == 0, "Employee starts with empty history");
var input = Data(); var delivery = await Deliver(input);
Check(delivery.Items.Count == 3 && delivery.Items[0].Garment == "Camisa", "Multi-line delivery and normalized texts persist");
var history = await History();
Check(history.DeliveredQuantity == 4 && history.InPossessionQuantity == 4 && history.PendingReturnQuantity == 3, "Possession and obligatory return totals differ correctly");
Check((await Deliver(input)).Id == delivery.Id && (await History()).Deliveries.Count == 1, "Delivery retries do not duplicate records");
input.Items[0].Quantity = 3; await Reject(async () => { await Deliver(input); }, "otros datos"); input.Items[0].Quantity = 2;
var invalid = Data(); invalid.Items.Clear(); await Reject(async () => { await Deliver(invalid); }, "prendas");
invalid = Data(); invalid.Items[0].Quantity = 0; await Reject(async () => { await Deliver(invalid); }, "cantidad");
invalid = Data(); invalid.Items[0].Condition = "unknown"; await Reject(async () => { await Deliver(invalid); }, "condicion");
invalid = Data(); invalid.Items[0].Garment = new string('x', 151); await Reject(async () => { await Deliver(invalid); }, "longitud");
invalid = Data(); invalid.DeliveryDate = day.AddDays(1); await Reject(async () => { await Deliver(invalid); }, "futura");
await Reject(async () => { await Deliver(Data(), foreign.Id); }, "encontrado");
await Reject(async () => { await Send(new GetEmployeeUniformsQuery(other.Id, employee.Id)); }, "encontrado");
await Reject(async () => { await Deliver(Data(), a: Guid.NewGuid()); }, "responsable");
var shirt = delivery.Items[0]; var returnId = Guid.NewGuid();
var returned = await Return(shirt.Id, 1, returnId);
Check(returned.ReceivedByName == "HR Checks" && returned.Condition == "Good", "Receiver and return condition are audited");
Check((await Return(shirt.Id, 1, returnId)).Id == returned.Id, "Return retry is idempotent");
await Reject(async () => { await Return(shirt.Id, 2, returnId); }, "otros datos");
await Reject(async () => { await Return(shirt.Id, 2); }, "pendientes");
await Reject(async () => { await Return(shirt.Id, 1, date: day.AddDays(-1)); }, "anterior");
await Reject(async () => { await Return(Guid.NewGuid(), 1); }, "encontrada");
history = await History(); Check(history.InPossessionQuantity == 3 && history.PendingReturnQuantity == 2, "Partial return updates balances without changing original delivery");
Check(history.Deliveries[0].Items[0].Condition == "Excellent", "Delivery condition is immutable after return");
await Reject(async () => { await Send(new CancelUniformDeliveryCommand(branch.Id, employee.Id, delivery.Id, actor.Id, "Registro equivocado")); }, "devoluciones");
var extra = await Deliver(Data());
var cancelled = await Send(new CancelUniformDeliveryCommand(branch.Id, employee.Id, extra.Id, actor.Id, "Registro duplicado por error"));
Check(cancelled.CancelledAt.HasValue && cancelled.CancelledByName == "HR Checks", "Cancellation preserves actor, reason and history");
await Reject(async () => { await Return(extra.Items[0].Id, 1); }, "anulada");
Check((await History()).InPossessionQuantity == 3, "Cancelled deliveries do not inflate custody balances");
await using (var db = Db()) { var e = await db.Employees.SingleAsync(e => e.Id == employee.Id); e.IsActive = false; e.FirstName = "Renamed"; await db.SaveChangesAsync(); }
await Reject(async () => { await Deliver(Data()); }, "inactivo");
await Return(shirt.Id, 1); await Return(delivery.Items[1].Id, 1);
history = await History();
Check(!history.EmployeeIsActive && history.PendingReturnQuantity == 0 && history.InPossessionQuantity == 1, "Inactive employees can return uniforms; non-returnable garment remains tracked");
Check(history.Deliveries.First(d => d.Id == delivery.Id).EmployeeName == "Uniform Employee", "Signed delivery retains original employee name");
await Return(delivery.Items[2].Id, 1); Check((await History()).InPossessionQuantity == 0, "Voluntary return of non-returnable garment is supported");
await using (var db = Db()) { var e = await db.Employees.SingleAsync(e => e.Id == employee.Id); e.IsActive = true; await db.SaveChangesAsync(); }
var concurrent = Data(); concurrent.Items = [new() { Garment = "Chaleco", Quantity = 1 }];
var results = await Task.WhenAll(Deliver(concurrent), Deliver(concurrent));
Check(results[0].Id == results[1].Id, "Concurrent delivery retries serialize to one act");
async Task<bool> TryReturn() { try { await Return(results[0].Items[0].Id, 1); return true; } catch (InvalidOperationException) { return false; } }
var races = await Task.WhenAll(TryReturn(), TryReturn());
Check(races.Count(x => x) == 1, "Concurrent returns cannot exceed delivered quantity");
await using (var db = Db()) {
    Check(await db.StockMovements.LongCountAsync() == stockBefore && await db.OrderPayments.LongCountAsync() == paymentsBefore,
        "Uniform custody never changes kitchen inventory or sales");
    Check((await db.Employees.SingleAsync(e => e.Id == employee.Id)).BaseSalary == 500, "Uniforms never create payroll deductions");
}
await app.StartAsync();
using var client = new HttpClient { BaseAddress = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single()) };
var url = $"/api/employees/{employee.Id}/uniforms";
Check((await client.GetAsync(url)).StatusCode == HttpStatusCode.Unauthorized, "Anonymous history blocked");
client.DefaultRequestHeaders.Add("X-Branch", branch.Id.ToString()); client.DefaultRequestHeaders.Add("X-Actor", actor.Id.ToString());
client.DefaultRequestHeaders.Add("X-Access", "view");
Check((await client.GetAsync(url)).IsSuccessStatusCode, "Read-only HR can consult history");
Check((await client.PostAsJsonAsync(url + "/deliveries", Data())).StatusCode == HttpStatusCode.Forbidden, "Read-only HR cannot deliver uniforms");
Check((await client.PostAsJsonAsync(url + $"/items/{shirt.Id}/returns", new CreateUniformReturnDto())).StatusCode == HttpStatusCode.Forbidden, "Read-only HR cannot register returns");
client.DefaultRequestHeaders.Remove("X-Access"); client.DefaultRequestHeaders.Add("X-Access", "manage");
Check((await client.PostAsJsonAsync(url + "/deliveries", Data())).IsSuccessStatusCode, "Authorized HR can issue through HTTP controller");
Check((await client.GetAsync($"/api/employees/{foreign.Id}/uniforms")).StatusCode == HttpStatusCode.NotFound, "HTTP branch isolation enforced");
await app.StopAsync();
Console.WriteLine($"{checks} uniform checks passed using isolated PostgreSQL; no external services or production data.");

public class ChecksAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() {
        if (!Request.Headers.ContainsKey("X-Access")) return Task.FromResult(AuthenticateResult.NoResult());
        var identity = new ClaimsIdentity([new Claim("BranchId", Request.Headers["X-Branch"].ToString()),
            new Claim(ClaimTypes.NameIdentifier, Request.Headers["X-Actor"].ToString()), new Claim("access", Request.Headers["X-Access"].ToString())], Scheme.Name);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
    }
}
