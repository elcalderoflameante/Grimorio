using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.Billing.Queries;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

internal static class SalesHistoryChecks
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("CORRECTION_CHECKS_CONNECTION") ?? throw new Exception("Set CORRECTION_CHECKS_CONNECTION.");
        ChecksDatabaseTarget.Validate(new NpgsqlConnectionStringBuilder(connection));
        var services = new ServiceCollection();
        services.AddLogging(); services.AddOptions();
        services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(connection));
        services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(GetSalesHandler).Assembly));
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<GrimorioDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<ISender>();
        await using var tx = await db.Database.BeginTransactionAsync();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var branch = new Branch { Name = "Sales checks", Code = "SH" + suffix };
        var foreign = new Branch { Name = "Other sales", Code = "SF" + suffix };
        var main = new CashRegister { BranchId = branch.Id, Name = "Principal", Code = "MAIN" };
        var second = new CashRegister { BranchId = branch.Id, Name = "Antigua", Code = "OLD", IsActive = false };
        var cashier = Guid.NewGuid(); var otherCashier = Guid.NewGuid();
        var session = new CashSession { BranchId = branch.Id, CashRegister = main, OpenedBy = cashier, OpenedByName = "Jessica", Status = CashSessionStatus.Closed };
        var oldSession = new CashSession { BranchId = branch.Id, CashRegister = second, OpenedBy = otherCashier, OpenedByName = "Jessica", Status = CashSessionStatus.Closed };
        var foreignRegister = new CashRegister { BranchId = foreign.Id, Name = "Foreign", Code = "FOREIGN" };
        var foreignSession = new CashSession { BranchId = foreign.Id, CashRegister = foreignRegister, OpenedBy = Guid.NewGuid(), OpenedByName = "Foreign" };
        var cash = new PaymentMethodConfig { Name = "Checks cash " + suffix, IsCash = true };
        var card = new PaymentMethodConfig { Name = "Checks card " + suffix, IsCard = true, Color = "#123456" };
        var start = new DateTime(2026, 11, 1, 5, 0, 0, DateTimeKind.Utc);
        var end = new DateTime(2026, 12, 1, 5, 0, 0, DateTimeKind.Utc).AddTicks(-1);
        db.AddRange(branch, foreign, main, second, session, oldSession, foreignRegister, foreignSession, cash, card);
        var payments = new List<OrderPayment>();
        OrderPayment Payment(int number, DateTime date, Guid? target = null, bool deleted = false)
        {
            var branchId = target ?? branch.Id;
            var order = new Order { BranchId = branchId, Number = number, Type = OrderType.Takeout, Total = 10 };
            var payment = new OrderPayment { BranchId = branchId, Order = order, CashSession = target.HasValue ? foreignSession : number == 1 ? oldSession : session,
                OrderAmount = 10, PaidAt = date, DocumentType = number % 2 == 0 ? DocumentType.Factura : DocumentType.NotaDeVenta, IsDeleted = deleted };
            payment.Lines.Add(new PaymentLine { BranchId = branchId, Config = cash, AmountTendered = 5, Change = 2 });
            payment.Lines.Add(new PaymentLine { BranchId = branchId, Config = card, AmountTendered = 7 });
            db.OrderPayments.Add(payment);
            return payment;
        }
        for (var i = 1; i <= 251; i++) payments.Add(Payment(i, i == 1 ? start : i == 251 ? end : start.AddMinutes(i == 250 ? 249 : i)));
        Payment(252, start.AddTicks(-1)); Payment(253, end.AddTicks(1));
        Payment(254, start, deleted: true); Payment(255, start, foreign.Id);
        await db.SaveChangesAsync();
        var count = 0;
        void Check(bool value, string label) { if (!value) throw new Exception(label); count++; }
        Task<Grimorio.Application.DTOs.SalesPageDto> Read(int page = 1, Guid? register = null, Guid? actor = null, string? document = null) =>
            sender.Send(new GetSalesPageQuery { BranchId = branch.Id, FromUtc = start, ToUtc = end,
                Page = page, PageSize = 25, CashRegisterId = register, CashierId = actor, DocumentType = document });
        var first = await Read();
        Check(first.TotalCount == 251 && first.TotalAmount == 2510 && first.Items.Count == 25, "Full-period totals exceed former 200 limit");
        Check(first.MethodTotals.Single(m => m.MethodId == cash.Id).Total == 753, "Cash total subtracts change across full period");
        Check(first.MethodTotals.Single(m => m.MethodId == card.Id).Total == 1757, "Mixed card payments are summed without duplicating sales");
        Check(first.Registers.Any(r => r.Id == second.Id) && first.Cashiers.Any(c => c.Id == otherCashier), "Filter options include older pages and inactive registers");
        Check(first.Cashiers.Count == 2, "Same-named cashiers remain separate IDs");
        var ids = new HashSet<Guid>();
        for (var page = 1; page <= 11; page++)
        {
            var result = await Read(page);
            Check(result.TotalCount == 251 && result.TotalAmount == 2510, "Summary stable across pages");
            foreach (var item in result.Items) Check(ids.Add(item.Id), "No duplicated rows between pages");
        }
        Check(ids.SetEquals(payments.Select(p => p.Id)), "Every payment accessible including oldest");
        var last = await Read(11);
        Check(last.Items.Single().OrderNumber == 1, "Last page contains oldest payment");
        var byRegister = await Read(register: second.Id);
        Check(byRegister.TotalCount == 1 && byRegister.TotalAmount == 10 && byRegister.Items.Single().Id == payments[0].Id, "Register filter applies before pagination");
        Check((await Read(actor: otherCashier)).TotalCount == 1, "Cashier filter uses ID rather than name");
        var invoices = await Read(document: "Factura");
        Check(invoices.TotalCount == 125 && invoices.TotalAmount == 1250 && invoices.Items.All(p => p.DocumentType == "Factura"), "Document filter applies to summary and rows");
        Check(invoices.MethodTotals.Sum(m => m.Total) == 1250, "Method totals respect document filter");
        var combined = await Read(register: main.Id, actor: cashier, document: "NotaDeVenta");
        Check(combined.TotalCount == 125 && combined.TotalAmount == 1250, "Filters combine correctly");
        var empty = await Read(register: Guid.NewGuid());
        Check(empty.TotalCount == 0 && empty.TotalAmount == 0 && empty.Items.Count == 0 && empty.MethodTotals.Count == 0, "Empty filter returns zero summary");
        Check((await Read(12)).Items.Count == 0, "Out-of-range page does not truncate totals");
        var foreignResult = await sender.Send(new GetSalesPageQuery { BranchId = foreign.Id, FromUtc = start, ToUtc = end });
        Check(foreignResult.TotalCount == 1 && foreignResult.Items.Single().OrderNumber == 255, "Branch scope enforced");
        foreach (var invalid in new[] { new GetSalesPageQuery { Page = 0 }, new GetSalesPageQuery { PageSize = 101 },
            new GetSalesPageQuery { PageSize = 0 }, new GetSalesPageQuery { Page = int.MaxValue },
            new GetSalesPageQuery { FromUtc = end, ToUtc = start }, new GetSalesPageQuery { DocumentType = "invalid" } })
        {
            invalid.BranchId = branch.Id;
            try { await sender.Send(invalid); throw new Exception("Invalid request accepted"); }
            catch (InvalidOperationException) { Check(true, "Invalid pagination/date/document rejected"); }
        }
        var legacy = await sender.Send(new GetSalesQuery { BranchId = branch.Id, FromUtc = start, ToUtc = end, PageSize = 10 });
        Check(legacy.Count == 10, "Legacy list contract remains unchanged");
        Check(db.ChangeTracker.Entries().All(e => e.State == EntityState.Unchanged), "Reports do not mutate business data");
        await tx.RollbackAsync();
        Console.WriteLine($"Sales history checks passed: {count}. All fixtures rolled back in isolated Docker PostgreSQL.");
    }
}
