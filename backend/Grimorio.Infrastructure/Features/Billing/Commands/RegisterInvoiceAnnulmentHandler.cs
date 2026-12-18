using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Commands;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Inventory;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.Inventory;
using Grimorio.Infrastructure.Features.POS.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.SharedKernel;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Billing.Commands;

public class RegisterInvoiceAnnulmentHandler(GrimorioDbContext db)
    : IRequestHandler<RegisterInvoiceAnnulmentCommand, InvoiceAnnulmentAuditDto>,
      IRequestHandler<GetInvoiceAnnulmentPreviewQuery, InvoiceAnnulmentPreviewDto>
{
    public static InvoiceAnnulmentAuditDto? ReadAudit(ElectronicDocument doc) =>
        doc.AnnulmentAuditJson == null ? null : JsonSerializer.Deserialize<InvoiceAnnulmentAuditDto>(doc.AnnulmentAuditJson);

    private async Task<string> RequireAdmin(Guid branch, Guid actor, CancellationToken ct) =>
        await db.UserRoles.Where(r => r.BranchId == branch && r.UserId == actor && !r.IsDeleted
            && r.User != null && r.User.BranchId == branch && r.User.IsActive && !r.User.IsDeleted
            && r.Role != null && r.Role.BranchId == branch && r.Role.IsActive && !r.Role.IsDeleted
            && r.Role.Name == AppConstants.Roles.Admin)
            .Select(r => r.User!.FirstName + " " + r.User.LastName).FirstOrDefaultAsync(ct)
        ?? throw new UnauthorizedAccessException("Solo un administrador activo puede registrar esta anulacion.");

    public async Task<InvoiceAnnulmentPreviewDto> Handle(GetInvoiceAnnulmentPreviewQuery req, CancellationToken ct)
    {
        await RequireAdmin(req.BranchId, req.ActorUserId, ct);
        var state = await Load(req.BranchId, req.DocumentId, ct);
        return Preview(state);
    }

    public async Task<InvoiceAnnulmentAuditDto> Handle(RegisterInvoiceAnnulmentCommand req, CancellationToken ct)
    {
        var actorName = await RequireAdmin(req.BranchId, req.ActorUserId, ct);
        var reason = req.Data.Reason?.Trim() ?? "";
        var reference = req.Data.SriReference?.Trim() ?? "";
        if (req.Data.RequestId == Guid.Empty || !req.Data.SriAnnulmentConfirmed
            || reason.Length is < 5 or > 500 || reference.Length is < 3 or > 300)
            throw new InvalidOperationException("Confirma la anulacion realizada en el SRI e indica motivo (5-500 caracteres) y referencia (3-300 caracteres).");
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new {
            req.DocumentId, Reason = reason, SriReference = reference,
        }))));
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var requestLock = $"invoice-annulment:{req.BranchId}:{req.Data.RequestId}";
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({requestLock}, 0))", ct);
        // Match checkout/correction lock order. The document is locked before its final validation.
        var paymentId = await db.ElectronicDocuments.Where(d => d.Id == req.DocumentId && d.BranchId == req.BranchId)
            .Select(d => (Guid?)d.OrderPaymentId).SingleOrDefaultAsync(ct)
            ?? throw new KeyNotFoundException("Factura no encontrada.");
        var payment = await db.OrderPayments.IgnoreQueryFilters().SingleOrDefaultAsync(p => p.Id == paymentId && p.BranchId == req.BranchId, ct)
            ?? throw new InvalidOperationException("Cobro no encontrado.");
        await PosOrderLock.AcquireAsync(db, req.BranchId, payment.OrderId, ct);
        if (!payment.CashSessionId.HasValue) throw new InvalidOperationException("El cobro no tiene una caja asociada.");
        var lockedSessionId = payment.CashSessionId.Value;
        _ = await db.CashSessions.FromSqlInterpolated($"""
            SELECT * FROM billing."CashSessions" WHERE "Id" = {lockedSessionId}
            AND "BranchId" = {req.BranchId} AND NOT "IsDeleted" FOR UPDATE
            """).AsNoTracking().SingleOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("Caja no encontrada.");
        var doc = await db.ElectronicDocuments.FromSqlInterpolated($"""
            SELECT * FROM billing."ElectronicDocuments" WHERE "Id" = {req.DocumentId}
            AND "BranchId" = {req.BranchId} AND NOT "IsDeleted" FOR UPDATE
            """).SingleAsync(ct);
        await db.Entry(doc).ReloadAsync(ct);
        var previous = ReadAudit(doc);
        if (previous != null)
        {
            if (previous.RequestId != req.Data.RequestId || previous.RequestHash != hash)
                throw new InvalidOperationException("La factura ya tiene una anulacion registrada. Actualiza la pantalla.");
            await tx.CommitAsync(ct);
            return previous;
        }
        if (await db.ElectronicDocuments.AnyAsync(d => d.BranchId == req.BranchId && d.AnnulmentRequestId == req.Data.RequestId, ct))
            throw new InvalidOperationException("Esta solicitud ya fue utilizada para otra factura.");
        await db.Entry(payment).ReloadAsync(ct);
        if (payment.CashSessionId != lockedSessionId)
            throw new InvalidOperationException("La caja del cobro cambio durante la operacion. Actualiza la pantalla y revisa nuevamente.");
        var state = await Load(req.BranchId, req.DocumentId, ct);
        var preview = Preview(state);
        var now = DateTime.UtcNow;
        var audit = new InvoiceAnnulmentAuditDto {
            RequestId = req.Data.RequestId, RequestHash = hash, AnnulledAt = now,
            ActorUserId = req.ActorUserId, ActorName = actorName.Trim(), Reason = reason, SriReference = reference,
            Amount = preview.Amount, CashSessionId = preview.CashSessionId, CashRegisterName = preview.CashRegisterName,
            StockMovementCount = preview.StockMovementCount, Methods = preview.Methods,
        };
        // Restore persisted signed base quantities. Never use current recipes or unit conversions.
        foreach (var group in state.Movements.GroupBy(m => new { m.ArticleId, m.WarehouseId })
            .OrderBy(g => g.Key.ArticleId).ThenBy(g => g.Key.WarehouseId))
        {
            var stock = await InventoryStockLock.AcquireAsync(db, req.BranchId, group.Key.ArticleId, group.Key.WarehouseId, ct);
            foreach (var original in group)
            {
                var restoration = new StockMovement {
                    BranchId = req.BranchId, CreatedBy = req.ActorUserId, ArticleId = original.ArticleId,
                    WarehouseId = original.WarehouseId, UnitId = original.UnitId, Type = MovementType.SaleRestoration,
                    Quantity = Math.Abs(original.Quantity), BaseQuantity = -original.BaseQuantity,
                    UnitCost = original.UnitCost, TotalCost = original.TotalCost,
                    OrderItemId = original.OrderItemId, OrderPaymentItemId = original.OrderPaymentItemId,
                    StockReservationId = original.StockReservationId, Reference = $"Anulacion {doc.NumeroFactura}",
                    Notes = $"Factura {doc.Id}; consumo original {original.Id}",
                };
                db.StockMovements.Add(restoration);
                audit.Movements.Add(new(original.Id, restoration.Id, restoration.BaseQuantity));
            }
            await db.SaveChangesAsync(ct);
            var balance = await db.StockMovements.Where(m => m.BranchId == req.BranchId
                && m.ArticleId == group.Key.ArticleId && m.WarehouseId == group.Key.WarehouseId).SumAsync(m => m.BaseQuantity, ct);
            if (stock == null) db.WarehouseStock.Add(new WarehouseStock {
                BranchId = req.BranchId, ArticleId = group.Key.ArticleId, WarehouseId = group.Key.WarehouseId, Quantity = balance, LastUpdatedAt = now,
            });
            else { stock.Quantity = balance; stock.LastUpdatedAt = now; }
        }
        foreach (var reservation in state.Reservations)
        {
            reservation.Status = StockReservationStatus.Released;
            reservation.ReleasedAt = now;
        }
        foreach (var item in state.Order.Items)
        {
            item.Status = OrderItemStatus.Cancelled;
            foreach (var task in item.PreparationTasks) task.Status = OrderItemStatus.Cancelled;
        }
        // Audited soft reversals preserve payment snapshots but exclude them from existing cash/sales queries.
        foreach (var entity in state.Payment.Lines.Cast<BaseEntity>().Concat(state.Payment.Items).Append(state.Payment))
        {
            entity.IsDeleted = true; entity.DeletedAt = now; entity.DeletedBy = req.ActorUserId;
        }
        state.Order.Status = OrderStatus.Cancelled;
        state.Order.UpdatedBy = req.ActorUserId;
        doc.Status = ElectronicDocumentStatus.Cancelled;
        doc.AnnulmentRequestId = req.Data.RequestId;
        doc.AnnulmentAuditJson = JsonSerializer.Serialize(audit);
        doc.UpdatedBy = req.ActorUserId;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return audit;
    }

    private sealed record State(ElectronicDocument Doc, OrderPayment Payment, Order Order, CashSession Session,
        List<StockMovement> Movements, List<StockReservation> Reservations);

    private async Task<State> Load(Guid branch, Guid documentId, CancellationToken ct)
    {
        var doc = await db.ElectronicDocuments.SingleOrDefaultAsync(d => d.Id == documentId && d.BranchId == branch, ct)
            ?? throw new KeyNotFoundException("Factura no encontrada.");
        if (doc.Status != ElectronicDocumentStatus.Authorized || doc.AnnulmentRequestId != null)
            throw new InvalidOperationException("Solo se pueden regularizar facturas autorizadas sin anulacion registrada.");
        if (doc.ProcessingStartedAt != null) throw new InvalidOperationException("La factura esta en proceso. Intenta nuevamente cuando termine.");
        var payment = await db.OrderPayments.Include(p => p.Lines).ThenInclude(l => l.Config)
            .Include(p => p.Items).SingleOrDefaultAsync(p => p.Id == doc.OrderPaymentId && p.BranchId == branch, ct)
            ?? throw new InvalidOperationException("El cobro ya fue revertido o no esta disponible.");
        var session = await db.CashSessions.Include(s => s.CashRegister)
            .SingleOrDefaultAsync(s => s.Id == payment.CashSessionId && s.BranchId == branch, ct)
            ?? throw new InvalidOperationException("El cobro no tiene una caja disponible.");
        await db.Entry(session).ReloadAsync(ct);
        if (session.Status != CashSessionStatus.Open) throw new InvalidOperationException("Solo se permite regularizar mientras la caja original siga abierta.");
        var order = await db.Orders.Include(o => o.Items).ThenInclude(i => i.PreparationTasks)
            .SingleAsync(o => o.Id == payment.OrderId && o.BranchId == branch, ct);
        if (payment.DocumentType != DocumentType.Factura || Math.Abs(doc.ImporteTotal - payment.OrderAmount) > 0.01m)
            throw new InvalidOperationException("El comprobante no coincide con el cobro original. Requiere revision manual.");
        if (order.Status == OrderStatus.Cancelled || order.PaidAt == null || Math.Abs(order.Total - payment.OrderAmount) > 0.01m
            || await db.OrderPayments.IgnoreQueryFilters().CountAsync(p => p.OrderId == order.Id && p.BranchId == branch, ct) != 1)
            throw new InvalidOperationException("Esta opcion requiere un pedido totalmente cobrado con un unico cobro. Los pagos parciales requieren revision manual.");
        if (payment.LoyaltyMemberId != null || await db.LoyaltyContributions.AnyAsync(c => c.OrderPaymentId == payment.Id && c.BranchId == branch, ct)
            || await db.SaleTips.AnyAsync(t => t.OrderPaymentId == payment.Id && t.BranchId == branch, ct)
            || await db.EmployeeConsumptions.AnyAsync(c => c.PaymentLine != null && c.PaymentLine.OrderPaymentId == payment.Id && c.BranchId == branch, ct))
            throw new InvalidOperationException("El cobro tiene propinas, nomina o fidelizacion asociada y requiere revision manual.");
        var itemIds = order.Items.Select(i => i.Id).ToArray();
        var reservations = await db.StockReservations.Where(r => r.BranchId == branch && r.OrderId == order.Id).ToListAsync(ct);
        var reservationIds = reservations.Select(r => r.Id).ToArray();
        var paymentItems = payment.Items.Select(i => i.Id).ToArray();
        var movements = await db.StockMovements.Where(m => m.BranchId == branch
            && (m.Type == MovementType.SaleDeduction || m.Type == MovementType.SaleRestoration)
            && ((m.OrderItemId != null && itemIds.Contains(m.OrderItemId.Value))
                || (m.OrderPaymentItemId != null && paymentItems.Contains(m.OrderPaymentItemId.Value))
                || (m.StockReservationId != null && reservationIds.Contains(m.StockReservationId.Value))
                || m.Reference == $"Orden #{order.Number}")).ToListAsync(ct);
        if (movements.Any(m => m.Type == MovementType.SaleRestoration || m.BaseQuantity >= 0
                || (m.OrderItemId.HasValue && !itemIds.Contains(m.OrderItemId.Value))
                || (m.OrderPaymentItemId.HasValue && !paymentItems.Contains(m.OrderPaymentItemId.Value))
                || (m.StockReservationId.HasValue && !reservationIds.Contains(m.StockReservationId.Value))
                || (m.OrderItemId == null && m.OrderPaymentItemId == null && m.StockReservationId == null))
            || reservations.Any(r => r.Status == StockReservationStatus.Consumed && !movements.Any(m => m.StockReservationId == r.Id)))
            throw new InvalidOperationException("Los consumos antiguos no tienen trazabilidad suficiente o ya fueron restituidos. Requieren revision manual.");
        return new(doc, payment, order, session, movements, reservations);
    }

    private static InvoiceAnnulmentPreviewDto Preview(State state) => new() {
        Amount = state.Payment.OrderAmount, CashSessionId = state.Session.Id,
        CashRegisterName = state.Session.CashRegister?.Name ?? "Caja original", StockMovementCount = state.Movements.Count,
        Methods = state.Payment.Lines.GroupBy(l => l.Config?.Name ?? "Medio de pago")
            .Select(g => new InvoiceAnnulmentMethodDto(g.Key, g.Sum(l => l.AmountTendered - l.Change))).ToList(),
    };
}
