using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Purchases;
using Grimorio.Infrastructure.Features.Billing.Commands;
using Grimorio.Infrastructure.Features.Menu;
using Grimorio.Infrastructure.Features.Purchases;
using Grimorio.Infrastructure.Persistence;
using System.Text.Json;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Billing.Queries;

public class GetTaxRatesHandler : IRequestHandler<GetTaxRatesQuery, List<TaxRateDto>>
{
    private readonly GrimorioDbContext _db;
    public GetTaxRatesHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<TaxRateDto>> Handle(GetTaxRatesQuery req, CancellationToken ct)
    {
        var query = _db.TaxRates.Where(t => t.BranchId == req.BranchId && !t.IsDeleted);
        if (req.ActiveOnly) query = query.Where(t => t.IsActive);
        var list = await query.OrderBy(t => t.Percentage).ToListAsync(ct);
        return list.Select(t => new TaxRateDto
        {
            Id = t.Id, Name = t.Name, Percentage = t.Percentage,
            SriCode = t.SriCode, IsDefault = t.IsDefault, IsActive = t.IsActive,
        }).ToList();
    }
}

public class GetSmtpConfigHandler : IRequestHandler<GetSmtpConfigQuery, SmtpConfigDto?>
{
    private readonly GrimorioDbContext _db;
    public GetSmtpConfigHandler(GrimorioDbContext db) => _db = db;

    public async Task<SmtpConfigDto?> Handle(GetSmtpConfigQuery req, CancellationToken ct)
    {
        var cfg = await _db.SmtpConfigs.FirstOrDefaultAsync(c => c.BranchId == req.BranchId && !c.IsDeleted, ct);
        if (cfg == null) return null;
        return new SmtpConfigDto
        {
            Host = cfg.Host, Port = cfg.Port, Username = cfg.Username,
            FromEmail = cfg.FromEmail, FromName = cfg.FromName,
            EnableSsl = cfg.EnableSsl, IsActive = cfg.IsActive,
            HasPassword = !string.IsNullOrEmpty(cfg.PasswordEncrypted),
        };
    }
}

public class GetBranchTaxConfigHandler : IRequestHandler<GetBranchTaxConfigQuery, BranchTaxConfigDto?>
{
    private readonly GrimorioDbContext _db;
    public GetBranchTaxConfigHandler(GrimorioDbContext db) => _db = db;

    public async Task<BranchTaxConfigDto?> Handle(GetBranchTaxConfigQuery req, CancellationToken ct)
    {
        var cfg = await _db.BranchTaxConfigs.FirstOrDefaultAsync(c => c.BranchId == req.BranchId && !c.IsDeleted, ct);
        if (cfg == null) return null;
        return BillingMapper.MapBranchTaxConfig(cfg);
    }
}

public class GetPaymentMethodsHandler : IRequestHandler<GetPaymentMethodsQuery, List<PaymentMethodConfigDto>>
{
    private readonly GrimorioDbContext _db;
    public GetPaymentMethodsHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<PaymentMethodConfigDto>> Handle(GetPaymentMethodsQuery req, CancellationToken ct)
    {
        var query = _db.PaymentMethodConfigs.Where(m => !m.IsDeleted);
        if (req.ActiveOnly) query = query.Where(m => m.IsActive);
        var list = await query.OrderBy(m => m.SortOrder).ThenBy(m => m.Name).ToListAsync(ct);
        return list.Select(BillingMapper.MapPaymentMethod).ToList();
    }
}

public class GetCardBanksHandler : IRequestHandler<GetCardBanksQuery, List<CardBankDto>>
{
    private readonly GrimorioDbContext _db;
    public GetCardBanksHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<CardBankDto>> Handle(GetCardBanksQuery req, CancellationToken ct)
    {
        var query = _db.CardBanks.Where(b => b.BranchId == req.BranchId && !b.IsDeleted);
        if (req.ActiveOnly) query = query.Where(b => b.IsActive);
        var list = await query.OrderBy(b => b.SortOrder).ThenBy(b => b.Name).ToListAsync(ct);
        return list.Select(BillingMapper.MapCardBank).ToList();
    }
}

public class GetCashRegistersHandler : IRequestHandler<GetCashRegistersQuery, List<CashRegisterDto>>
{
    private readonly GrimorioDbContext _db;
    public GetCashRegistersHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<CashRegisterDto>> Handle(GetCashRegistersQuery req, CancellationToken ct)
    {
        var query = _db.CashRegisters.Where(r => r.BranchId == req.BranchId && !r.IsDeleted);
        if (req.ActiveOnly) query = query.Where(r => r.IsActive);

        var registers = await query.OrderBy(r => r.Code).ThenBy(r => r.Name).ToListAsync(ct);
        var registerIds = registers.Select(r => r.Id).ToList();
        var openRegisterIds = await _db.CashSessions
            .Where(s => registerIds.Contains(s.CashRegisterId) && s.Status == CashSessionStatus.Open && !s.IsDeleted)
            .Select(s => s.CashRegisterId)
            .ToListAsync(ct);
        var openSet = openRegisterIds.ToHashSet();

        return registers.Select(r => BillingMapper.MapCashRegister(r, openSet.Contains(r.Id))).ToList();
    }
}

public class GetCustomersHandler : IRequestHandler<GetCustomersQuery, List<CustomerDto>>
{
    private readonly GrimorioDbContext _db;
    public GetCustomersHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<CustomerDto>> Handle(GetCustomersQuery req, CancellationToken ct)
    {
        var query = _db.Customers.Where(c => c.BranchId == req.BranchId && !c.IsDeleted);
        if (req.ActiveOnly == true) query = query.Where(c => c.IsActive);
        if (!string.IsNullOrWhiteSpace(req.Search))
        {
            var s = req.Search.Trim().ToLower();
            query = query.Where(c =>
                c.Name.ToLower().Contains(s) ||
                (c.TaxId != null && c.TaxId.Contains(s)));
        }
        var list = await query.OrderBy(c => c.Name).ToListAsync(ct);
        return list.Select(BillingMapper.MapCustomer).ToList();
    }
}

public class GetActiveCashSessionHandler : IRequestHandler<GetActiveCashSessionQuery, CashSessionDto?>
{
    private readonly GrimorioDbContext _db;
    public GetActiveCashSessionHandler(GrimorioDbContext db) => _db = db;

    public async Task<CashSessionDto?> Handle(GetActiveCashSessionQuery req, CancellationToken ct)
    {
        var session = await _db.CashSessions
            .Include(s => s.CashRegister)
            .FirstOrDefaultAsync(s => s.BranchId == req.BranchId
                && s.OpenedBy == req.UserId
                && s.Status == CashSessionStatus.Open
                && !s.IsDeleted, ct);
        if (session == null) return null;

        var payments = await _db.OrderPayments
            .Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Lines).ThenInclude(l => l.EmployeeConsumption).ThenInclude(c => c!.Employee)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
            .Where(p => p.BranchId == req.BranchId && !p.IsDeleted
                && p.CashSessionId == session.Id)
            .ToListAsync(ct);

        var expenses = await _db.Expenses
            .Include(e => e.PaymentMethodConfig)
            .Where(e => e.BranchId == req.BranchId
                && e.CashSessionId == session.Id
                && e.Status == Domain.Entities.Finance.ExpenseStatus.Registered)
            .ToListAsync(ct);

        return BillingMapper.MapSession(session, payments, expenses);
    }
}

public class GetCashSessionsHandler : IRequestHandler<GetCashSessionsQuery, List<CashSessionDto>>
{
    private readonly GrimorioDbContext _db;
    public GetCashSessionsHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<CashSessionDto>> Handle(GetCashSessionsQuery req, CancellationToken ct)
    {
        var query = _db.CashSessions
            .Include(s => s.CashRegister)
            .Include(s => s.Payments.Where(p => !p.IsDeleted))
                .ThenInclude(p => p.Lines)
                .ThenInclude(l => l.Config)
            .Where(s => s.BranchId == req.BranchId && !s.IsDeleted);

        if (req.FromUtc.HasValue) query = query.Where(s => s.OpenedAt >= req.FromUtc.Value);
        if (req.ToUtc.HasValue) query = query.Where(s => s.OpenedAt <= req.ToUtc.Value);

        if (req.OpenOnly) query = query.Where(s => s.Status == CashSessionStatus.Open);
        query = query.OrderByDescending(s => s.OpenedAt);
        if (!req.OpenOnly) query = query.Take(req.PageSize);
        var sessions = await query.ToListAsync(ct);

        var sessionIds = sessions.Select(s => s.Id).ToList();
        var expenses = await _db.Expenses
            .Include(e => e.PaymentMethodConfig)
            .Where(e => e.CashSessionId.HasValue
                && sessionIds.Contains(e.CashSessionId.Value)
                && e.Status == Domain.Entities.Finance.ExpenseStatus.Registered)
            .ToListAsync(ct);
        var expensesBySession = expenses
            .Where(e => e.CashSessionId.HasValue)
            .GroupBy(e => e.CashSessionId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());

        return sessions.Select(s => BillingMapper.MapSession(s, null, expensesBySession.GetValueOrDefault(s.Id))).ToList();
    }
}

public class GetCashSessionDetailHandler : IRequestHandler<GetCashSessionDetailQuery, CashSessionDto?>
{
    private readonly GrimorioDbContext _db;
    public GetCashSessionDetailHandler(GrimorioDbContext db) => _db = db;

    public async Task<CashSessionDto?> Handle(GetCashSessionDetailQuery req, CancellationToken ct)
    {
        var session = await _db.CashSessions
            .Include(s => s.CashRegister)
            .FirstOrDefaultAsync(s => s.Id == req.Id && s.BranchId == req.BranchId && !s.IsDeleted, ct);
        if (session == null) return null;

        var payments = await _db.OrderPayments
            .Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
            .Where(p => p.BranchId == req.BranchId && !p.IsDeleted
                && p.CashSessionId == session.Id)
            .ToListAsync(ct);

        var expenses = await _db.Expenses
            .Include(e => e.PaymentMethodConfig)
            .Where(e => e.BranchId == req.BranchId
                && e.CashSessionId == session.Id
                && e.Status == Domain.Entities.Finance.ExpenseStatus.Registered)
            .ToListAsync(ct);

        return BillingMapper.MapSession(session, payments, expenses);
    }
}

public class GetOrderPaymentsHandler : IRequestHandler<GetOrderPaymentsQuery, List<OrderPaymentDto>>
{
    private readonly GrimorioDbContext _db;
    public GetOrderPaymentsHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<OrderPaymentDto>> Handle(GetOrderPaymentsQuery req, CancellationToken ct)
    {
        var order = await _db.Orders
            .FirstOrDefaultAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new KeyNotFoundException("Orden no encontrada.");

        var payments = await _db.OrderPayments
            .Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Lines).ThenInclude(l => l.EmployeeConsumption).ThenInclude(c => c!.Employee)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
            .Include(p => p.Customer)
            .Include(p => p.CashSession).ThenInclude(s => s!.CashRegister)
            .Where(p => p.OrderId == req.OrderId && !p.IsDeleted)
            .OrderBy(p => p.PaidAt)
            .ToListAsync(ct);

        var paymentIds = payments.Select(p => p.Id).ToList();
        var electronicDocuments = await _db.ElectronicDocuments
            .AsNoTracking()
            .Where(d => d.BranchId == req.BranchId
                && paymentIds.Contains(d.OrderPaymentId)
                && !d.IsDeleted)
            .ToDictionaryAsync(d => d.OrderPaymentId, ct);

        return payments.Select(p => BillingMapper.MapPayment(
            p,
            order.Number,
            p.Customer,
            elDoc: electronicDocuments.GetValueOrDefault(p.Id))).ToList();
    }
}

public class GetThermalReceiptHandler : IRequestHandler<GetThermalReceiptQuery, ThermalReceiptDto?>
{
    private readonly GrimorioDbContext _db;
    public GetThermalReceiptHandler(GrimorioDbContext db) => _db = db;

    public async Task<ThermalReceiptDto?> Handle(GetThermalReceiptQuery req, CancellationToken ct)
    {
        var payment = await _db.OrderPayments
            .AsNoTracking()
            .Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
            .Include(p => p.Customer)
            .Include(p => p.CashSession).ThenInclude(s => s!.CashRegister)
            .Include(p => p.Order).ThenInclude(o => o!.Table)
            .FirstOrDefaultAsync(p => p.Id == req.PaymentId && p.BranchId == req.BranchId && !p.IsDeleted, ct);
        if (payment is null) return null;

        var branch = await _db.Branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == req.BranchId && !b.IsDeleted, ct);
        var taxConfig = await _db.BranchTaxConfigs
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.BranchId == req.BranchId && !c.IsDeleted, ct);
        var electronicDocument = await _db.ElectronicDocuments
            .AsNoTracking()
            .Where(d => d.BranchId == req.BranchId && d.OrderPaymentId == payment.Id && !d.IsDeleted)
            .OrderByDescending(d => d.CreatedAt)
            .FirstOrDefaultAsync(ct);

        var itemTotal = payment.Items.Where(i => !i.IsDeleted).Sum(i => i.Total) + payment.DeliveryFee;
        var subtotal = itemTotal > 0 ? itemTotal : payment.OrderAmount;
        var tendered = payment.Lines.Where(l => !l.IsDeleted).Sum(l => l.AmountTendered);
        var change = payment.Lines.Where(l => !l.IsDeleted).Sum(l => l.Change);

        return new ThermalReceiptDto
        {
            PaymentId = payment.Id,
            OrderId = payment.OrderId,
            DocumentType = payment.DocumentType.ToString(),
            OrderNumber = payment.Order?.Number ?? 0,
            OrderType = payment.Order?.Type.ToString(),
            TableCode = payment.Order?.Table?.Code,
            PaidAt = payment.PaidAt,
            CashRegisterName = payment.CashSession?.CashRegister?.Name,
            CashRegisterCode = payment.CashSession?.CashRegister?.Code,
            CashierName = payment.CashSession?.OpenedByName,
            Issuer = new ThermalReceiptIssuerDto
            {
                BusinessName = taxConfig?.RazonSocial ?? branch?.Name ?? string.Empty,
                TradeName = taxConfig?.NombreComercial,
                Ruc = taxConfig?.Ruc ?? branch?.IdentificationNumber ?? string.Empty,
                Address = taxConfig?.Direccion ?? branch?.Address ?? string.Empty,
                Phone = branch?.Phone,
                Email = branch?.Email,
                EstablishmentCode = taxConfig?.CodigoEstablecimiento ?? "001",
                EmissionPoint = taxConfig?.PuntoEmision ?? "001",
                Environment = taxConfig?.Ambiente ?? "1",
                AccountingRequired = taxConfig?.ObligadoContabilidad ?? false,
            },
            Customer = new ThermalReceiptCustomerDto
            {
                Name = payment.Customer?.Name ?? "Consumidor final",
                TaxId = payment.Customer?.TaxId,
                Address = payment.Customer?.Address,
                Phone = payment.Customer?.Phone,
                Email = payment.Customer?.Email,
            },
            Items = payment.Items
                .Where(i => !i.IsDeleted)
                .Select(i => new ThermalReceiptItemDto
                {
                    Name = i.OrderItem?.MenuItem?.Name ?? "Item",
                    Quantity = i.Quantity,
                    UnitPrice = i.UnitPrice,
                    Total = i.Total,
                })
                .Concat(payment.DeliveryFee > 0 ? new[] { new ThermalReceiptItemDto
                {
                    Name = "Servicio a domicilio", Quantity = 1, UnitPrice = payment.DeliveryFee, Total = payment.DeliveryFee,
                }} : [])
                .ToList(),
            Payments = payment.Lines
                .Where(l => !l.IsDeleted)
                .Select(l => new PaymentLineDto
                {
                    Id = l.Id,
                    MethodId = l.PaymentMethodConfigId,
                    MethodName = l.Config?.Name ?? string.Empty,
                    MethodColor = l.Config?.Color ?? "#1677ff",
                    IsCash = l.Config?.IsCash ?? false,
                    IsCard = l.Config?.IsCard ?? false,
                    AmountTendered = l.AmountTendered,
                    Change = l.Change,
                    CardPaymentType = l.CardPaymentType?.ToString(),
                    CardBankId = l.CardBankId,
                    CardBankName = l.CardBankName,
                    CardBrand = l.CardBrand,
                    AuthorizationNumber = l.AuthorizationNumber,
                })
                .ToList(),
            Totals = new ThermalReceiptTotalsDto
            {
                Subtotal = subtotal,
                Discount = 0,
                Tax = electronicDocument?.TotalIva ?? 0,
                Total = payment.OrderAmount,
                Tendered = tendered,
                Change = change,
            },
            ElectronicDocument = electronicDocument is null
                ? null
                : new ThermalReceiptElectronicDocumentDto
                {
                    Id = electronicDocument.Id,
                    Number = electronicDocument.NumeroFactura,
                    Status = electronicDocument.Status.ToString(),
                    AuthorizationNumber = electronicDocument.NumeroAutorizacion,
                    AuthorizedAt = electronicDocument.FechaAutorizacion,
                    AccessKey = electronicDocument.ClaveAcceso,
                },
        };
    }
}

public class GetSalesHandler : IRequestHandler<GetSalesQuery, List<OrderPaymentDto>>
{
    private readonly GrimorioDbContext _db;
    public GetSalesHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<OrderPaymentDto>> Handle(GetSalesQuery req, CancellationToken ct)
    {
        var query = SalesQueryFilter.Apply(_db.OrderPayments.AsNoTracking(), req)
            .Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Lines).ThenInclude(l => l.EmployeeConsumption).ThenInclude(c => c!.Employee)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem).ThenInclude(i => i!.MenuItem)
            .Include(p => p.Items).ThenInclude(i => i.OrderItem)
                .ThenInclude(i => i!.ModifierSelections.Where(s => !s.IsDeleted))
            .Include(p => p.Customer)
            .Include(p => p.CashSession).ThenInclude(s => s!.CashRegister)
            .Include(p => p.Order).ThenInclude(o => o!.Table);

        var payments = await query
            .AsSplitQuery()
            .OrderByDescending(p => p.PaidAt)
            .ThenByDescending(p => p.Id)
            .Skip((Math.Max(1, req.Page) - 1) * req.PageSize)
            .Take(req.PageSize)
            .ToListAsync(ct);

        var paymentIds = payments.Select(p => p.Id).ToList();
        var elDocs = await _db.ElectronicDocuments
            .Where(d => paymentIds.Contains(d.OrderPaymentId) && !d.IsDeleted)
            .ToListAsync(ct);
        var elDocByPayment = elDocs
            .GroupBy(d => d.OrderPaymentId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(d => d.CreatedAt).First());

        return payments.Select(p => BillingMapper.MapPayment(
            p,
            p.Order?.Number ?? 0,
            p.Customer,
            p.Order?.Table?.Code,
            p.Order?.Type.ToString(),
            elDocByPayment.GetValueOrDefault(p.Id)
        )).ToList();
    }
}

// ── SRI Certificado ───────────────────────────────────────────────────────────

public class GetSalesProfitabilityHandler : IRequestHandler<GetSalesProfitabilityQuery, SalesProfitabilityReportDto>
{
    private readonly GrimorioDbContext _db;
    public GetSalesProfitabilityHandler(GrimorioDbContext db) => _db = db;

    public async Task<SalesProfitabilityReportDto> Handle(GetSalesProfitabilityQuery req, CancellationToken ct)
    {
        var query = _db.OrderPayments
            .AsNoTracking()
            .Include(p => p.CashSession).ThenInclude(s => s!.CashRegister)
            .Include(p => p.Items.Where(i => !i.IsDeleted))
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.TaxRate)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.Category)!.ThenInclude(c => c!.CostCenter)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.TaxRate)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.Recipe.Where(r => !r.IsDeleted))
                    .ThenInclude(r => r.Article)!.ThenInclude(a => a!.BaseUnit)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.Recipe.Where(r => !r.IsDeleted))
                    .ThenInclude(r => r.SubRecipe)!.ThenInclude(s => s!.Ingredients.Where(i => !i.IsDeleted))
                        .ThenInclude(i => i.Article)!.ThenInclude(a => a!.BaseUnit)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.Recipe.Where(r => !r.IsDeleted))
                    .ThenInclude(r => r.SubRecipe)!.ThenInclude(s => s!.Ingredients.Where(i => !i.IsDeleted))
                        .ThenInclude(i => i.Unit)
            .Include(p => p.Order)!.ThenInclude(o => o!.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.MenuItem)!.ThenInclude(m => m!.Recipe.Where(r => !r.IsDeleted))
                    .ThenInclude(r => r.Unit)
            .Where(p => p.BranchId == req.BranchId && !p.IsDeleted && p.Order != null);

        if (req.FromUtc.HasValue) query = query.Where(p => p.PaidAt >= req.FromUtc.Value);
        if (req.ToUtc.HasValue) query = query.Where(p => p.PaidAt <= req.ToUtc.Value);
        if (req.CashRegisterId.HasValue)
            query = query.Where(p => p.CashSession != null && p.CashSession.CashRegisterId == req.CashRegisterId.Value);

        var payments = await query.AsSplitQuery().OrderBy(p => p.PaidAt).ToListAsync(ct);

        var conversions = await _db.UnitConversions
            .AsNoTracking()
            .Where(x => x.BranchId == req.BranchId && !x.IsDeleted)
            .Select(x => new global::Grimorio.Infrastructure.Features.Menu.UnitConversionInfo(x.OriginUnitId, x.DestinationUnitId, x.Factor))
            .ToListAsync(ct);

        var articleIds = payments
            .SelectMany(p => p.Order?.Items ?? [])
            .Where(i => i.MenuItem != null)
            .SelectMany(i => MenuRecipeExpansion.ExpandOrderItem(i, 1, conversions).Select(r => r.ArticleId))
            .Distinct()
            .ToList();

        var baseUnitByArticle = await _db.InventoryArticles
            .AsNoTracking()
            .Where(a => a.BranchId == req.BranchId && articleIds.Contains(a.Id))
            .Select(a => new { a.Id, a.BaseUnitId })
            .ToDictionaryAsync(a => a.Id, a => a.BaseUnitId, ct);

        var unitCosts = await LoadUnitCosts(req.BranchId, articleIds, conversions, ct);
        var rows = new List<SalesProfitabilityLine>();

        foreach (var payment in payments)
        {
            var order = payment.Order;
            if (order is null) continue;

            if (payment.DeliveryFee > 0)
            {
                var deliveryBase = Math.Round(payment.DeliveryFee / (1 + payment.DeliveryTaxPercentage / 100), 2);
                rows.Add(new SalesProfitabilityLine(Guid.Empty, "Servicio a domicilio", "DOMICILIO", "Domicilios",
                    null, null, 1, payment.DeliveryFee, deliveryBase, payment.DeliveryFee - deliveryBase,
                    0, 0, false, false, payment.OrderId, payment.CashSession?.CashRegisterId,
                    payment.CashSession?.CashRegister?.Name ?? "Sin caja", null, null, 0, null, false));
            }

            var paidItems = payment.Items.Where(i => !i.IsDeleted && i.Quantity > 0).ToList();
            if (paidItems.Count > 0)
            {
                foreach (var paidItem in paidItems)
                {
                    var item = order.Items.FirstOrDefault(i => i.Id == paidItem.OrderItemId);
                    if (item is null || item.IsDeleted || item.Status == Domain.Entities.POS.OrderItemStatus.Cancelled)
                        continue;

                    var gross = paidItem.Total;
                    var taxPct = paidItem.TaxRatePercentage
                        ?? item.TaxRate?.Percentage
                        ?? item.MenuItem?.TaxRate?.Percentage
                        ?? 0m;
                    var net = taxPct > 0 ? gross / (1m + taxPct / 100m) : gross;
                    var recipeCost = CalculateRecipeUnitCost(item, baseUnitByArticle, unitCosts, conversions, out var missingCosts, out var conversionWarnings);
                    var totalCost = recipeCost * paidItem.Quantity;

                    rows.Add(CreateProfitabilityLine(
                        payment,
                        item,
                        paidItem.Quantity,
                        gross,
                        net,
                        recipeCost,
                        totalCost,
                        missingCosts,
                        conversionWarnings,
                        paidItem));
                }

                continue;
            }

            if (payment.DeliveryFee > 0) continue;
            // Compatibilidad con cobros anteriores al detalle por item.
            var ratio = order.Total > 0 ? payment.OrderAmount / order.Total : 1m;
            if (ratio <= 0) continue;
            if (ratio > 1m) ratio = 1m;

            foreach (var item in order.Items.Where(i => !i.IsDeleted && i.Status != Domain.Entities.POS.OrderItemStatus.Cancelled))
            {
                var gross = (item.UnitPrice * item.Quantity - item.DiscountAmount) * ratio;
                var taxPct = item.TaxRate?.Percentage ?? item.MenuItem?.TaxRate?.Percentage ?? 0m;
                var net = taxPct > 0 ? gross / (1m + taxPct / 100m) : gross;
                var recipeCost = CalculateRecipeUnitCost(item, baseUnitByArticle, unitCosts, conversions, out var missingCosts, out var conversionWarnings);
                var totalCost = recipeCost * item.Quantity * ratio;

                rows.Add(CreateProfitabilityLine(
                    payment,
                    item,
                    item.Quantity * ratio,
                    gross,
                    net,
                    recipeCost,
                    totalCost,
                    missingCosts,
                    conversionWarnings));
            }
        }

        return BuildReport(req, payments, rows);
    }

    private static SalesProfitabilityLine CreateProfitabilityLine(
        OrderPayment payment,
        Domain.Entities.POS.OrderItem item,
        decimal quantity,
        decimal gross,
        decimal net,
        decimal recipeCost,
        decimal totalCost,
        bool missingCosts,
        bool conversionWarnings,
        OrderPaymentItem? paidItem = null) => new(
            item.MenuItemId,
            item.MenuItem?.Name ?? item.MenuItemId.ToString(),
            item.MenuItem?.InternalCode,
            item.MenuItem?.Category?.Name ?? string.Empty,
            item.MenuItem?.Category?.CostCenterId,
            item.MenuItem?.Category?.CostCenter?.Name,
            quantity,
            gross,
            net,
            gross - net,
            recipeCost,
            totalCost,
            missingCosts,
            conversionWarnings,
            payment.OrderId,
            payment.CashSession?.CashRegisterId,
            payment.CashSession?.CashRegister?.Name ?? "Sin caja",
            item.PromotionId,
            paidItem?.PromotionName ?? item.PromotionName,
            Math.Max(0, paidItem?.OriginalTotal is { } originalTotal ? originalTotal - gross
                : paidItem?.Discount ?? (item.UnitPrice * quantity - gross)),
            PaidPairEquivalents(item, quantity),
            paidItem is null);

    private static decimal? PaidPairEquivalents(Domain.Entities.POS.OrderItem item, decimal paidQuantity)
    {
        if (!item.PromotionGroupId.HasValue || item.Order is null) return null;
        // A group may contain several preparation lines, odd units and partial payments.
        var groupQuantity = item.Order.Items.Where(i => !i.IsDeleted
            && i.Status != Domain.Entities.POS.OrderItemStatus.Cancelled
            && i.PromotionGroupId == item.PromotionGroupId && i.PromotionId == item.PromotionId
            && i.MenuItemId == item.MenuItemId).Sum(i => i.Quantity);
        return groupQuantity > 0 ? Math.Floor(groupQuantity / 2m) * paidQuantity / groupQuantity : null;
    }

    private static SalesProfitabilityReportDto BuildReport(
        GetSalesProfitabilityQuery req,
        List<OrderPayment> payments,
        List<SalesProfitabilityLine> rows)
    {
        var report = new SalesProfitabilityReportDto
        {
            FromUtc = req.FromUtc,
            ToUtc = req.ToUtc,
            CashRegisterId = req.CashRegisterId,
            CashRegisterName = req.CashRegisterId.HasValue
                ? payments.Select(p => p.CashSession?.CashRegister?.Name).FirstOrDefault(n => !string.IsNullOrWhiteSpace(n))
                : null,
            GrossSales = Round2(rows.Sum(r => r.GrossSales)),
            NetSales = Round2(rows.Sum(r => r.NetSales)),
            TaxAmount = Round2(rows.Sum(r => r.TaxAmount)),
            FoodCost = Round2(rows.Sum(r => r.TotalFoodCost)),
            TotalOrders = rows.Select(r => r.OrderId).Distinct().Count(),
            TotalItems = Round2(rows.Where(r => r.MenuItemId != Guid.Empty).Sum(r => r.Quantity)),
            MissingCostLines = rows.Count(r => r.HasMissingCosts),
            ConversionWarningLines = rows.Count(r => r.HasConversionWarnings),
        };

        report.GrossProfit = Round2(report.NetSales - report.FoodCost);
        report.FoodCostPercentage = report.NetSales > 0 ? Round2(report.FoodCost / report.NetSales * 100m) : 0m;
        report.GrossMarginPercentage = report.NetSales > 0 ? Round2(report.GrossProfit / report.NetSales * 100m) : 0m;

        report.Items = rows
            .GroupBy(r => new { r.MenuItemId, r.MenuItemName, r.InternalCode, r.CategoryName, r.CostCenterId, r.CostCenterName })
            .Select(g =>
            {
                var net = g.Sum(r => r.NetSales);
                var cost = g.Sum(r => r.TotalFoodCost);
                var profit = net - cost;
                return new SalesProfitabilityItemDto
                {
                    MenuItemId = g.Key.MenuItemId,
                    MenuItemName = g.Key.MenuItemName,
                    InternalCode = g.Key.InternalCode,
                    CategoryName = g.Key.CategoryName,
                    CostCenterId = g.Key.CostCenterId,
                    CostCenterName = g.Key.CostCenterName,
                    Quantity = Round2(g.Sum(r => r.Quantity)),
                    GrossSales = Round2(g.Sum(r => r.GrossSales)),
                    NetSales = Round2(net),
                    TaxAmount = Round2(g.Sum(r => r.TaxAmount)),
                    UnitRecipeCost = Round2(g.Average(r => r.UnitRecipeCost)),
                    TotalFoodCost = Round2(cost),
                    GrossProfit = Round2(profit),
                    FoodCostPercentage = net > 0 ? Round2(cost / net * 100m) : 0m,
                    GrossMarginPercentage = net > 0 ? Round2(profit / net * 100m) : 0m,
                    HasMissingCosts = g.Any(r => r.HasMissingCosts),
                    HasConversionWarnings = g.Any(r => r.HasConversionWarnings),
                };
            })
            .OrderByDescending(i => i.NetSales)
            .ToList();

        report.CashRegisters = rows
            .GroupBy(r => new { r.CashRegisterId, r.CashRegisterName })
            .Select(g =>
            {
                var net = g.Sum(r => r.NetSales);
                var cost = g.Sum(r => r.TotalFoodCost);
                return new SalesProfitabilityCashRegisterDto
                {
                    CashRegisterId = g.Key.CashRegisterId,
                    CashRegisterName = g.Key.CashRegisterName,
                    GrossSales = Round2(g.Sum(r => r.GrossSales)),
                    NetSales = Round2(net),
                    FoodCost = Round2(cost),
                    GrossProfit = Round2(net - cost),
                    FoodCostPercentage = net > 0 ? Round2(cost / net * 100m) : 0m,
                    TotalOrders = g.Select(r => r.OrderId).Distinct().Count(),
                };
            })
            .OrderByDescending(c => c.NetSales)
            .ToList();

        report.SalesBreakdown = rows
            .GroupBy(r => new { r.MenuItemId, Kind = SaleKind(r), Promotion = PromotionKey(r) })
            .Select(g => BuildSalesBreakdown(g, $"{g.Key.MenuItemId}:{g.Key.Kind}:{g.Key.Promotion}", false))
            .OrderByDescending(r => r.NetSales).ToList();
        report.Promotions = rows.Where(r => SaleKind(r) == "Promotion")
            .GroupBy(PromotionKey)
            .Select(g => BuildSalesBreakdown(g, g.Key, true))
            .OrderByDescending(r => r.NetSales).ToList();

        return report;
    }

    private static string SaleKind(SalesProfitabilityLine row) =>
        row.MenuItemId == Guid.Empty ? "Delivery"
        : row.PromotionId.HasValue || !string.IsNullOrWhiteSpace(row.PromotionName) ? "Promotion"
        : row.DiscountAmount > 0 ? "Unclassified" : "Regular";

    private static string PromotionKey(SalesProfitabilityLine row) =>
        row.PromotionId?.ToString() ?? row.PromotionName?.Trim() ?? string.Empty;

    private static SalesProfitabilityBreakdownDto BuildSalesBreakdown(IEnumerable<SalesProfitabilityLine> source, string key, bool summary)
    {
        var lines = source.ToList();
        var last = lines[^1];
        var quantity = lines.Sum(r => r.Quantity);
        var net = lines.Sum(r => r.NetSales);
        var cost = lines.Sum(r => r.TotalFoodCost);
        return new SalesProfitabilityBreakdownDto
        {
            RowKey = key, SaleKind = SaleKind(last), PromotionId = last.PromotionId,
            PromotionName = lines.LastOrDefault(r => !string.IsNullOrWhiteSpace(r.PromotionName))?.PromotionName,
            MenuItemId = summary ? Guid.Empty : last.MenuItemId,
            MenuItemName = summary ? string.Empty : last.MenuItemName,
            CategoryName = summary ? string.Empty : last.CategoryName,
            InternalCode = summary ? null : last.InternalCode,
            CostCenterId = summary ? null : last.CostCenterId,
            CostCenterName = summary ? null : last.CostCenterName,
            Quantity = Round2(quantity), GrossSales = Round2(lines.Sum(r => r.GrossSales)),
            NetSales = Round2(net), TaxAmount = Round2(lines.Sum(r => r.TaxAmount)),
            TotalFoodCost = Round2(cost), UnitRecipeCost = quantity > 0 ? Round2(cost / quantity) : 0,
            GrossProfit = Round2(net - cost), FoodCostPercentage = net > 0 ? Round2(cost / net * 100) : 0,
            GrossMarginPercentage = net > 0 ? Round2((net - cost) / net * 100) : 0,
            DiscountAmount = Round2(lines.Sum(r => r.DiscountAmount)),
            PairEquivalents = lines.All(r => r.PairEquivalents.HasValue) ? Round2(lines.Sum(r => r.PairEquivalents!.Value)) : null,
            TotalOrders = lines.Select(r => r.OrderId).Distinct().Count(),
            HasEstimatedQuantities = lines.Any(r => r.HasEstimatedQuantities),
            HasMissingCosts = lines.Any(r => r.HasMissingCosts),
            HasConversionWarnings = lines.Any(r => r.HasConversionWarnings),
        };
    }

    private async Task<Dictionary<Guid, SalesArticleUnitCost>> LoadUnitCosts(
        Guid branchId,
        List<Guid> articleIds,
        IReadOnlyCollection<global::Grimorio.Infrastructure.Features.Menu.UnitConversionInfo> conversions,
        CancellationToken ct)
    {
        if (articleIds.Count == 0) return [];

        var inputs = await _db.PurchaseItems
            .AsNoTracking()
            .Include(x => x.Purchase)
            .Include(x => x.Article)
            .Where(x => x.BranchId == branchId
                && !x.IsDeleted
                && x.ArticleId.HasValue
                && articleIds.Contains(x.ArticleId.Value)
                && x.Purchase != null
                && !x.Purchase.IsDeleted
                && x.Purchase.Status == PurchaseStatus.Registrada)
            .Select(x => new SalesPurchaseCostInput(
                x.ArticleId!.Value,
                x.InventoryUnitId ?? x.UnitId ?? Guid.Empty,
                x.Article != null ? x.Article.BaseUnitId : Guid.Empty,
                x.Quantity,
                x.InventoryQuantity ?? x.Quantity,
                x.UnitPrice,
                x.DiscountAmount,
                x.AllocatedCost))
            .ToListAsync(ct);

        return inputs
            .Select(x =>
            {
                var baseQty = ConvertQuantity(x.InventoryQuantity, x.InventoryUnitId, x.ArticleBaseUnitId, conversions);
                var cost = PurchaseCostCalculator.Calculate(
                    x.Quantity, baseQty, x.UnitPrice, x.DiscountAmount, x.AllocatedCost);
                return new SalesArticleCostSample(x.ArticleId, cost.BaseQuantity, cost.NetCost);
            })
            .Where(x => x.BaseQuantity > 0 && x.NetCost >= 0)
            .GroupBy(x => x.ArticleId)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var qty = g.Sum(x => x.BaseQuantity);
                    return new SalesArticleUnitCost(qty > 0 ? g.Sum(x => x.NetCost) / qty : 0m);
                });
    }

    private static decimal CalculateRecipeUnitCost(
        Domain.Entities.POS.OrderItem item,
        IReadOnlyDictionary<Guid, Guid> baseUnitByArticle,
        IReadOnlyDictionary<Guid, SalesArticleUnitCost> unitCosts,
        IReadOnlyCollection<global::Grimorio.Infrastructure.Features.Menu.UnitConversionInfo> conversions,
        out bool missingCosts,
        out bool conversionWarnings)
    {
        missingCosts = false;
        conversionWarnings = false;
        var total = 0m;

        if (item.MenuItem is null) { missingCosts = true; return total; }
        var requirements = MenuRecipeExpansion.ExpandOrderItem(item, 1, conversions);
        if (requirements.Count == 0) missingCosts = true;

        foreach (var ingredient in requirements)
        {
            var articleId = ingredient.ArticleId;
            var baseUnitId = baseUnitByArticle.GetValueOrDefault(articleId, ingredient.BaseUnitId);
            var baseQty = ingredient.BaseUnitId == baseUnitId
                ? ingredient.BaseQuantity
                : MenuRecipeExpansion.ConvertQuantity(ingredient.BaseQuantity, ingredient.BaseUnitId, baseUnitId, conversions);

            if (baseQty <= 0 && ingredient.BaseUnitId != baseUnitId)
            {
                conversionWarnings = true;
                continue;
            }

            if (!unitCosts.TryGetValue(articleId, out var cost) || cost.Average <= 0)
            {
                missingCosts = true;
                continue;
            }

            total += baseQty * cost.Average;
        }

        return total;
    }

    private static decimal ConvertQuantity(decimal quantity, Guid originUnitId, Guid destinationUnitId, IEnumerable<global::Grimorio.Infrastructure.Features.Menu.UnitConversionInfo> conversions)
    {
        if (originUnitId == Guid.Empty || destinationUnitId == Guid.Empty) return 0m;
        if (originUnitId == destinationUnitId) return quantity;

        var direct = conversions.FirstOrDefault(x => x.OriginUnitId == originUnitId && x.DestinationUnitId == destinationUnitId);
        if (direct is not null) return quantity * direct.Factor;

        var reverse = conversions.FirstOrDefault(x => x.OriginUnitId == destinationUnitId && x.DestinationUnitId == originUnitId);
        if (reverse is not null && reverse.Factor != 0) return quantity / reverse.Factor;

        return 0m;
    }

    private static decimal Round2(decimal value) => Math.Round(value, 2);

    private sealed record SalesPurchaseCostInput(Guid ArticleId, Guid InventoryUnitId, Guid ArticleBaseUnitId,
        decimal Quantity, decimal InventoryQuantity, decimal UnitPrice, decimal DiscountAmount, decimal AllocatedCost);
    private sealed record SalesArticleCostSample(Guid ArticleId, decimal BaseQuantity, decimal NetCost);
    private sealed record SalesArticleUnitCost(decimal Average);
    private sealed record SalesProfitabilityLine(
        Guid MenuItemId,
        string MenuItemName,
        string? InternalCode,
        string CategoryName,
        Guid? CostCenterId,
        string? CostCenterName,
        decimal Quantity,
        decimal GrossSales,
        decimal NetSales,
        decimal TaxAmount,
        decimal UnitRecipeCost,
        decimal TotalFoodCost,
        bool HasMissingCosts,
        bool HasConversionWarnings,
        Guid OrderId,
        Guid? CashRegisterId,
        string CashRegisterName,
        Guid? PromotionId,
        string? PromotionName,
        decimal DiscountAmount,
        decimal? PairEquivalents,
        bool HasEstimatedQuantities);
}

public class GetSriCertificateStatusHandler : IRequestHandler<GetSriCertificateStatusQuery, SriCertificateStatusDto>
{
    private readonly GrimorioDbContext _db;
    public GetSriCertificateStatusHandler(GrimorioDbContext db) => _db = db;

    public async Task<SriCertificateStatusDto> Handle(GetSriCertificateStatusQuery req, CancellationToken ct)
    {
        var cert = await _db.SriCertificates
            .FirstOrDefaultAsync(x => x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (cert == null)
            return new SriCertificateStatusDto { HasCertificate = false };

        return new SriCertificateStatusDto
        {
            HasCertificate = true,
            FileName = cert.FileName,
            ExpiresAt = cert.ExpiresAt,
            UploadedAt = cert.CreatedAt.ToString("o"),
        };
    }
}

// ── Documentos Electrónicos ───────────────────────────────────────────────────

public class GetElectronicDocumentsHandler : IRequestHandler<GetElectronicDocumentsQuery, List<ElectronicDocumentDto>>
{
    private readonly GrimorioDbContext _db;
    public GetElectronicDocumentsHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<ElectronicDocumentDto>> Handle(GetElectronicDocumentsQuery req, CancellationToken ct)
    {
        // Reversed payments remain available only through their retained fiscal document history.
        var query = _db.ElectronicDocuments.IgnoreQueryFilters()
            .Include(d => d.OrderPayment).ThenInclude(p => p!.Order)
            .Where(d => d.BranchId == req.BranchId && !d.IsDeleted);
        if (req.FromUtc.HasValue) query = query.Where(d => d.CreatedAt >= req.FromUtc.Value);
        if (req.ToUtc.HasValue) query = query.Where(d => d.CreatedAt <= req.ToUtc.Value);
        if (!string.IsNullOrEmpty(req.Status) && Enum.TryParse<ElectronicDocumentStatus>(req.Status, true, out var statusEnum))
            query = query.Where(d => d.Status == statusEnum);

        var docs = await query
            .OrderByDescending(d => d.CreatedAt)
            .Take(req.PageSize)
            .ToListAsync(ct);

        return docs.Select(MapDoc).ToList();
    }

    private static ElectronicDocumentDto MapDoc(ElectronicDocument d) => new()
    {
        Annulment = RegisterInvoiceAnnulmentHandler.ReadAudit(d),
        Id = d.Id, OrderPaymentId = d.OrderPaymentId,
        OrderId = d.OrderPayment?.OrderId ?? Guid.Empty,
        OrderNumber = d.OrderPayment?.Order?.Number ?? 0,
        ClaveAcceso = d.ClaveAcceso, NumeroFactura = d.NumeroFactura,
        Secuencial = d.Secuencial, Environment = d.Environment,
        Status = d.Status.ToString(),
        TotalSinImpuestos = d.TotalSinImpuestos, TotalDescuento = d.TotalDescuento,
        TotalIva = d.TotalIva, ImporteTotal = d.ImporteTotal,
        NumeroAutorizacion = d.NumeroAutorizacion, FechaAutorizacion = d.FechaAutorizacion,
        ErrorMessage = d.ErrorMessage, SentAt = d.SentAt, RetryCount = d.RetryCount,
        CreatedAt = d.CreatedAt,
        EmissionDate = d.EmissionDate,
        OriginalEmissionDate = d.OriginalEmissionDate,
        IsContingencyEmission = d.IsContingencyEmission,
        ContingencyReason = d.ContingencyReason,
        ContingencyUserName = d.ContingencyUserName,
        HasRide = d.RidePdf != null && d.RidePdf.Length > 0,
        HasXml = !string.IsNullOrEmpty(d.XmlAuthorized ?? d.XmlSigned),
        HasXmlResponse = !string.IsNullOrEmpty(d.XmlResponseSri),
        EmailStatus = d.EmailStatus.ToString(),
        EmailRecipient = d.EmailRecipient,
        EmailSentAt = d.EmailSentAt,
        EmailErrorMessage = d.EmailErrorMessage,
        EmailRetryCount = d.EmailRetryCount,
    };
}

public class GetElectronicDocumentBytesHandler : IRequestHandler<GetElectronicDocumentBytesQuery, ElectronicDocumentBytesDto?>
{
    private readonly GrimorioDbContext _db;
    public GetElectronicDocumentBytesHandler(GrimorioDbContext db) => _db = db;

    public async Task<ElectronicDocumentBytesDto?> Handle(GetElectronicDocumentBytesQuery req, CancellationToken ct)
    {
        var d = await _db.ElectronicDocuments.IgnoreQueryFilters()
            .Include(x => x.OrderPayment).ThenInclude(p => p!.Order)
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (d == null) return null;
        return new ElectronicDocumentBytesDto
        {
            Id = d.Id,
            NumeroFactura = d.NumeroFactura,
            RidePdf = d.RidePdf,
            XmlSigned = d.XmlSigned,
            XmlAuthorized = d.XmlAuthorized,
            XmlResponseSri = d.XmlResponseSri,
        };
    }
}

public class GetElectronicDocumentDetailHandler : IRequestHandler<GetElectronicDocumentDetailQuery, ElectronicDocumentDto?>
{
    private readonly GrimorioDbContext _db;
    public GetElectronicDocumentDetailHandler(GrimorioDbContext db) => _db = db;

    public async Task<ElectronicDocumentDto?> Handle(GetElectronicDocumentDetailQuery req, CancellationToken ct)
    {
        var d = await _db.ElectronicDocuments.IgnoreQueryFilters()
            .Include(x => x.OrderPayment).ThenInclude(p => p!.Order)
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (d == null) return null;
        return new ElectronicDocumentDto
        {
            Annulment = RegisterInvoiceAnnulmentHandler.ReadAudit(d),
            Id = d.Id, OrderPaymentId = d.OrderPaymentId,
            OrderId = d.OrderPayment?.OrderId ?? Guid.Empty,
            OrderNumber = d.OrderPayment?.Order?.Number ?? 0,
            ClaveAcceso = d.ClaveAcceso, NumeroFactura = d.NumeroFactura,
            Secuencial = d.Secuencial, Environment = d.Environment,
            Status = d.Status.ToString(),
            TotalSinImpuestos = d.TotalSinImpuestos, TotalDescuento = d.TotalDescuento,
            TotalIva = d.TotalIva, ImporteTotal = d.ImporteTotal,
            NumeroAutorizacion = d.NumeroAutorizacion, FechaAutorizacion = d.FechaAutorizacion,
            ErrorMessage = d.ErrorMessage, SentAt = d.SentAt, RetryCount = d.RetryCount,
            CreatedAt = d.CreatedAt,
            EmissionDate = d.EmissionDate,
            OriginalEmissionDate = d.OriginalEmissionDate,
            IsContingencyEmission = d.IsContingencyEmission,
            ContingencyReason = d.ContingencyReason,
            ContingencyUserName = d.ContingencyUserName,
            HasRide = d.RidePdf != null && d.RidePdf.Length > 0,
            HasXml = !string.IsNullOrEmpty(d.XmlAuthorized ?? d.XmlSigned),
            HasXmlResponse = !string.IsNullOrEmpty(d.XmlResponseSri),
            EmailStatus = d.EmailStatus.ToString(),
            EmailRecipient = d.EmailRecipient,
            EmailSentAt = d.EmailSentAt,
            EmailErrorMessage = d.EmailErrorMessage,
            EmailRetryCount = d.EmailRetryCount,
        };
    }
}

public class GetInvoiceTemplateHandler : IRequestHandler<GetInvoiceTemplateQuery, InvoiceTemplateDto>
{
    private static readonly JsonSerializerOptions JsonOpts =
        new() { PropertyNameCaseInsensitive = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    private readonly GrimorioDbContext _db;
    public GetInvoiceTemplateHandler(GrimorioDbContext db) => _db = db;

    public async Task<InvoiceTemplateDto> Handle(GetInvoiceTemplateQuery req, CancellationToken ct)
    {
        var template = await _db.InvoiceTemplates
            .FirstOrDefaultAsync(t => t.BranchId == req.BranchId && !t.IsDeleted, ct);

        if (template == null)
            return BuildDto(new InvoiceTemplate());

        return BuildDto(template);
    }

    internal static InvoiceTemplateDto BuildDto(InvoiceTemplate t)
    {
        var pdfBlocks = TryDeserialize<List<PdfBlockDto>>(t.PdfBlocksJson)
            ?? TryDeserialize<List<PdfBlockDto>>(InvoiceTemplate.DefaultPdfBlocks)
            ?? [];
        var emailBlocks = TryDeserialize<List<EmailBlockDto>>(t.EmailBlocksJson)
            ?? TryDeserialize<List<EmailBlockDto>>(InvoiceTemplate.DefaultEmailBlocks)
            ?? [];

        return new InvoiceTemplateDto
        {
            LogoBase64 = t.LogoBase64,
            PrimaryColor = t.PrimaryColor,
            AccentColor = t.AccentColor,
            PdfBlocks = pdfBlocks,
            EmailSubject = t.EmailSubject,
            EmailBlocks = emailBlocks,
        };
    }

    private static T? TryDeserialize<T>(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return default;
        try { return JsonSerializer.Deserialize<T>(json, JsonOpts); }
        catch { return default; }
    }
}
