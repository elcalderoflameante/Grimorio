using System.Text.Json;
using System.Xml.Linq;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Commands;
using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Application.Features.Finance.Commands;
using Grimorio.Application.Features.Finance.Queries;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Application.Features.POS.Queries;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Finance;
using Grimorio.Domain.Entities.Inventory;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.POS.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services.Sri;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

if (args.Length != 1) throw new Exception("Pass an ignored checks connection JSON file.");
using var settings = JsonDocument.Parse(await File.ReadAllTextAsync(args[0]));
var c = settings.RootElement;
var target = new NpgsqlConnectionStringBuilder {
    Host = c.GetProperty("host").GetString(), Port = c.GetProperty("port").GetInt32(),
    Database = c.GetProperty("database").GetString(), Username = c.GetProperty("username").GetString(),
    Password = c.GetProperty("password").GetString(),
};
if (target.Host != "127.0.0.1" || target.Port != 5432 || target.Database != "grimorio_checks" || target.Username != "grimorio_checks")
    throw new Exception("Only localhost grimorio_checks with the isolated checks user is allowed.");
var services = new ServiceCollection();
services.AddLogging();
services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(target.ConnectionString));
services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(CreateOrderCommandHandler).Assembly));
await using var provider = services.BuildServiceProvider();
async Task<T> Send<T>(IRequest<T> command) {
    await using var scope = provider.CreateAsyncScope();
    return await scope.ServiceProvider.GetRequiredService<IMediator>().Send(command);
}
GrimorioDbContext Db() => new(new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(target.ConnectionString).Options);
int checks = 0;
void Check(bool value, string label) { if (!value) throw new Exception(label); checks++; Console.WriteLine($"PASS {label}"); }
async Task Reject(Func<Task> action, string fragment) {
    try { await action(); } catch (InvalidOperationException e) when (e.Message.Contains(fragment, StringComparison.OrdinalIgnoreCase)) {
        Check(true, $"Reject: {fragment}"); return;
    }
    throw new Exception($"Expected rejection: {fragment}");
}
await using (var db = Db()) {
    await db.Database.MigrateAsync();
    Check(!db.Database.HasPendingModelChanges(), "Migration matches model");
}
var branch = new Branch { Name = "Delivery checks", Code = Guid.NewGuid().ToString("N")[..10] }; branch.BranchId = branch.Id;
var user = new User { BranchId = branch.Id, FirstName = "Delivery", LastName = "Checks", Email = $"{Guid.NewGuid()}@example.invalid", PasswordHash = "checks" };
var register = new CashRegister { BranchId = branch.Id, Name = "Checks", Code = "DEL" };
var session = new CashSession { BranchId = branch.Id, CashRegisterId = register.Id, OpenedBy = user.Id, OpeningBalance = 50 };
var cash = new PaymentMethodConfig { Name = Guid.NewGuid().ToString(), IsCash = true };
var transfer = new PaymentMethodConfig { Name = Guid.NewGuid().ToString() };
var tax = new TaxRate { BranchId = branch.Id, Name = "IVA 15%", SriCode = "4", Percentage = 15, IsDefault = true };
var taxZero = new TaxRate { BranchId = branch.Id, Name = "IVA 0%", SriCode = "0", Percentage = 0 };
var category = new MenuCategory { BranchId = branch.Id, Name = "Checks" };
var dish = new MenuItem { BranchId = branch.Id, Name = "Checks dish", InternalCode = "DEL-TEST", MenuCategoryId = category.Id, Price = 11.50m, TaxRateId = tax.Id };
var center = new CostCenter { BranchId = branch.Id, Name = "Delivery" };
var expenseCategory = new ExpenseCategory { BranchId = branch.Id, Name = "Courier", Type = ExpenseCategoryType.Variable };
await using (var db = Db()) {
    db.AddRange(branch, user, register, session, cash, transfer, tax, taxZero, category, dish, center, expenseCategory);
    await db.SaveChangesAsync();
}
CreateOrderCommand Create(string type = "Delivery", decimal fee = 3) => new() {
    BranchId = branch.Id, Type = type, DeliveryAddress = "Checks address", DeliveryFee = fee,
    Items = [new() { MenuItemId = dish.Id, Quantity = 2 }],
};
var order = await Send(Create());
Check(order.Total == 26 && order.Subtotal == 26 && order.DeliveryFee == 3, "Inclusive delivery increases total by exactly three dollars");
Check(order.TaxAmount == 3.39m && order.TaxableBase15 == 22.61m, "Food and shipping IVA reconcile with gross total");
await Reject(async () => { await Send(Create("Takeout")); }, "Solo los pedidos");
await Reject(async () => { await Send(Create(fee: -1)); }, "domicilio");
await Reject(async () => { await Send(Create(fee: 1.001m)); }, "decimales");
var invalid = Create(); invalid.DeliveryTaxRateId = taxZero.Id;
await Reject(async () => { await Send(invalid); }, "gravada");
await Reject(async () => { await Send(new UpdateDeliveryChargeCommand(Guid.NewGuid(), order.Id, 2, tax.Id)); }, "encontrada");
var updated = await Send(new UpdateDeliveryChargeCommand(branch.Id, order.Id, 4, tax.Id));
Check(updated.Total == 27, "Changing delivery recalculates order totals");
await Send(new UpdateDeliveryChargeCommand(branch.Id, order.Id, 3, tax.Id));
var edited = await Send(new UpdateOrderItemsCommand {
    BranchId = branch.Id, OrderId = order.Id, IdempotencyKey = Guid.NewGuid(), ExpectedIsDraft = true,
    Items = [new() { MenuItemId = dish.Id, Quantity = 3 }],
});
Check(edited.Total == 37.50m && edited.DeliveryFee == 3, "Draft item editing retains the delivery charge");
order = await Send(new UpdateOrderItemsCommand {
    BranchId = branch.Id, OrderId = order.Id, IdempotencyKey = Guid.NewGuid(), ExpectedIsDraft = true,
    Items = [new() { MenuItemId = dish.Id, Quantity = 2 }],
});
// Seed a confirmed food reservation to verify that shipping never consumes it.
var inventoryCategory = new InventoryCategory { BranchId = branch.Id, Name = "Checks ingredients" };
var unit = new MeasurementUnit { BranchId = branch.Id, Name = "Unit", Symbol = "un" };
var warehouse = new Warehouse { BranchId = branch.Id, Name = "Checks" };
var article = new InventoryArticle { BranchId = branch.Id, Name = "Checks ingredient", CategoryId = inventoryCategory.Id, BaseUnitId = unit.Id };
await using (var db = Db()) {
    var entity = await db.Orders.SingleAsync(o => o.Id == order.Id); entity.Status = OrderStatus.Confirmed;
    db.AddRange(inventoryCategory, unit, warehouse, article);
    db.WarehouseStock.Add(new WarehouseStock { BranchId = branch.Id, WarehouseId = warehouse.Id, ArticleId = article.Id, Quantity = 10 });
    db.StockMovements.Add(new StockMovement { BranchId = branch.Id, WarehouseId = warehouse.Id, ArticleId = article.Id,
        Type = MovementType.InitialInventory, Quantity = 10, BaseQuantity = 10, UnitId = unit.Id, UnitCost = 1, TotalCost = 10 });
    db.StockReservations.Add(new StockReservation { BranchId = branch.Id, OrderId = order.Id, OrderItemId = order.Items.Single().Id,
        ArticleId = article.Id, WarehouseId = warehouse.Id, UnitId = unit.Id, Quantity = 2, BaseQuantity = 2 });
    await db.SaveChangesAsync();
}
var bill = await Send(new GetOrderPrebillQuery(branch.Id, order.Id));
Check(bill!.Items.Last().Name == "Servicio a domicilio" && bill.Items.Sum(i => i.Total) == 26, "Prebill includes a distinct delivery line");
PayOrderCommand Pay(decimal amount, decimal fee, decimal quantity = 0) => new() {
    BranchId = branch.Id, OrderId = order.Id, UserId = user.Id, CashSessionId = session.Id,
    IdempotencyKey = Guid.NewGuid(), OrderAmount = amount, DeliveryFee = fee, DeliveryOnly = quantity == 0,
    Items = quantity > 0 ? [new() { OrderItemId = order.Items.Single().Id, Quantity = quantity }] : [],
    Lines = [new() { MethodId = cash.Id, AmountTendered = amount }],
};
var deliveryRequest = Pay(3, 3);
var deliveryPayment = await Send(deliveryRequest);
Check(deliveryPayment.DeliveryFee == 3 && deliveryPayment.Items.Count == 0, "Delivery can be paid alone while food remains pending");
Check((await Send(deliveryRequest)).Id == deliveryPayment.Id, "Payment retry is idempotent");
await using (var db = Db()) {
    Check(!await db.StockMovements.AnyAsync(m => m.BranchId == branch.Id && m.Type == MovementType.SaleDeduction)
        && (await db.WarehouseStock.SingleAsync(s => s.ArticleId == article.Id)).Quantity == 10,
        "Delivery-only payment and retry leave real stock and reservations unchanged");
}
var altered = Pay(3, 0); altered.IdempotencyKey = deliveryRequest.IdempotencyKey;
await Reject(async () => { await Send(altered); }, "clave");
await Reject(async () => { await Send(new UpdateDeliveryChargeCommand(branch.Id, order.Id, 2, tax.Id)); }, "despues");
await Reject(async () => { await Send(Pay(3, 3)); }, "pendiente");
await Send(Pay(11.50m, 0, 1));
await Send(Pay(11.50m, 0, 1));
await using (var db = Db()) {
    var entity = await db.Orders.SingleAsync(o => o.Id == order.Id);
    Check(entity.PaidAt.HasValue, "Split food and delivery payments settle the order");
    Check((await db.WarehouseStock.SingleAsync(s => s.ArticleId == article.Id)).Quantity == 8
        && await db.StockMovements.CountAsync(m => m.BranchId == branch.Id && m.Type == MovementType.SaleDeduction) == 2,
        "Only the two paid food units consume stock, exactly once each");
    var payment = await db.OrderPayments.Include(p => p.Items).SingleAsync(p => p.Id == deliveryPayment.Id);
    var fiscal = SriInvoiceLineFactory.Build(payment, entity);
    var totals = SriInvoiceLineFactory.CalculateTotals(fiscal, 3);
    Check(fiscal.Count == 1 && fiscal[0].Code == "DOMICILIO" && totals.TotalTax == .39m && totals.TotalWithoutTaxes == 2.61m,
        "Delivery-only invoice line has exact inclusive tax");
    var xml = XDocument.Parse(SriXmlBuilder.Build(new(new BranchTaxConfig { Ruc = "1721141792001", RazonSocial = "Checks" },
        payment, entity, fiscal, "checks", 1, null)));
    Check(xml.Descendants("descripcion").Single().Value == "Servicio a domicilio", "XML includes delivery as a service");
    var rate = await db.TaxRates.SingleAsync(t => t.Id == tax.Id); rate.Percentage = 8; rate.SriCode = "8";
    await db.SaveChangesAsync();
    Check(SriInvoiceLineFactory.CalculateTotals(SriInvoiceLineFactory.Build(payment, entity), 3).TotalTax == .39m,
        "Paid shipping tax is immutable after configuration changes");
}
var receipt = await Send(new GetThermalReceiptQuery { BranchId = branch.Id, PaymentId = deliveryPayment.Id });
Check(receipt!.Items.Single().Total == 3 && receipt.Totals.Total == 3, "Thermal receipt supports delivery-only payment");
CreateExpenseCommand Expense(Guid? method = null, Guid? cashSession = null) => new() {
    BranchId = branch.Id, UserId = user.Id, UserName = "Checks", DeliveryOrderId = order.Id,
    ExpenseDate = DateTime.UtcNow, CostCenterId = center.Id, ExpenseCategoryId = expenseCategory.Id,
    PaymentMethodConfigId = method ?? cash.Id, CashSessionId = cashSession, Amount = 2.50m,
};
await Reject(async () => { await Send(Expense()); }, "caja abierta");
var expense = await Send(Expense(cashSession: session.Id));
Check(expense.DeliveryOrderId == order.Id && expense.Amount == 2.50m, "Courier expense can be recorded after checkout");
await Reject(async () => { await Send(Expense(cashSession: session.Id)); }, "ya tiene");
var report = await Send(new GetSalesProfitabilityQuery { BranchId = branch.Id });
Check(report.GrossSales == 26 && report.TotalItems == 2, "Financial revenue includes shipping without extra food quantities");
Check(report.SalesBreakdown.Any(r => r.SaleKind == "Delivery" && r.GrossSales == 3), "Shipping is distinct in profitability breakdown");
var ledger = await Send(new GetExpenseReportQuery { BranchId = branch.Id });
Check(ledger.TotalExpenses == 2.50m, "Courier expense appears exactly once in finance");
await using (var db = Db()) {
    var paymentIds = await db.OrderPayments.Where(p => p.CashSessionId == session.Id).Select(p => p.Id).ToListAsync();
    var netCash = await db.PaymentLines.Where(l => paymentIds.Contains(l.OrderPaymentId)).SumAsync(l => l.AmountTendered - l.Change);
    var paidCourier = await db.Expenses.Where(e => e.CashSessionId == session.Id && e.Status == ExpenseStatus.Registered).SumAsync(e => e.Amount);
    Check(50 + netCash - paidCourier == 73.50m, "Cash reconciles opening fund, food, shipping and actual courier cost");
}
await Send(new CancelExpenseCommand { Id = expense.Id, BranchId = branch.Id, UserId = user.Id, UserName = "Checks", Reason = "Checks replacement" });
var replacement = await Send(Expense(transfer.Id));
Check(replacement.CashSessionId == null, "Cancelled courier expense can be replaced using a transfer");
Check((await Send(new GetExpenseReportQuery { BranchId = branch.Id })).TotalExpenses == 2.50m, "Replacement does not duplicate expense total");
var linkedExpenses = await Send(new GetExpensesQuery { BranchId = branch.Id, DeliveryOrderId = order.Id });
Check(linkedExpenses.Count == 2 && linkedExpenses.All(e => e.DeliveryOrderNumber == order.Number), "Expense history identifies the linked delivery order");
foreach (var type in new[] { "Takeout", "Delivery" })
{
    var next = await Send(Create(type, type == "Delivery" ? 3 : 0));
    await using (var db = Db()) {
        var entity = await db.Orders.SingleAsync(o => o.Id == next.Id); entity.Status = OrderStatus.Confirmed;
        await db.SaveChangesAsync();
    }
    var paid = await Send(new PayOrderCommand {
        BranchId = branch.Id, OrderId = next.Id, UserId = user.Id, CashSessionId = session.Id,
        IdempotencyKey = Guid.NewGuid(), OrderAmount = next.Total,
        Lines = [new() { MethodId = cash.Id, AmountTendered = next.Total }],
    });
    Check(paid.OrderAmount == next.Total && paid.DeliveryFee == (type == "Delivery" ? 3 : 0), $"Full checkout remains compatible: {type}");
    await using var read = Db();
    var payment = await read.OrderPayments.Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
        .SingleAsync(p => p.Id == paid.Id);
    var savedOrder = await read.Orders.Include(o => o.Items).SingleAsync(o => o.Id == next.Id);
    var lines = SriInvoiceLineFactory.Build(payment, savedOrder);
    var totals = SriInvoiceLineFactory.CalculateTotals(lines, next.Total);
    Check(lines.Count == (type == "Delivery" ? 2 : 1) && totals.Total == next.Total, $"Mixed invoice detail reconciles: {type}");
    if (type == "Delivery") Check(lines.Single(l => l.Code == "DOMICILIO").TaxRatePercentage == 8, "New delivery uses configured holiday tariff instead of hardcoded 15%");
}
Console.WriteLine($"{checks} delivery checks passed. No external SRI or production services called.");
