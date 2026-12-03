using Grimorio.Application.DTOs;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.POS.Commands;

internal static class DeliveryCharge
{
    public static async Task SetAsync(GrimorioDbContext db, Order order, decimal amount, Guid? taxRateId, CancellationToken ct)
    {
        if (amount < 0 || amount != Math.Round(amount, 2) || amount > 999999.99m)
            throw new InvalidOperationException("El domicilio debe ser un valor positivo o cero, con hasta dos decimales.");
        if (amount > 0 && order.Type != OrderType.Delivery)
            throw new InvalidOperationException("Solo los pedidos a domicilio pueden incluir un cargo de envio.");
        if (amount == 0)
        {
            order.DeliveryFee = 0;
            order.DeliveryTaxPercentage = 0;
            order.DeliveryTaxSriCode = null;
            return;
        }
        var rate = await db.TaxRates.SingleOrDefaultAsync(t => t.BranchId == order.BranchId && !t.IsDeleted
            && t.IsActive && (taxRateId.HasValue ? t.Id == taxRateId.Value : t.IsDefault), ct);
        if (rate == null || rate.Percentage <= 0 || rate.SriCode is not ("2" or "4" or "8" or "10"))
            throw new InvalidOperationException("Selecciona una tarifa de IVA gravada y activa para el domicilio.");
        order.DeliveryFee = amount;
        order.DeliveryTaxPercentage = rate.Percentage;
        order.DeliveryTaxSriCode = rate.SriCode;
    }
}

public class UpdateDeliveryChargeHandler(GrimorioDbContext db) : IRequestHandler<UpdateDeliveryChargeCommand, OrderDto>
{
    public async Task<OrderDto> Handle(UpdateDeliveryChargeCommand req, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await PosOrderLock.AcquireAsync(db, req.BranchId, req.OrderId, ct);
        var order = await db.Orders.Include(o => o.Table).Include(o => o.Items).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items).ThenInclude(i => i.TaxRate)
            .Include(o => o.Items).ThenInclude(i => i.ModifierSelections)
            .Include(o => o.Items).ThenInclude(i => i.Station)
            .Include(o => o.Items).ThenInclude(i => i.Promotion)
            .SingleAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct);
        if (order.Type != OrderType.Delivery || order.Status == OrderStatus.Cancelled)
            throw new InvalidOperationException("El pedido no es un domicilio activo.");
        if (order.PaidAt.HasValue || await db.OrderPayments.AnyAsync(p => p.OrderId == order.Id && !p.IsDeleted, ct))
            throw new InvalidOperationException("No se puede modificar el domicilio despues de registrar un cobro.");
        await DeliveryCharge.SetAsync(db, order, req.Amount, req.TaxRateId, ct);
        PosMapper.RecalculateOrderTotals(order);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return PosMapper.MapOrder(order);
    }
}
