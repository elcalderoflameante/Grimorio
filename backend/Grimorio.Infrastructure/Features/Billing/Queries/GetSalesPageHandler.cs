using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Billing.Queries;

internal static class SalesQueryFilter
{
    internal static IQueryable<OrderPayment> Apply(IQueryable<OrderPayment> query, GetSalesQuery req)
    {
        query = query.Where(p => p.BranchId == req.BranchId && !p.IsDeleted);
        if (req.FromUtc.HasValue) query = query.Where(p => p.PaidAt >= req.FromUtc.Value);
        if (req.ToUtc.HasValue) query = query.Where(p => p.PaidAt <= req.ToUtc.Value);
        if (req.CustomerId.HasValue) query = query.Where(p => p.CustomerId == req.CustomerId.Value);
        if (req.CashRegisterId.HasValue) query = query.Where(p => p.CashSession != null && p.CashSession.CashRegisterId == req.CashRegisterId.Value);
        if (req.CashierId.HasValue) query = query.Where(p => p.CashSession != null && p.CashSession.OpenedBy == req.CashierId.Value);
        if (!string.IsNullOrEmpty(req.DocumentType))
        {
            if (!Enum.TryParse<DocumentType>(req.DocumentType, out var type) || !Enum.IsDefined(type))
                throw new InvalidOperationException("El tipo de documento no es valido.");
            query = query.Where(p => p.DocumentType == type);
        }
        return query;
    }
}

public class GetSalesPageHandler(GrimorioDbContext db, ISender sender) : IRequestHandler<GetSalesPageQuery, SalesPageDto>
{
    public async Task<SalesPageDto> Handle(GetSalesPageQuery req, CancellationToken ct)
    {
        if (req.Page < 1 || req.PageSize is < 1 or > 100 || req.Page > int.MaxValue / req.PageSize)
            throw new InvalidOperationException("La pagina o el tamano de pagina no es valido.");
        if (req.FromUtc.HasValue && req.ToUtc.HasValue && req.FromUtc > req.ToUtc)
            throw new InvalidOperationException("El rango de fechas no es valido.");
        var filters = new GetSalesQuery { BranchId = req.BranchId, FromUtc = req.FromUtc, ToUtc = req.ToUtc,
            CashRegisterId = req.CashRegisterId, CashierId = req.CashierId, DocumentType = req.DocumentType,
            Page = req.Page, PageSize = req.PageSize };
        var query = SalesQueryFilter.Apply(db.OrderPayments.AsNoTracking(), filters);
        var summary = await query.GroupBy(p => 1)
            .Select(g => new { Count = g.Count(), Amount = g.Sum(p => p.OrderAmount) }).SingleOrDefaultAsync(ct);
        var methods = await query.SelectMany(p => p.Lines)
            .GroupBy(l => new { l.PaymentMethodConfigId, Name = l.Config == null ? "" : l.Config.Name,
                Color = l.Config == null ? "#1677ff" : l.Config.Color })
            .Select(g => new SalesMethodTotalDto { MethodId = g.Key.PaymentMethodConfigId, Name = g.Key.Name,
                Color = g.Key.Color, Total = g.Sum(l => l.AmountTendered - l.Change) })
            .OrderBy(m => m.Name).ToListAsync(ct);

        // Options cover the entire period, including cashiers and registers absent from this page.
        var period = SalesQueryFilter.Apply(db.OrderPayments.AsNoTracking(), new GetSalesQuery {
            BranchId = req.BranchId, FromUtc = req.FromUtc, ToUtc = req.ToUtc });
        var cashiers = await period.Where(p => p.CashSession != null)
            .Select(p => new { Id = p.CashSession!.OpenedBy, Label = p.CashSession.OpenedByName }).Distinct().ToListAsync(ct);
        var registers = await period.Where(p => p.CashSession != null && p.CashSession.CashRegister != null)
            .Select(p => new SalesFilterOptionDto { Id = p.CashSession!.CashRegisterId,
                Label = p.CashSession.CashRegister!.Name + " (" + p.CashSession.CashRegister.Code + ")" })
            .Distinct().OrderBy(r => r.Label).ToListAsync(ct);
        return new SalesPageDto { TotalCount = summary?.Count ?? 0, TotalAmount = summary?.Amount ?? 0,
            MethodTotals = methods, Items = await sender.Send(filters, ct), Registers = registers,
            Cashiers = cashiers.OrderBy(c => c.Label).GroupBy(c => c.Id)
                .Select(g => new SalesFilterOptionDto { Id = g.Key, Label = g.First().Label }).ToList() };
    }
}
