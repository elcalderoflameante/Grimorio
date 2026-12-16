using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using Grimorio.API.Controllers;
using Grimorio.Application.DTOs;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Finance;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.Finance.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.SharedKernel.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

internal static class ExpenseCancellationChecks
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("CORRECTION_CHECKS_CONNECTION") ?? throw new Exception("Set CORRECTION_CHECKS_CONNECTION.");
        ChecksDatabaseTarget.Validate(new NpgsqlConnectionStringBuilder(connection));
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(connection));
        builder.Services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(CancelExpenseHandler).Assembly));
        builder.Services.AddControllers().AddApplicationPart(typeof(FinanceController).Assembly);
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("expense-cancellation-local-checks-only-key-1234567890"));
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o => o.TokenValidationParameters = new() {
            ValidateIssuerSigningKey = true, IssuerSigningKey = key, ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = true });
        builder.Services.AddAuthorization(o => {
            o.AddPolicy("Finance.Expenses.Cancel", p => p.RequireClaim(AppConstants.Claims.Permissions, "Finance.Expenses.Cancel"));
            o.AddPolicy("Finance.Expenses.Create", p => p.RequireClaim(AppConstants.Claims.Permissions, "Finance.Expenses.Create"));
            o.AddPolicy("Billing.Cash.View", p => p.RequireClaim(AppConstants.Claims.Permissions, "Billing.Cash.View"));
        });
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
        var options = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).Options;
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var branch = new Branch { Name = "Expense cancellation checks", Code = "EC" + suffix };
        var owner = new User { BranchId = branch.Id, FirstName = "Owner", LastName = "Checks", Email = $"owner{suffix}@checks.invalid", PasswordHash = "checks" };
        var other = new User { BranchId = branch.Id, FirstName = "Other", LastName = "Checks", Email = $"other{suffix}@checks.invalid", PasswordHash = "checks" };
        var register = new CashRegister { BranchId = branch.Id, Name = "Checks", Code = suffix };
        var open = new CashSession { BranchId = branch.Id, CashRegister = register, OpenedBy = owner.Id, OpenedByName = "Owner Checks", OpeningBalance = 50 };
        var closed = new CashSession { BranchId = branch.Id, CashRegister = register, OpenedBy = owner.Id, OpenedByName = "Owner Checks", Status = CashSessionStatus.Closed, ActualCash = 40 };
        var center = new CostCenter { BranchId = branch.Id, Name = "Checks" };
        var category = new ExpenseCategory { BranchId = branch.Id, Name = "Checks" };
        var method = new PaymentMethodConfig { Name = "Checks " + suffix, IsCash = true };
        var transfer = new PaymentMethodConfig { Name = "Transfer " + suffix };
        var deliveries = Enumerable.Range(1, 5).Select(number => new Order { BranchId = branch.Id, Number = number,
            Type = OrderType.Delivery, Status = OrderStatus.Delivered, Total = 23, DeliveryFee = 3 }).ToArray();
        var cancelledOrder = new Order { BranchId = branch.Id, Number = 6, Type = OrderType.Delivery, Status = OrderStatus.Cancelled };
        Expense Expense(CashSession? session) => new() { BranchId = branch.Id, CostCenter = center, ExpenseCategory = category,
            PaymentMethodConfig = method, CashSession = session, ExpenseDate = DateTime.UtcNow, Amount = 10, RegisteredBy = owner.Id, RegisteredByName = "Owner Checks" };
        var ownExpense = Expense(open); var closedExpense = Expense(closed); var standalone = Expense(null); var invalidReason = Expense(open);
        await using (var db = new GrimorioDbContext(options))
        {
            await db.Database.MigrateAsync();
            db.AddRange(branch, owner, other, register, open, closed, center, category, method, ownExpense, closedExpense, standalone, invalidReason);
            db.Add(transfer); db.AddRange(deliveries); db.Add(cancelledOrder);
            await db.SaveChangesAsync();
        }
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single()) };
        var count = 0;
        void Check(bool value, string label) { if (!value) throw new Exception(label); count++; }
        string Token(Guid user, Guid? targetBranch = null, bool permission = true, bool creation = false, bool admin = false)
        {
            var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, user.ToString()), new(AppConstants.Claims.BranchId, (targetBranch ?? branch.Id).ToString()),
                new(AppConstants.Claims.FirstName, "Owner"), new(AppConstants.Claims.LastName, "Checks") };
            if (permission) claims.Add(new(AppConstants.Claims.Permissions, "Finance.Expenses.Cancel"));
            if (creation) {
                claims.Add(new(AppConstants.Claims.Permissions, "Finance.Expenses.Create"));
                claims.Add(new(AppConstants.Claims.Permissions, "Billing.Cash.View"));
            }
            if (admin) claims.Add(new(ClaimTypes.Role, AppConstants.Roles.Admin));
            return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(claims: claims, expires: DateTime.UtcNow.AddMinutes(5), signingCredentials: new(key, SecurityAlgorithms.HmacSha256)));
        }
        async Task<HttpResponseMessage> Cancel(Guid id, Guid user, string? reason = "Anulado desde pantalla de gastos", Guid? targetBranch = null, bool permission = true, bool admin = false)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/finance/expenses/{id}/cancel") { Content = JsonContent.Create(new { reason }) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(user, targetBranch, permission, admin: admin));
            return await client.SendAsync(request);
        }
        async Task Error(HttpResponseMessage response, HttpStatusCode expected, string fragment)
        {
            using (response)
            {
                Check(response.StatusCode == expected, $"Expected {expected}, received {response.StatusCode}");
                var body = await response.Content.ReadAsStringAsync();
                Check(response.Content.Headers.ContentType?.MediaType == "application/json" && body.Contains(fragment), "Expected actionable JSON message");
                Check(!body.Contains("StackTrace") && !body.Contains("Npgsql"), "No internal exception details disclosed");
            }
        }
        using (var unauthorized = await client.PostAsJsonAsync($"/api/finance/expenses/{ownExpense.Id}/cancel", new { reason = "Checks" }))
            Check(unauthorized.StatusCode == HttpStatusCode.Unauthorized, "Authentication remains required");
        using (var forbidden = await Cancel(ownExpense.Id, owner.Id, permission: false))
            Check(forbidden.StatusCode == HttpStatusCode.Forbidden, "Cancellation permission remains required");
        await Error(await Cancel(closedExpense.Id, owner.Id), HttpStatusCode.BadRequest, "caja ya cerrada");
        await Error(await Cancel(ownExpense.Id, other.Id), HttpStatusCode.BadRequest, "con tu usuario");
        await Error(await Cancel(ownExpense.Id, other.Id, admin: true), HttpStatusCode.BadRequest, "con tu usuario");
        await Error(await Cancel(closedExpense.Id, owner.Id, admin: true), HttpStatusCode.BadRequest, "caja ya cerrada");
        await Error(await Cancel(ownExpense.Id, owner.Id, targetBranch: Guid.NewGuid()), HttpStatusCode.NotFound, "Gasto no encontrado");
        await Error(await Cancel(Guid.NewGuid(), owner.Id), HttpStatusCode.NotFound, "Gasto no encontrado");
        await Error(await Cancel(invalidReason.Id, owner.Id, new string('x', 301)), HttpStatusCode.BadRequest, "300 caracteres");
        await using (var db = new GrimorioDbContext(options))
        {
            var unchanged = await db.Expenses.AsNoTracking().Where(e => e.BranchId == branch.Id).ToListAsync();
            Check(unchanged.All(e => e.Status == ExpenseStatus.Registered && e.CancelledAt == null && e.CancelledBy == null && e.CancellationReason == null && e.Amount == 10), "Rejected requests leave expenses untouched");
        }
        using (var response = await Cancel(ownExpense.Id, owner.Id, "  Error de registro  "))
        {
            Check(response.StatusCode == HttpStatusCode.OK, "Owner can cancel expense in own open session");
            var result = await response.Content.ReadFromJsonAsync<ExpenseDto>();
            Check(result?.Status == "Cancelled" && result.CancellationReason == "Error de registro" && result.Amount == 10, "Successful cancellation returns saved audit information");
        }
        await Error(await Cancel(ownExpense.Id, owner.Id), HttpStatusCode.BadRequest, "ya esta anulado");
        using (var response = await Cancel(standalone.Id, owner.Id, null)) Check(response.StatusCode == HttpStatusCode.OK, "Expense without cash session retains existing behavior");
        await using (var db = new GrimorioDbContext(options))
        {
            var cancelled = await db.Expenses.AsNoTracking().SingleAsync(e => e.Id == ownExpense.Id);
            Check(cancelled.CancelledBy == owner.Id && cancelled.CancelledAt.HasValue && cancelled.CancelledByName == "Owner Checks", "Cancellation records actor and timestamp");
            Check(await db.CashSessions.Where(s => s.Id == open.Id).Select(s => s.OpeningBalance).SingleAsync() == 50
                && await db.CashSessions.Where(s => s.Id == closed.Id).Select(s => s.ActualCash).SingleAsync() == 40, "Opening funds and closed cash count unchanged");
            Check(!await db.OrderPayments.AnyAsync(e => e.BranchId == branch.Id) && !await db.StockMovements.AnyAsync(e => e.BranchId == branch.Id)
                && !await db.StockReservations.AnyAsync(e => e.BranchId == branch.Id), "Cancellation does not create sales or inventory operations");
        }
        async Task<HttpResponseMessage> CreateCourier(Guid orderId, Guid? session, Guid? payMethod = null, Guid? userId = null, decimal amount = 2.5m)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/finance/expenses") { Content = JsonContent.Create(new CreateExpenseDto {
                DeliveryOrderId = orderId, ExpenseDate = DateTime.UtcNow, CostCenterId = center.Id, ExpenseCategoryId = category.Id,
                PaymentMethodConfigId = payMethod ?? method.Id, CashSessionId = session, Amount = amount, Notes = "Courier checks" }) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(userId ?? owner.Id, permission: false, creation: true));
            return await client.SendAsync(request);
        }
        using (var request = new HttpRequestMessage(HttpMethod.Get, "/api/finance/expenses/catalogs"))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(owner.Id, permission: false, creation: true));
            using var response = await client.SendAsync(request);
            Check(response.StatusCode == HttpStatusCode.OK, "Cashier can load expense catalogs without configuration permissions");
        }
        using (var request = new HttpRequestMessage(HttpMethod.Get, "/api/cash/sesion-activa"))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(owner.Id, permission: false, creation: true));
            using var response = await client.SendAsync(request);
            var result = await response.Content.ReadFromJsonAsync<CashSessionDto>();
            Check(response.StatusCode == HttpStatusCode.OK && result?.Id == open.Id, "Cashier receives own open session");
        }
        using (var response = await CreateCourier(deliveries[0].Id, open.Id))
        {
            var result = await response.Content.ReadFromJsonAsync<ExpenseDto>();
            Check(response.StatusCode == HttpStatusCode.OK && result?.Amount == 2.5m && result.CashSessionId == open.Id, "Cashier records actual courier cash payment in own session");
        }
        await Error(await CreateCourier(deliveries[0].Id, open.Id), HttpStatusCode.BadRequest, "ya tiene un gasto de motorizado");
        using (var response = await CreateCourier(deliveries[1].Id, null, transfer.Id))
            Check(response.StatusCode == HttpStatusCode.OK, "Courier transfer needs no cash session");
        await Error(await CreateCourier(deliveries[2].Id, null), HttpStatusCode.BadRequest, "requiere tu caja abierta");
        await Error(await CreateCourier(deliveries[2].Id, closed.Id), HttpStatusCode.BadRequest, "caja abierta");
        await Error(await CreateCourier(deliveries[2].Id, open.Id, userId: other.Id), HttpStatusCode.BadRequest, "con tu usuario");
        await Error(await CreateCourier(deliveries[2].Id, open.Id, amount: 0), HttpStatusCode.BadRequest, "mayor a cero");
        await Error(await CreateCourier(Guid.NewGuid(), open.Id), HttpStatusCode.BadRequest, "Orden no encontrada");
        await Error(await CreateCourier(cancelledOrder.Id, open.Id), HttpStatusCode.BadRequest, "no cancelado");
        await using (var db = new GrimorioDbContext(options))
        {
            Check(await db.Expenses.CountAsync(e => e.BranchId == branch.Id && e.DeliveryOrderId != null) == 2, "Failed courier requests create no expense or duplicate");
            Check(await db.Orders.Where(o => o.BranchId == branch.Id && o.Id == deliveries[0].Id).Select(o => o.Total).SingleAsync() == 23
                && await db.Orders.Where(o => o.Id == deliveries[0].Id).Select(o => o.DeliveryFee).SingleAsync() == 3, "Courier cost does not change customer charge or order total");
            Check(!await db.OrderPayments.AnyAsync(e => e.BranchId == branch.Id) && !await db.StockMovements.AnyAsync(e => e.BranchId == branch.Id), "Courier expenses do not create customer payments or stock movements");
        }
        await app.StopAsync();
        Console.WriteLine($"Expense cancellation checks passed: {count}. Local HTTP with isolated Docker PostgreSQL; no production credentials used.");
    }
}
