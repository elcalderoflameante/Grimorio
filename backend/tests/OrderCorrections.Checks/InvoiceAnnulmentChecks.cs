using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using Grimorio.API.Controllers;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Commands;
using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Finance;
using Grimorio.Domain.Entities.Inventory;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.Billing.Commands;
using Grimorio.Infrastructure.Features.Billing.Queries;
using Grimorio.Infrastructure.Persistence;
using Grimorio.SharedKernel.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Extensions.Logging.Abstractions;
using MediatR;
using Npgsql;

internal static class InvoiceAnnulmentChecks
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("CORRECTION_CHECKS_CONNECTION") ?? throw new Exception("Set CORRECTION_CHECKS_CONNECTION.");
        ChecksDatabaseTarget.Validate(new NpgsqlConnectionStringBuilder(connection));
        var options = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).Options;
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(connection));
        builder.Services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(RegisterInvoiceAnnulmentHandler).Assembly));
        builder.Services.AddHttpClient();
        builder.Services.AddControllers().AddApplicationPart(typeof(SriController).Assembly);
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("invoice-annulment-local-checks-only-not-production-12345"));
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o => o.TokenValidationParameters = new() {
            ValidateIssuerSigningKey = true, IssuerSigningKey = key, ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = true });
        builder.Services.AddAuthorization(o => o.AddPolicy("Billing.Sri.View", p => p.RequireAuthenticatedUser()));
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var branch = new Branch { Name = "Invoice annulment checks", Code = "IA" + suffix };
        var admin = new User { BranchId = branch.Id, FirstName = "Admin", LastName = "Checks", Email = $"ia{suffix}@checks.invalid", PasswordHash = "checks" };
        var cashier = new User { BranchId = branch.Id, FirstName = "Cashier", LastName = "Checks", Email = $"ic{suffix}@checks.invalid", PasswordHash = "checks" };
        var role = new Role { BranchId = branch.Id, Name = AppConstants.Roles.Admin };
        var register = new CashRegister { BranchId = branch.Id, Code = suffix, Name = "Original cash" };
        var session = new CashSession { BranchId = branch.Id, CashRegister = register, OpenedBy = cashier.Id, OpenedByName = "Cashier", OpeningBalance = 50 };
        var closed = new CashSession { BranchId = branch.Id, CashRegister = register, OpenedBy = cashier.Id, OpenedByName = "Cashier", Status = CashSessionStatus.Closed };
        var cash = new PaymentMethodConfig { Name = "Cash " + suffix, IsCash = true };
        var card = new PaymentMethodConfig { Name = "Card " + suffix };
        var unit = new MeasurementUnit { BranchId = branch.Id, Name = "Grams", Symbol = "g" };
        var category = new InventoryCategory { BranchId = branch.Id, Name = "Checks" };
        var article = new InventoryArticle { BranchId = branch.Id, Name = "Recorded ingredient", Type = ArticleType.Ingredient, Category = category, BaseUnit = unit };
        var warehouse = new Warehouse { BranchId = branch.Id, Name = "Checks" };
        var menuCategory = new MenuCategory { BranchId = branch.Id, Name = "Checks" };
        var menu = new MenuItem { BranchId = branch.Id, Category = menuCategory, Name = "Checks dish", Price = 20 };
        var number = 0;
        var count = 0;
        void Check(bool value, string label) { if (!value) throw new Exception(label); count++; }
        await using (var db = new GrimorioDbContext(options))
        {
            await db.Database.MigrateAsync();
            Check(!db.Database.HasPendingModelChanges(), "Migration snapshot matches runtime model");
            db.AddRange(branch, admin, cashier, role, new UserRole { BranchId = branch.Id, User = admin, Role = role }, register, session, closed, cash, card,
                unit, category, article, warehouse, menuCategory, menu);
            db.StockMovements.Add(new() { BranchId = branch.Id, Article = article, Warehouse = warehouse, Unit = unit,
                Type = MovementType.InitialInventory, Quantity = 1000, BaseQuantity = 1000 });
            db.WarehouseStock.Add(new() { BranchId = branch.Id, Article = article, Warehouse = warehouse, Quantity = 1000 });
            await db.SaveChangesAsync();
        }
        async Task<ElectronicDocument> Seed(bool closedCash = false, bool traced = true, bool consumed = true)
        {
            await using var db = new GrimorioDbContext(options);
            var order = new Order { BranchId = branch.Id, Number = ++number, Type = OrderType.DineIn, Status = OrderStatus.Delivered,
                PaidAt = DateTime.UtcNow, Total = 20, Subtotal = 20 };
            var item = new OrderItem { BranchId = branch.Id, Order = order, MenuItemId = menu.Id, Quantity = 1, UnitPrice = 20, TotalPrice = 20, Status = OrderItemStatus.Ready };
            var payment = new OrderPayment { BranchId = branch.Id, Order = order, CashSessionId = closedCash ? closed.Id : session.Id,
                OrderAmount = 20, DocumentType = DocumentType.Factura, PaidAt = DateTime.UtcNow };
            var paidItem = new OrderPaymentItem { BranchId = branch.Id, Payment = payment, OrderItem = item, Quantity = 1, UnitPrice = 20, Total = 20 };
            db.AddRange(order, item, payment, paidItem,
                new PaymentLine { BranchId = branch.Id, Payment = payment, PaymentMethodConfigId = cash.Id, AmountTendered = 15, Change = 5 },
                new PaymentLine { BranchId = branch.Id, Payment = payment, PaymentMethodConfigId = card.Id, AmountTendered = 10 });
            if (consumed)
            {
                var reservation = new StockReservation { BranchId = branch.Id, OrderId = order.Id, OrderItemId = item.Id,
                    ArticleId = article.Id, WarehouseId = warehouse.Id, UnitId = unit.Id, Quantity = 2, BaseQuantity = 200,
                    Status = StockReservationStatus.Consumed, ConsumedAt = DateTime.UtcNow };
                db.Add(reservation);
                db.StockMovements.Add(new() { BranchId = branch.Id, ArticleId = article.Id, WarehouseId = warehouse.Id, UnitId = unit.Id,
                    Quantity = 2, BaseQuantity = -200, UnitCost = 0.005m, TotalCost = 1, Type = MovementType.SaleDeduction,
                    Reference = $"Orden #{order.Number}", OrderItemId = traced ? item.Id : null,
                    OrderPaymentItemId = traced ? paidItem.Id : null, StockReservationId = traced ? reservation.Id : null });
            }
            var doc = new ElectronicDocument { BranchId = branch.Id, OrderPayment = payment, NumeroFactura = $"001-003-{number:000000000}",
                ClaveAcceso = Guid.NewGuid().ToString("N") + number.ToString("00000000000000000"), Status = ElectronicDocumentStatus.Authorized,
                ImporteTotal = 20, TotalSinImpuestos = 20, Environment = "1", XmlSigned = "<signed/>", XmlAuthorized = "<authorized/>",
                XmlResponseSri = "<response/>", EmailStatus = ElectronicDocumentEmailStatus.Sent, EmailRecipient = "checks@checks.invalid", EmailSentAt = DateTime.UtcNow };
            db.Add(doc); await db.SaveChangesAsync();
            return doc;
        }
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single()) };
        string Token(Guid actor, bool isAdmin = true, Guid? targetBranch = null) => new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            claims: new[] { new Claim(ClaimTypes.NameIdentifier, actor.ToString()), new Claim("BranchId", (targetBranch ?? branch.Id).ToString()),
                new Claim(ClaimTypes.Role, isAdmin ? AppConstants.Roles.Admin : "Cajero") }, expires: DateTime.UtcNow.AddMinutes(10), signingCredentials: new(key, SecurityAlgorithms.HmacSha256)));
        RegisterInvoiceAnnulmentDto Data() => new() { RequestId = Guid.NewGuid(), SriAnnulmentConfirmed = true, Reason = "Se facturo una mesa equivocada y no se recibio este cobro", SriReference = "Confirmacion SRI de pruebas" };
        async Task<HttpResponseMessage> Send(ElectronicDocument doc, RegisterInvoiceAnnulmentDto? data = null, Guid? actor = null, bool isAdmin = true, Guid? targetBranch = null)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/sri/documentos/{doc.Id}/anulacion") { Content = JsonContent.Create(data ?? Data()) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token(actor ?? admin.Id, isAdmin, targetBranch));
            return await client.SendAsync(request);
        }
        async Task Error(HttpResponseMessage response, HttpStatusCode status, string fragment = "")
        {
            using (response) {
                var body = await response.Content.ReadAsStringAsync();
                Check(response.StatusCode == status, $"Expected {status}, got {response.StatusCode}: {body}");
                Check(body.Contains(fragment), "Expected validation: " + fragment);
            }
        }
        async Task WaitForCashLock(Task<HttpResponseMessage> request, GrimorioDbContext blocker)
        {
            await using var monitor = new NpgsqlConnection(connection);
            await monitor.OpenAsync();
            await using var command = new NpgsqlCommand("""
                SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                WHERE datname = current_database() AND usename = current_user
                AND @blocker = ANY(pg_blocking_pids(pid)) AND wait_event_type = 'Lock' AND query LIKE '%CashSessions%')
                """, monitor);
            command.Parameters.AddWithValue("blocker", ((NpgsqlConnection)blocker.Database.GetDbConnection()).ProcessID);
            for (var attempt = 0; attempt < 150; attempt++)
            {
                if (await command.ExecuteScalarAsync() is true) return;
                if (request.IsCompleted) throw new Exception("Request completed before cash-lock test could synchronize.");
                await Task.Delay(100);
            }
            throw new Exception("Cash-lock synchronization timed out.");
        }
        var original = await Seed();
        var replacement = await Seed();
        await Error(await Send(original, actor: cashier.Id, isAdmin: false), HttpStatusCode.Forbidden);
        await Error(await Send(original, actor: cashier.Id), HttpStatusCode.Forbidden);
        await Error(await Send(original, targetBranch: Guid.NewGuid()), HttpStatusCode.Forbidden);
        await using (var db = new GrimorioDbContext(options)) { await db.Users.Where(u => u.Id == admin.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.IsActive, false)); }
        await Error(await Send(original), HttpStatusCode.Forbidden);
        await using (var db = new GrimorioDbContext(options)) {
            await db.Users.Where(u => u.Id == admin.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.IsActive, true));
            await db.Roles.Where(r => r.Id == role.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.IsActive, false));
        }
        await Error(await Send(original), HttpStatusCode.Forbidden);
        await using (var db = new GrimorioDbContext(options)) { await db.Roles.Where(r => r.Id == role.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.IsActive, true)); }
        var unconfirmed = Data(); unconfirmed.SriAnnulmentConfirmed = false;
        await Error(await Send(original, unconfirmed), HttpStatusCode.BadRequest, "Confirma");
        var noReason = Data(); noReason.Reason = " ";
        await Error(await Send(original, noReason), HttpStatusCode.BadRequest, "motivo");
        await Error(await Send(await Seed(closedCash: true)), HttpStatusCode.BadRequest, "abierta");
        await Error(await Send(await Seed(traced: false)), HttpStatusCode.BadRequest, "trazabilidad");
        var pending = await Seed();
        await using (var db = new GrimorioDbContext(options)) { await db.ElectronicDocuments.Where(d => d.Id == pending.Id).ExecuteUpdateAsync(s => s.SetProperty(d => d.Status, ElectronicDocumentStatus.Pending)); }
        await Error(await Send(pending), HttpStatusCode.BadRequest, "autorizadas");
        var processing = await Seed();
        await using (var db = new GrimorioDbContext(options)) { await db.ElectronicDocuments.Where(d => d.Id == processing.Id).ExecuteUpdateAsync(s => s.SetProperty(d => d.ProcessingStartedAt, DateTime.UtcNow)); }
        await Error(await Send(processing), HttpStatusCode.BadRequest, "proceso");
        var partial = await Seed();
        await using (var db = new GrimorioDbContext(options)) { await db.Orders.Where(o => o.Id == partial.OrderPayment!.OrderId).ExecuteUpdateAsync(s => s.SetProperty(o => o.Total, 30)); }
        await Error(await Send(partial), HttpStatusCode.BadRequest, "unico cobro");
        var tipped = await Seed();
        await using (var db = new GrimorioDbContext(options)) { db.SaleTips.Add(new() { BranchId = branch.Id, OrderPaymentId = tipped.OrderPaymentId, Amount = 1, RegisteredByName = "Checks" }); await db.SaveChangesAsync(); }
        await Error(await Send(tipped), HttpStatusCode.BadRequest, "propinas");
        var alreadyRestored = await Seed();
        await using (var db = new GrimorioDbContext(options)) {
            var source = await db.StockMovements.SingleAsync(m => m.OrderPaymentItemId != null && m.OrderPaymentItemId == alreadyRestored.OrderPayment!.Items.Single().Id);
            db.StockMovements.Add(new() { BranchId = branch.Id, ArticleId = article.Id, WarehouseId = warehouse.Id, UnitId = unit.Id,
                Type = MovementType.SaleRestoration, Quantity = 2, BaseQuantity = 200, OrderItemId = source.OrderItemId });
            await db.SaveChangesAsync();
        }
        await Error(await Send(alreadyRestored), HttpStatusCode.BadRequest, "restituidos");
        // Seed changed recipes: restitution must still be precisely the old signed base quantity.
        await using (var db = new GrimorioDbContext(options)) {
            db.RecipeIngredients.Add(new() { BranchId = branch.Id, MenuItemId = menu.Id, ArticleId = article.Id, UnitId = unit.Id, Quantity = 999 });
            await db.SaveChangesAsync();
        }
        using (var request = new HttpRequestMessage(HttpMethod.Get, $"/api/sri/documentos/{original.Id}/anulacion")) {
            request.Headers.Authorization = new("Bearer", Token(admin.Id));
            using var response = await client.SendAsync(request);
            Check(response.IsSuccessStatusCode, "Preview succeeds");
            var preview = await response.Content.ReadFromJsonAsync<InvoiceAnnulmentPreviewDto>();
            Check(preview?.Amount == 20 && preview.StockMovementCount == 1 && preview.Methods.Sum(m => m.Amount) == 20, "Preview uses net payment including cash change");
        }
        decimal beforeStock, beforePayments;
        CashSessionDto beforeCash;
        SalesPageDto beforeSales;
        await using (var db = new GrimorioDbContext(options)) {
            beforeStock = await db.StockMovements.Where(m => m.BranchId == branch.Id).SumAsync(m => m.BaseQuantity);
            beforePayments = await db.OrderPayments.Where(p => p.BranchId == branch.Id && p.CashSessionId == session.Id).SumAsync(p => p.OrderAmount);
            beforeCash = (await new GetCashSessionDetailHandler(db).Handle(new() { BranchId = branch.Id, Id = session.Id }, default))!;
        }
        await using (var scope = app.Services.CreateAsyncScope()) {
            beforeSales = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new GetSalesPageQuery { BranchId = branch.Id });
        }
        var data = Data();
        var results = await Task.WhenAll(Send(original, data), Send(original, data));
        foreach (var result in results) { Check(result.IsSuccessStatusCode, "Concurrent same-request retries succeed: " + await result.Content.ReadAsStringAsync()); result.Dispose(); }
        await Error(await Send(original), HttpStatusCode.BadRequest, "ya tiene");
        await Error(await Send(replacement, data), HttpStatusCode.BadRequest, "otra factura");
        await using (var db = new GrimorioDbContext(options)) {
            Check(await db.StockMovements.Where(m => m.BranchId == branch.Id).SumAsync(m => m.BaseQuantity) == beforeStock + 200, "Restores exact original base quantity once");
            Check(await db.WarehouseStock.Where(s => s.ArticleId == article.Id).Select(s => s.Quantity).SingleAsync() == beforeStock + 200, "Materialized stock reconciles to movements");
            Check(await db.OrderPayments.Where(p => p.BranchId == branch.Id && p.CashSessionId == session.Id).SumAsync(p => p.OrderAmount) == beforePayments - 20, "Cash/sales excludes exactly original payment");
            Check(!await db.OrderPayments.AnyAsync(p => p.Id == original.OrderPaymentId), "Reversed payment hidden from operational queries");
            Check(await db.OrderPayments.AnyAsync(p => p.Id == replacement.OrderPaymentId), "Replacement payment untouched");
            Check((await db.ElectronicDocuments.SingleAsync(d => d.Id == replacement.Id)).Status == ElectronicDocumentStatus.Authorized, "Replacement invoice unchanged");
            Check((await db.Orders.SingleAsync(o => o.Id == original.OrderPayment!.OrderId)).Status == OrderStatus.Cancelled, "Original order cannot be charged again");
            Check(!await db.PaymentLines.AnyAsync(l => l.OrderPaymentId == original.OrderPaymentId) && !await db.OrderPaymentItems.AnyAsync(i => i.OrderPaymentId == original.OrderPaymentId), "Payment child rows excluded from reports");
            var preserved = await db.OrderPayments.IgnoreQueryFilters().SingleAsync(p => p.Id == original.OrderPaymentId);
            Check(preserved.IsDeleted && preserved.DeletedBy == admin.Id && preserved.OrderAmount == 20, "Original payment retained with reversal actor");
            var doc = await new GetElectronicDocumentDetailHandler(db).Handle(new() { BranchId = branch.Id, Id = original.Id }, default);
            Check(doc?.Status == "Cancelled" && doc.OrderNumber == original.OrderPayment!.Order!.Number && doc.Annulment?.ActorUserId == admin.Id, "Cancelled fiscal detail survives payment reversal");
            var documents = await new GetElectronicDocumentsHandler(db).Handle(new() { BranchId = branch.Id, PageSize = 200 }, default);
            Check(documents.Any(d => d.Id == original.Id && d.Status == "Cancelled" && d.Annulment != null), "Cancelled invoice remains in list");
            var bytes = await new GetElectronicDocumentBytesHandler(db).Handle(new() { BranchId = branch.Id, Id = original.Id }, default);
            Check(bytes?.XmlAuthorized == "<authorized/>" && bytes.XmlSigned == "<signed/>", "Original fiscal evidence preserved");
            var fiscal = await db.ElectronicDocuments.SingleAsync(d => d.Id == original.Id);
            Check(fiscal.EmailStatus == ElectronicDocumentEmailStatus.Sent && fiscal.EmailSentAt != null, "Original email evidence retained");
            var audit = RegisterInvoiceAnnulmentHandler.ReadAudit(fiscal)!;
            Check(audit.Methods.Sum(m => m.Amount) == 20 && audit.Movements.Single().BaseQuantity == 200 && audit.RequestId == data.RequestId, "Audit records methods and exact restoration links");
            var cashAfter = (await new GetCashSessionDetailHandler(db).Handle(new() { BranchId = branch.Id, Id = session.Id }, default))!;
            Check(cashAfter.TotalSales == beforeCash.TotalSales - 20 && cashAfter.TotalOrders == beforeCash.TotalOrders - 1, "Cash screen total/count decrease correctly");
            Check(cashAfter.TotalCash == beforeCash.TotalCash - 10 && cashAfter.ExpectedCash == beforeCash.ExpectedCash - 10, "Only net cash changes drawer balance");
            Check(cashAfter.Totals.Single(t => t.MethodId == card.Id).Total == beforeCash.Totals.Single(t => t.MethodId == card.Id).Total - 10, "Card amount excluded from cash report");
            var retry = await new RetryElectronicInvoiceHandler(db, null!, null!, null!, NullLogger<RetryElectronicInvoiceHandler>.Instance)
                .Handle(new() { BranchId = branch.Id, DocumentId = original.Id }, default);
            Check(retry.Status == "Cancelled" && retry.RetryCount == 0, "Cancelled invoice cannot be retransmitted to SRI");
            try {
                await new ResendElectronicInvoiceEmailHandler(db, null!, NullLogger<ResendElectronicInvoiceEmailHandler>.Instance)
                    .Handle(new() { BranchId = branch.Id, DocumentId = original.Id }, default);
                throw new Exception("Expected resend block");
            } catch (InvalidOperationException ex) when (ex.Message.Contains("ya no esta autorizada")) { count++; }
            Check(await new GetThermalReceiptHandler(db).Handle(new() { BranchId = branch.Id, PaymentId = original.OrderPaymentId }, default) == null, "Reversed payment cannot produce a new receipt");
        }
        await using (var scope = app.Services.CreateAsyncScope()) {
            var afterSales = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new GetSalesPageQuery { BranchId = branch.Id });
            Check(afterSales.TotalAmount == beforeSales.TotalAmount - 20 && afterSales.TotalCount == beforeSales.TotalCount - 1, "Sales page totals/count exclude reversal");
            Check(afterSales.MethodTotals.Sum(m => m.Total) == beforeSales.MethodTotals.Sum(m => m.Total) - 20, "Sales page methods exclude reversal");
        }
        // Failure at final persistence must roll back even inventory saves already performed inside the transaction.
        var rollback = await Seed();
        var failingOptions = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).AddInterceptors(new FailAnnulmentSave()).Options;
        await using (var db = new GrimorioDbContext(failingOptions)) {
            try {
                await new RegisterInvoiceAnnulmentHandler(db).Handle(new RegisterInvoiceAnnulmentCommand { BranchId = branch.Id, ActorUserId = admin.Id, DocumentId = rollback.Id, Data = Data() }, default);
                throw new Exception("Expected injected failure");
            } catch (InvalidOperationException ex) when (ex.Message == "Injected annulment save failure") { count++; }
        }
        await using (var db = new GrimorioDbContext(options)) {
            Check(await db.OrderPayments.AnyAsync(p => p.Id == rollback.OrderPaymentId), "Rollback preserves payment");
            Check((await db.ElectronicDocuments.SingleAsync(d => d.Id == rollback.Id)).Status == ElectronicDocumentStatus.Authorized, "Rollback preserves invoice");
            Check(!await db.StockMovements.AnyAsync(m => m.Type == MovementType.SaleRestoration && m.OrderItemId == rollback.OrderPayment!.Items.Single().OrderItemId), "Rollback removes all restitution movements");
        }
        // Cash separation can move a payment without locking its order: never validate an unlocked replacement session.
        var moved = await Seed();
        await using (var blocker = new GrimorioDbContext(options)) {
            var target = new CashSession { BranchId = branch.Id, CashRegisterId = register.Id, OpenedBy = cashier.Id, OpenedByName = "Cashier" };
            blocker.Add(target); await blocker.SaveChangesAsync();
            await using var tx = await blocker.Database.BeginTransactionAsync();
            await blocker.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM billing.\"CashSessions\" WHERE \"Id\" = {session.Id} FOR UPDATE");
            var inFlight = Send(moved);
            await WaitForCashLock(inFlight, blocker);
            Check(!inFlight.IsCompleted, "Annulment waits during cash separation");
            await blocker.OrderPayments.Where(p => p.Id == moved.OrderPaymentId).ExecuteUpdateAsync(s => s.SetProperty(p => p.CashSessionId, target.Id));
            await tx.CommitAsync();
            await Error(await inFlight, HttpStatusCode.BadRequest, "caja del cobro cambio");
        }
        // A close racing with execution wins the same cash-session lock and must block annulment.
        var race = await Seed();
        await using (var blocker = new GrimorioDbContext(options)) {
            await using var tx = await blocker.Database.BeginTransactionAsync();
            await blocker.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM billing.\"CashSessions\" WHERE \"Id\" = {session.Id} FOR UPDATE");
            var inFlight = Send(race);
            await WaitForCashLock(inFlight, blocker);
            Check(!inFlight.IsCompleted, "Annulment waits on cash-session lock");
            await blocker.CashSessions.Where(s => s.Id == session.Id).ExecuteUpdateAsync(s => s.SetProperty(s => s.Status, CashSessionStatus.Closed));
            await tx.CommitAsync();
            await Error(await inFlight, HttpStatusCode.BadRequest, "abierta");
        }
        await using (var db = new GrimorioDbContext(options)) {
            Check(await db.OrderPayments.AnyAsync(p => p.Id == race.OrderPaymentId), "Concurrent close leaves payment intact");
            Check((await db.ElectronicDocuments.SingleAsync(d => d.Id == race.Id)).Status == ElectronicDocumentStatus.Authorized, "Concurrent close leaves invoice intact");
        }
        using (var replay = await Send(original, data)) Check(replay.IsSuccessStatusCode, "Read-only idempotent replay also succeeds after cash close");
        await app.StopAsync();
        Console.WriteLine($"Invoice annulment checks passed: {count}. Isolated database only; no SRI/email requests.");
    }

    private sealed class FailAnnulmentSave : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<ElectronicDocument>().Any(e => e.Entity.Status == ElectronicDocumentStatus.Cancelled))
                throw new InvalidOperationException("Injected annulment save failure");
            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }
}
