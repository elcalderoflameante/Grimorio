using Grimorio.Application.DTOs;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.POS;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Infrastructure.Features.Inventory;
using Grimorio.Infrastructure.Features.Menu;
using Grimorio.Infrastructure.Features.POS;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Grimorio.Infrastructure.Features.POS.Commands;

internal static class PosOrderLock
{
    public static async Task AcquireAsync(GrimorioDbContext db, Guid branchId, Guid orderId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("El bloqueo de la orden requiere una transaccion activa.");

        // Use the same parent-row lock as payments, before reading items or validating balances.
        _ = await db.Orders
            .FromSqlInterpolated($"""
                SELECT * FROM pos."Orders"
                WHERE "Id" = {orderId} AND "BranchId" = {branchId} AND NOT "IsDeleted"
                FOR UPDATE
                """)
            .AsNoTracking()
            .FirstOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");
    }
}

internal static class PosOrderCreationLock
{
    public static async Task AcquireAsync(GrimorioDbContext db, Guid branchId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("El bloqueo de creacion de pedidos requiere una transaccion activa.");

        _ = await db.Branches
            .FromSqlInterpolated($"""
                SELECT * FROM organization."Branches"
                WHERE "Id" = {branchId} AND NOT "IsDeleted"
                FOR UPDATE
                """)
            .AsNoTracking()
            .FirstAsync(ct);
    }
}

internal static class PosCashSessionGuard
{
    public static async Task EnsureOpenAsync(GrimorioDbContext db, Guid branchId, CancellationToken ct)
    {
        var hasOpenSession = await db.CashSessions.AnyAsync(session =>
            session.BranchId == branchId &&
            session.Status == CashSessionStatus.Open &&
            !session.IsDeleted,
            ct);

        if (!hasOpenSession)
            throw new InvalidOperationException("No se pueden ingresar pedidos porque no hay una caja abierta en la sucursal.");
    }
}

// ── Estaciones ────────────────────────────────────────────────────────────────

public class CreateWorkStationCommandHandler : IRequestHandler<CreateWorkStationCommand, WorkStationDto>
{
    private readonly GrimorioDbContext _db;
    public CreateWorkStationCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<WorkStationDto> Handle(CreateWorkStationCommand req, CancellationToken ct)
    {
        if (!Enum.TryParse<StationType>(req.Type, out var stationType))
            throw new InvalidOperationException($"Type de estación no válido: {req.Type}");

        var entity = new WorkStation
        {
            Id = Guid.NewGuid(),
            BranchId = req.BranchId,
            Name = req.Name.Trim(),
            Type = stationType,
            IsActive = true,
        };
        _db.WorkStations.Add(entity);
        await _db.SaveChangesAsync(ct);
        return PosMapper.MapWorkStation(entity);
    }
}

public class UpdateWorkStationCommandHandler : IRequestHandler<UpdateWorkStationCommand, WorkStationDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateWorkStationCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<WorkStationDto> Handle(UpdateWorkStationCommand req, CancellationToken ct)
    {
        var entity = await _db.WorkStations.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct)
            ?? throw new InvalidOperationException("Estación no encontrada.");

        if (!Enum.TryParse<StationType>(req.Type, out var stationType))
            throw new InvalidOperationException($"Type de estación no válido: {req.Type}");

        entity.Name = req.Name.Trim();
        entity.Type = stationType;
        entity.IsActive = req.IsActive;
        await _db.SaveChangesAsync(ct);
        return PosMapper.MapWorkStation(entity);
    }
}

public class DeleteWorkStationCommandHandler : IRequestHandler<DeleteWorkStationCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeleteWorkStationCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeleteWorkStationCommand req, CancellationToken ct)
    {
        var entity = await _db.WorkStations.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct)
            ?? throw new InvalidOperationException("Estación no encontrada.");
        entity.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

public class CreatePromotionCommandHandler : IRequestHandler<CreatePromotionCommand, PromotionDto>
{
    private readonly GrimorioDbContext _db;
    public CreatePromotionCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<PromotionDto> Handle(CreatePromotionCommand req, CancellationToken ct)
    {
        var entity = new Promotion
        {
            Id = Guid.NewGuid(),
            BranchId = req.BranchId,
        };

        await PosPromotionCommandHelper.ApplyPromotionDataAsync(_db, entity, req.Data, req.BranchId, ct);
        _db.Promotions.Add(entity);
        await _db.SaveChangesAsync(ct);

        var localNow = await PosPromotionCommandHelper.GetLocalNowAsync(_db, req.BranchId, ct);
        return PromotionEngine.Map(entity, localNow);
    }
}

public class UpdatePromotionCommandHandler : IRequestHandler<UpdatePromotionCommand, PromotionDto>
{
    private readonly GrimorioDbContext _db;
    public UpdatePromotionCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<PromotionDto> Handle(UpdatePromotionCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);

        var entity = await _db.Promotions
            .IgnoreQueryFilters()
            .Include(x => x.MenuItems)
            .Include(x => x.MenuCategories)
            .AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct)
            ?? throw new InvalidOperationException("Promocion no encontrada.");

        foreach (var target in entity.MenuItems.Where(x => !x.IsDeleted))
            target.IsDeleted = true;
        foreach (var target in entity.MenuCategories.Where(x => !x.IsDeleted))
            target.IsDeleted = true;

        await _db.SaveChangesAsync(ct);

        await PosPromotionCommandHelper.ApplyPromotionDataAsync(_db, entity, req.Data, req.BranchId, ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var localNow = await PosPromotionCommandHelper.GetLocalNowAsync(_db, req.BranchId, ct);
        return PromotionEngine.Map(entity, localNow);
    }
}

public class DeletePromotionCommandHandler : IRequestHandler<DeletePromotionCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeletePromotionCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeletePromotionCommand req, CancellationToken ct)
    {
        var entity = await _db.Promotions
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId && !x.IsDeleted, ct)
            ?? throw new InvalidOperationException("Promocion no encontrada.");

        entity.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

// ── Mesas posición ────────────────────────────────────────────────────────────

public class UpdateTablePositionCommandHandler : IRequestHandler<UpdateTablePositionCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public UpdateTablePositionCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(UpdateTablePositionCommand req, CancellationToken ct)
    {
        var table = await _db.RestaurantTables.FirstOrDefaultAsync(x => x.Id == req.Id && !x.IsDeleted, ct)
            ?? throw new InvalidOperationException("Mesa no encontrada.");
        table.PosX = req.PosX;
        table.PosY = req.PosY;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

// ── Órdenes ───────────────────────────────────────────────────────────────────

public class CreateOrderCommandHandler : IRequestHandler<CreateOrderCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public CreateOrderCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(CreateOrderCommand req, CancellationToken ct)
    {
        await PosCashSessionGuard.EnsureOpenAsync(_db, req.BranchId, ct);

        if (!Enum.TryParse<OrderType>(req.Type, out var orderType))
            throw new InvalidOperationException($"Type de orden no válido: {req.Type}");

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderCreationLock.AcquireAsync(_db, req.BranchId, ct);

        if (orderType == OrderType.DineIn && req.TableId.HasValue)
        {
            var hasActiveOrder = await _db.Orders.AnyAsync(o =>
                o.BranchId == req.BranchId &&
                o.TableId == req.TableId &&
                !o.IsDeleted &&
                o.PaidAt == null &&
                o.Status != OrderStatus.Cancelled,
                ct);
            if (hasActiveOrder)
                throw new InvalidOperationException("La mesa ya tiene un pedido activo. Actualiza el mapa y continúa ese pedido.");
        }

        var number = await _db.Orders
            .Where(o => o.BranchId == req.BranchId)
            .MaxAsync(o => (int?)o.Number, ct) ?? 0;
        number++;

        var order = new Order
        {
            Id = Guid.NewGuid(),
            BranchId = req.BranchId,
            Number = number,
            Type = orderType,
            Status = OrderStatus.Draft,
            TableId = req.TableId,
            WaiterId = req.WaiterId,
            CustomerName = req.CustomerName?.Trim(),
            DeliveryAddress = req.DeliveryAddress?.Trim(),
            Notes = req.Notes?.Trim(),
        };

        var itemMenuIds = req.Items.Select(i => i.MenuItemId).Distinct().ToList();
        var menuItems = await _db.MenuItems
            .Where(m => itemMenuIds.Contains(m.Id) && m.BranchId == req.BranchId && !m.IsDeleted)
            .Include(m => m.Station)
            .Include(m => m.TaxRate)
            .Include(m => m.ModifierGroups.Where(g => !g.IsDeleted && g.IsActive))
                .ThenInclude(g => g.Options.Where(o => !o.IsDeleted && o.IsActive))
            .ToListAsync(ct);
        await ComboModifierChoices.LoadAsync(_db, req.BranchId, menuItems, ct);
        var localNow = await PosPromotionCommandHelper.GetLocalNowAsync(_db, req.BranchId, ct);
        var activePromotions = await PosMapper.LoadActivePromotionsAsync(_db, req.BranchId, localNow, ct);

        decimal subtotal = 0, discountTotal = 0;
        decimal base15 = 0, base0 = 0, baseExempt = 0, iva15 = 0, ice = 0;
        foreach (var itemDto in req.Items)
        {
            var menuItem = menuItems.FirstOrDefault(m => m.Id == itemDto.MenuItemId)
                ?? throw new InvalidOperationException($"Ítem no encontrado: {itemDto.MenuItemId}");

            var modifierSelections = PosMapper.BuildModifierSelections(req.BranchId, itemDto, menuItem);
            var unitPrice = menuItem.Price + modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity);
            var promotion = PosMapper.ResolvePromotion(itemDto.PromotionId, menuItem, activePromotions);
            var pricing = PosMapper.CalcItemWithPromotion(unitPrice, itemDto.Quantity, itemDto.DiscountPct, menuItem.TaxRate?.Percentage, promotion,
                modifierUnitPriceDelta: modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity));
            subtotal += unitPrice * itemDto.Quantity;
            discountTotal += pricing.DiscountAmount;
            PosMapper.ClassifyTax(menuItem.TaxRate?.SriCode, pricing.TaxableBase, pricing.TaxAmount, ref base15, ref base0, ref baseExempt, ref iva15, ref ice);

            var orderItem = new OrderItem
            {
                Id = Guid.NewGuid(),
                BranchId = req.BranchId,
                MenuItemId = itemDto.MenuItemId,
                StationId = menuItem.StationId,
                Quantity = itemDto.Quantity,
                UnitPrice = unitPrice,
                DiscountPct = pricing.DiscountPct,
                DiscountAmount = pricing.DiscountAmount,
                PromotionId = promotion?.Id,
                PromotionName = promotion?.Name,
                TaxRateId = menuItem.TaxRateId,
                TaxAmount = pricing.TaxAmount,
                TotalPrice = pricing.TotalPrice,
                Notes = itemDto.Notes?.Trim(),
                IsTakeout = itemDto.IsTakeout,
                Status = OrderItemStatus.Pending,
            };
            foreach (var selection in modifierSelections)
                orderItem.ModifierSelections.Add(selection);
            order.Items.Add(orderItem);
        }

        order.Subtotal = subtotal;
        order.DiscountTotal = discountTotal;
        order.TaxableBase15 = base15;
        order.TaxableBase0 = base0;
        order.TaxableBaseExempt = baseExempt;
        order.Iva15 = iva15;
        order.Ice = ice;
        order.TaxAmount = iva15 + ice;
        // Precio inclusivo: Total = suma bruta - descuentos (IVA ya incluido)
        order.Total = subtotal - discountTotal;

        await DeliveryCharge.SetAsync(_db, order, req.DeliveryFee, req.DeliveryTaxRateId, ct);
        _db.Orders.Add(order);
        await SecondUnitPromotionGroups.RecalculateAsync(_db, order, ct);
        await ComboPreparation.InitializeAsync(_db, req.BranchId, order.Items.ToList(), ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return await LoadOrderDto(order.Id, ct);
    }

    private async Task<OrderDto> LoadOrderDto(Guid id, CancellationToken ct)
    {
        var order = await _db.Orders
            .Include(o => o.Table)
            .Include(o => o.Items).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items).ThenInclude(i => i.Station)
            .Include(o => o.Items).ThenInclude(i => i.ModifierSelections)
            .FirstAsync(o => o.Id == id, ct);
        return PosMapper.MapOrder(order);
    }
}

public class CreateDirectSaleCommandHandler : IRequestHandler<CreateDirectSaleCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public CreateDirectSaleCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(CreateDirectSaleCommand req, CancellationToken ct)
    {
        await PosCashSessionGuard.EnsureOpenAsync(_db, req.BranchId, ct);

        if (req.Items.Count == 0)
            throw new InvalidOperationException("La venta directa no tiene items.");

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderCreationLock.AcquireAsync(_db, req.BranchId, ct);

        var number = await _db.Orders
            .Where(o => o.BranchId == req.BranchId)
            .MaxAsync(o => (int?)o.Number, ct) ?? 0;
        number++;

        var order = new Order
        {
            Id = Guid.NewGuid(),
            BranchId = req.BranchId,
            Number = number,
            Type = OrderType.Takeout,
            Status = OrderStatus.Confirmed,
            ConfirmedAt = DateTime.UtcNow,
            WaiterId = req.CashierId,
            CustomerName = req.CustomerName?.Trim(),
            Notes = req.Notes?.Trim(),
        };

        var itemMenuIds = req.Items.Select(i => i.MenuItemId).Distinct().ToList();
        var menuItems = await _db.MenuItems
            .Where(m => itemMenuIds.Contains(m.Id) && m.BranchId == req.BranchId && !m.IsDeleted)
            .Include(m => m.Station)
            .Include(m => m.TaxRate)
            .Include(m => m.ModifierGroups.Where(g => !g.IsDeleted && g.IsActive))
                .ThenInclude(g => g.Options.Where(o => !o.IsDeleted && o.IsActive))
            .ToListAsync(ct);
        await ComboModifierChoices.LoadAsync(_db, req.BranchId, menuItems, ct);
        var localNow = await PosPromotionCommandHelper.GetLocalNowAsync(_db, req.BranchId, ct);
        var activePromotions = await PosMapper.LoadActivePromotionsAsync(_db, req.BranchId, localNow, ct);

        decimal subtotal = 0, discountTotal = 0;
        decimal base15 = 0, base0 = 0, baseExempt = 0, iva15 = 0, ice = 0;
        foreach (var itemDto in req.Items)
        {
            var menuItem = menuItems.FirstOrDefault(m => m.Id == itemDto.MenuItemId)
                ?? throw new InvalidOperationException($"Item no encontrado: {itemDto.MenuItemId}");

            var modifierSelections = PosMapper.BuildModifierSelections(req.BranchId, itemDto, menuItem);
            var unitPrice = menuItem.Price + modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity);
            var promotion = PosMapper.ResolvePromotion(itemDto.PromotionId, menuItem, activePromotions);
            var pricing = PosMapper.CalcItemWithPromotion(unitPrice, itemDto.Quantity, itemDto.DiscountPct, menuItem.TaxRate?.Percentage, promotion,
                modifierUnitPriceDelta: modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity));
            subtotal += unitPrice * itemDto.Quantity;
            discountTotal += pricing.DiscountAmount;
            PosMapper.ClassifyTax(menuItem.TaxRate?.SriCode, pricing.TaxableBase, pricing.TaxAmount, ref base15, ref base0, ref baseExempt, ref iva15, ref ice);

            var orderItem = new OrderItem
            {
                Id = Guid.NewGuid(),
                BranchId = req.BranchId,
                MenuItemId = itemDto.MenuItemId,
                StationId = menuItem.StationId,
                Quantity = itemDto.Quantity,
                UnitPrice = unitPrice,
                DiscountPct = pricing.DiscountPct,
                DiscountAmount = pricing.DiscountAmount,
                PromotionId = promotion?.Id,
                PromotionName = promotion?.Name,
                TaxRateId = menuItem.TaxRateId,
                TaxAmount = pricing.TaxAmount,
                TotalPrice = pricing.TotalPrice,
                Notes = itemDto.Notes?.Trim(),
                IsTakeout = itemDto.IsTakeout,
                Status = OrderItemStatus.Pending,
            };

            foreach (var selection in modifierSelections)
                orderItem.ModifierSelections.Add(selection);

            order.Items.Add(orderItem);
        }

        order.Subtotal = subtotal;
        order.DiscountTotal = discountTotal;
        order.TaxableBase15 = base15;
        order.TaxableBase0 = base0;
        order.TaxableBaseExempt = baseExempt;
        order.Iva15 = iva15;
        order.Ice = ice;
        order.TaxAmount = iva15 + ice;
        order.Total = subtotal - discountTotal;

        _db.Orders.Add(order);
        await SecondUnitPromotionGroups.RecalculateAsync(_db, order, ct);
        await ComboPreparation.InitializeAsync(_db, req.BranchId, order.Items.ToList(), ct);
        await StockReservationService.ReserveOrderItemsAsync(_db, req.BranchId, order.Id, order.Items.ToList(), ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var created = await _db.Orders
            .Include(o => o.Table)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.Station)
            .Include(o => o.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .FirstAsync(o => o.Id == order.Id, ct);
        return PosMapper.MapOrder(created);
    }
}

public class UpdateOrderItemsCommandHandler : IRequestHandler<UpdateOrderItemsCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateOrderItemsCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(UpdateOrderItemsCommand req, CancellationToken ct)
    {
        if (req.IdempotencyKey == Guid.Empty)
            throw new InvalidOperationException("La clave de idempotencia del pedido no es válida.");

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderLock.AcquireAsync(_db, req.BranchId, req.OrderId, ct);

        var order = await _db.Orders
            .Include(o => o.Items)
            .Include(o => o.Payments)
            .FirstOrDefaultAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");

        if (req.IdempotencyKey is { } idempotencyKey &&
            idempotencyKey != Guid.Empty &&
            order.Items.Any(i => !i.IsDeleted && i.UpdateIdempotencyKey == idempotencyKey))
        {
            await transaction.CommitAsync(ct);
            return await LoadOrderAsync(order.Id, [], ct);
        }

        // Check under the same order lock as confirmation, before replacing or appending.
        // A replay already applied above remains successful even if the state changed.
        OrderUpdateState.ValidateExpectedDraft(order.Status, req.ExpectedIsDraft);

        await PosCashSessionGuard.EnsureOpenAsync(_db, req.BranchId, ct);

        var paidAmount = order.Payments.Where(p => !p.IsDeleted).Sum(p => p.OrderAmount);
        var isFullyPaid = order.PaidAt.HasValue || paidAmount >= order.Total - 0.01m;
        if (isFullyPaid)
            throw new InvalidOperationException("No se pueden agregar ítems a una orden que ya está pagada.");

        if (order.Status == OrderStatus.Draft)
        {
            // Draft: reemplazar todos los ítems existentes
            foreach (var item in order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled))
                item.IsDeleted = true;
        }
        else if (order.Status is not (OrderStatus.Confirmed or OrderStatus.InPreparation or OrderStatus.Ready or OrderStatus.Delivered))
        {
            throw new InvalidOperationException("No se pueden agregar ítems en el estado actual de la orden.");
        }

        var itemMenuIds = req.Items.Select(i => i.MenuItemId).Distinct().ToList();
        var menuItems = await _db.MenuItems
            .Where(m => itemMenuIds.Contains(m.Id) && m.BranchId == req.BranchId && !m.IsDeleted)
            .Include(m => m.Station)
            .Include(m => m.TaxRate)
            .Include(m => m.ModifierGroups.Where(g => !g.IsDeleted && g.IsActive))
                .ThenInclude(g => g.Options.Where(o => !o.IsDeleted && o.IsActive))
            .ToListAsync(ct);
        await ComboModifierChoices.LoadAsync(_db, req.BranchId, menuItems, ct);
        var localNow = await PosPromotionCommandHelper.GetLocalNowAsync(_db, req.BranchId, ct);
        var activePromotions = await PosMapper.LoadActivePromotionsAsync(_db, req.BranchId, localNow, ct);

        decimal addedSubtotal = 0, addedDiscount = 0;
        decimal addedBase15 = 0, addedBase0 = 0, addedBaseExempt = 0, addedIva15 = 0, addedIce = 0;
        var newItems = new List<OrderItem>();
        foreach (var itemDto in req.Items)
        {
            var menuItem = menuItems.FirstOrDefault(m => m.Id == itemDto.MenuItemId)
                ?? throw new InvalidOperationException($"Ítem no encontrado: {itemDto.MenuItemId}");

            var modifierSelections = PosMapper.BuildModifierSelections(req.BranchId, itemDto, menuItem);
            var unitPrice = menuItem.Price + modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity);
            var promotion = PosMapper.ResolvePromotion(itemDto.PromotionId, menuItem, activePromotions);
            var pricing = PosMapper.CalcItemWithPromotion(unitPrice, itemDto.Quantity, itemDto.DiscountPct, menuItem.TaxRate?.Percentage, promotion,
                modifierUnitPriceDelta: modifierSelections.Sum(s => s.UnitPriceDelta * s.Quantity));
            addedSubtotal += unitPrice * itemDto.Quantity;
            addedDiscount += pricing.DiscountAmount;
            PosMapper.ClassifyTax(menuItem.TaxRate?.SriCode, pricing.TaxableBase, pricing.TaxAmount, ref addedBase15, ref addedBase0, ref addedBaseExempt, ref addedIva15, ref addedIce);

            var newItem = new OrderItem
            {
                Id = Guid.NewGuid(),
                BranchId = req.BranchId,
                OrderId = order.Id,
                UpdateIdempotencyKey = req.IdempotencyKey,
                MenuItemId = itemDto.MenuItemId,
                StationId = menuItem.StationId,
                Quantity = itemDto.Quantity,
                UnitPrice = unitPrice,
                DiscountPct = pricing.DiscountPct,
                DiscountAmount = pricing.DiscountAmount,
                PromotionId = promotion?.Id,
                PromotionName = promotion?.Name,
                TaxRateId = menuItem.TaxRateId,
                TaxAmount = pricing.TaxAmount,
                TotalPrice = pricing.TotalPrice,
                Notes = itemDto.Notes?.Trim(),
                IsTakeout = itemDto.IsTakeout,
                Status = OrderItemStatus.Pending,
            };
            foreach (var selection in modifierSelections)
                newItem.ModifierSelections.Add(selection);
            _db.OrderItems.Add(newItem);
            newItems.Add(newItem);
        }

        await ComboPreparation.InitializeAsync(_db, req.BranchId, newItems, ct);
        if (order.Status == OrderStatus.Draft)
        {
            order.Subtotal = addedSubtotal;
            order.DiscountTotal = addedDiscount;
            order.TaxableBase15 = addedBase15;
            order.TaxableBase0 = addedBase0;
            order.TaxableBaseExempt = addedBaseExempt;
            order.Iva15 = addedIva15;
            order.Ice = addedIce;
            order.TaxAmount = addedIva15 + addedIce;
            order.Total = addedSubtotal - addedDiscount;
        }
        else
        {
            order.Subtotal += addedSubtotal;
            order.DiscountTotal += addedDiscount;
            order.TaxableBase15 += addedBase15;
            order.TaxableBase0 += addedBase0;
            order.TaxableBaseExempt += addedBaseExempt;
            order.Iva15 += addedIva15;
            order.Ice += addedIce;
            order.TaxAmount += addedIva15 + addedIce;
            order.Total += addedSubtotal - addedDiscount;

            await StockReservationService.ReserveOrderItemsAsync(_db, req.BranchId, order.Id, newItems, ct);
            if (newItems.Count > 0)
            {
                // Older whole-order deliveries may not have advanced individual dishes.
                if (order.Status == OrderStatus.Delivered)
                {
                    foreach (var served in order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled && !newItems.Contains(i)))
                        served.Status = OrderItemStatus.Ready;
                }
                // Keep previous dishes ready; only appended dishes return to preparation.
                KitchenOrderState.Recalculate(order);
                order.DeliveredAt = null;
            }
        }

        await _db.SaveChangesAsync(ct);
        await SecondUnitPromotionGroups.RecalculateAsync(_db, order, ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return await LoadOrderAsync(order.Id, newItems.Select(i => i.Id).ToList(), ct);
    }

    private async Task<OrderDto> LoadOrderAsync(Guid orderId, List<Guid> addedItemIds, CancellationToken ct)
    {
        var updated = await _db.Orders
            .AsNoTracking()
            .Include(o => o.Table)
            .Include(o => o.Payments.Where(p => !p.IsDeleted))
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.Station)
            .Include(o => o.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .AsSplitQuery()
            .FirstAsync(o => o.Id == orderId, ct);
        var result = PosMapper.MapOrder(updated);
        result.AddedItemIds = addedItemIds;
        return result;
    }
}

public class ConfirmOrderCommandHandler : IRequestHandler<ConfirmOrderCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public ConfirmOrderCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(ConfirmOrderCommand req, CancellationToken ct)
    {
        await PosCashSessionGuard.EnsureOpenAsync(_db, req.BranchId, ct);

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderLock.AcquireAsync(_db, req.BranchId, req.OrderId, ct);

        var order = await _db.Orders
            .Include(o => o.Table)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.Station)
            .Include(o => o.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .FirstOrDefaultAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");

        if (order.Status != OrderStatus.Draft)
            throw new InvalidOperationException("La orden ya fue confirmada.");

        var activeItems = order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled).ToList();
        if (activeItems.Count == 0)
            throw new InvalidOperationException("La orden no tiene ítems.");

        await ComboPreparation.ValidateStationsAsync(_db, req.BranchId, activeItems, ct);

        order.Status = OrderStatus.Confirmed;
        order.ConfirmedAt = DateTime.UtcNow;
        await StockReservationService.ReserveOrderItemsAsync(_db, req.BranchId, order.Id, activeItems, ct);
        await _db.SaveChangesAsync(ct);

        await transaction.CommitAsync(ct);

        return PosMapper.MapOrder(order);
    }
}

public class DeliverOrderCommandHandler : IRequestHandler<DeliverOrderCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public DeliverOrderCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(DeliverOrderCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderLock.AcquireAsync(_db, req.BranchId, req.OrderId, ct);
        var order = await _db.Orders
            .Include(o => o.Table)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.Station)
            .Include(o => o.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .FirstOrDefaultAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");

        if (order.Items.Any(i => i.Status != OrderItemStatus.Cancelled && i.PreparationTasks.Count > 0 && i.Status != OrderItemStatus.Ready))
            throw new InvalidOperationException("Todos los componentes del combo deben estar listos antes de entregar el pedido.");
        order.Status = OrderStatus.Delivered;
        order.DeliveredAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return PosMapper.MapOrder(order);
    }
}

public class CancelOrderCommandHandler : IRequestHandler<CancelOrderCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public CancelOrderCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(CancelOrderCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await PosOrderLock.AcquireAsync(_db, req.BranchId, req.OrderId, ct);

        var order = await _db.Orders
            .Include(o => o.Table)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.MenuItem)
            .Include(o => o.Items.Where(i => !i.IsDeleted)).ThenInclude(i => i.Station)
            .Include(o => o.Items.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .Include(o => o.Payments.Where(p => !p.IsDeleted))
            .FirstOrDefaultAsync(o => o.Id == req.OrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");

        if (order.Status == OrderStatus.Cancelled)
            throw new InvalidOperationException("La orden ya esta cancelada.");

        if (order.Payments.Any(p => !p.IsDeleted))
            throw new InvalidOperationException("No se puede cancelar una orden con pagos registrados.");

        var activeItems = order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled).ToList();
        if (activeItems.Any(i => i.Status != OrderItemStatus.Pending))
            throw new InvalidOperationException("Solo se puede cancelar toda la orden si ningun plato ha empezado a prepararse.");

        order.Status = OrderStatus.Cancelled;
        await StockReservationService.ReleaseOrderReservationsAsync(_db, req.BranchId, order.Id, ct);
        await _db.SaveChangesAsync(ct);

        await transaction.CommitAsync(ct);

        return PosMapper.MapOrder(order);
    }
}

public class CancelOrderItemCommandHandler : IRequestHandler<CancelOrderItemCommand, OrderDto>
{
    private readonly GrimorioDbContext _db;
    public CancelOrderItemCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderDto> Handle(CancelOrderItemCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        var orderId = await _db.OrderItems
            .Where(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted)
            .Select(i => (Guid?)i.OrderId)
            .FirstOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("Item de orden no encontrado.");
        await PosOrderLock.AcquireAsync(_db, req.BranchId, orderId, ct);

        var item = await _db.OrderItems
            .Include(i => i.Order)!.ThenInclude(o => o!.Payments.Where(p => !p.IsDeleted))
                .ThenInclude(p => p.Items)
            .Include(i => i.Order)!.ThenInclude(o => o!.Table)
            .Include(i => i.Order)!.ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
                .ThenInclude(oi => oi.TaxRate)
            .Include(i => i.Order)!.ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
                .ThenInclude(oi => oi.MenuItem)
            .Include(i => i.Order)!.ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
                .ThenInclude(oi => oi.Station)
            .Include(i => i.Order)!.ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
                .ThenInclude(oi => oi.ModifierSelections.Where(s => !s.IsDeleted))
            .Include(i => i.MenuItem)
            .Include(i => i.Station)
            .FirstOrDefaultAsync(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted, ct)
            ?? throw new InvalidOperationException("Item de orden no encontrado.");

        var order = item.Order ?? throw new InvalidOperationException("Orden no encontrada.");
        if (order.Status == OrderStatus.Cancelled)
            throw new InvalidOperationException("La orden ya esta cancelada.");

        if (item.Status == OrderItemStatus.Cancelled)
            throw new InvalidOperationException("El item ya esta cancelado.");

        if (item.Status != OrderItemStatus.Pending)
            throw new InvalidOperationException("Solo se puede cancelar un plato que aun no empezo a prepararse.");

        var payments = order.Payments.Where(p => !p.IsDeleted).ToList();
        if (payments.Any(p => p.Items.Count == 0 && p.DeliveryFee == 0))
            throw new InvalidOperationException("No se puede cancelar un item cuando existe un cobro sin detalle por item.");

        var paidQuantity = payments
            .SelectMany(p => p.Items.Where(pi => !pi.IsDeleted && pi.OrderItemId == item.Id))
            .Sum(pi => pi.Quantity);
        if (paidQuantity > 0)
            throw new InvalidOperationException("No se puede cancelar un item que ya fue cobrado.");

        var activeItemsBeforeCancel = order.Items
            .Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled)
            .ToList();
        if (activeItemsBeforeCancel.Count == 1 && payments.Count > 0)
            throw new InvalidOperationException("No se puede cancelar el ultimo item activo de una orden con pagos registrados.");

        item.Status = OrderItemStatus.Cancelled;
        foreach (var task in item.PreparationTasks) task.Status = OrderItemStatus.Cancelled;
        await StockReservationService.ReleaseOrderItemReservationsAsync(_db, req.BranchId, item.Id, ct);

        await SecondUnitPromotionGroups.RecalculateAsync(_db, order, ct);
        PosMapper.RecalculateOrderTotals(order);

        var activeItems = order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled).ToList();
        if (activeItems.Count == 0)
        {
            order.Status = OrderStatus.Cancelled;
        }
        else if (activeItems.Any(i => i.Status == OrderItemStatus.InPreparation))
        {
            order.Status = OrderStatus.InPreparation;
        }
        else if (activeItems.All(i => i.Status == OrderItemStatus.Ready))
        {
            order.Status = OrderStatus.Ready;
        }
        else
        {
            order.Status = OrderStatus.Confirmed;
        }

        var paidAmount = payments.Sum(p => p.OrderAmount);
        if (paidAmount > order.Total + 0.01m)
            throw new InvalidOperationException("No se puede cancelar el item porque los pagos registrados superarian el nuevo total de la orden.");

        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return PosMapper.MapOrder(order);
    }
}

public class UpdateOrderItemNotesCommandHandler : IRequestHandler<UpdateOrderItemNotesCommand, OrderItemDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateOrderItemNotesCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderItemDto> Handle(UpdateOrderItemNotesCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        var orderId = await _db.OrderItems
            .Where(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted)
            .Select(i => (Guid?)i.OrderId)
            .FirstOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("Item de orden no encontrado.");
        await PosOrderLock.AcquireAsync(_db, req.BranchId, orderId, ct);
        var item = await _db.OrderItems
            .Include(i => i.Order)
            .Include(i => i.MenuItem)
            .Include(i => i.Station)
            .Include(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .FirstOrDefaultAsync(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted, ct)
            ?? throw new InvalidOperationException("Item de orden no encontrado.");

        if (item.Order == null || item.Order.Status is OrderStatus.Cancelled or OrderStatus.Delivered)
            throw new InvalidOperationException("La orden ya no permite editar observaciones.");
        if (item.Status != OrderItemStatus.Pending)
            throw new InvalidOperationException("Solo se puede editar la observacion de un plato que aun no empezo a prepararse.");

        item.Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim();
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        return PosMapper.MapOrderItem(item);
    }
}

public class SetOrderItemStatusCommandHandler : IRequestHandler<SetOrderItemStatusCommand, OrderItemDto>
{
    private readonly GrimorioDbContext _db;
    public SetOrderItemStatusCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<OrderItemDto> Handle(SetOrderItemStatusCommand req, CancellationToken ct)
    {
        if (!Enum.TryParse<OrderItemStatus>(req.Status, out var status) || !Enum.IsDefined(status))
            throw new InvalidOperationException($"Estado no valido: {req.Status}");

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        var taskOrderId = await _db.OrderItemPreparationTasks
            .Where(t => t.Id == req.OrderItemId && t.BranchId == req.BranchId && !t.IsDeleted)
            .Select(t => (Guid?)t.OrderItem!.OrderId).FirstOrDefaultAsync(ct);
        if (taskOrderId.HasValue)
        {
            await PosOrderLock.AcquireAsync(_db, req.BranchId, taskOrderId.Value, ct);
            var comboOrder = await _db.Orders.Include(o => o.Items.Where(i => !i.IsDeleted))
                .FirstOrDefaultAsync(o => o.Id == taskOrderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
                ?? throw new InvalidOperationException("Orden no encontrada.");
            var parent = comboOrder.Items.FirstOrDefault(i => i.PreparationTasks.Any(t => t.Id == req.OrderItemId))
                ?? throw new InvalidOperationException("Componente no encontrado.");
            var task = parent.PreparationTasks.Single(t => t.Id == req.OrderItemId);
            var stateItem = new OrderItem { Status = task.Status, IsDeleted = task.IsDeleted || parent.IsDeleted };
            KitchenOrderState.Validate(comboOrder, stateItem, status);
            if (parent.Status == OrderItemStatus.Cancelled)
                throw new InvalidOperationException("El combo esta cancelado.");
            task.Status = status;
            ComboPreparation.RecalculateItem(parent);
            KitchenOrderState.Recalculate(comboOrder);
            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return ComboPreparation.MapTask(task, PosMapper.MapOrderItem(parent));
        }
        var orderId = await _db.OrderItems
            .Where(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted)
            .Select(i => (Guid?)i.OrderId)
            .FirstOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("Item de orden no encontrado.");
        await PosOrderLock.AcquireAsync(_db, req.BranchId, orderId, ct);

        var item = await _db.OrderItems
            .Include(i => i.MenuItem)
            .Include(i => i.Station)
            .Include(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .FirstOrDefaultAsync(i => i.Id == req.OrderItemId && i.BranchId == req.BranchId && !i.IsDeleted, ct)
            ?? throw new InvalidOperationException("Ítem de orden no encontrado.");

        var order = await _db.Orders
            .Include(o => o.Items.Where(i => !i.IsDeleted))
            .FirstOrDefaultAsync(o => o.Id == orderId && o.BranchId == req.BranchId && !o.IsDeleted, ct)
            ?? throw new InvalidOperationException("Orden no encontrada.");

        KitchenOrderState.Validate(order, item, status);
        if (item.PreparationTasks.Count > 0)
            throw new InvalidOperationException("Marca cada componente del combo desde su estacion.");
        item.Status = status;
        KitchenOrderState.Recalculate(order);

        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return PosMapper.MapOrderItem(item);
    }
}

// ── Mapper ────────────────────────────────────────────────────────────────────

public class ProcessAlexaKitchenCommandHandler
    : IRequestHandler<ProcessAlexaKitchenCommand, AlexaKitchenCommandResultDto>
{
    private static readonly string[] PreparationWords =
        ["preparando", "preparacion", "prepara", "preparar", "proceso", "haciendo"];

    private static readonly string[] ReadyWords =
        ["listo", "lista", "listos", "listas", "completo", "completado", "terminado", "terminada"];

    private static readonly string[] WholeOrderWords =
        ["todo", "toda", "todos", "todas", "pedido", "orden", "comanda"];

    private static readonly HashSet<string> StopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "en",
        "para", "por", "favor", "porfa", "item", "plato", "producto", "mesa",
        "pedido", "orden", "comanda", "toda", "todo", "todos", "todas"
    };

    private readonly GrimorioDbContext _db;

    public ProcessAlexaKitchenCommandHandler(GrimorioDbContext db) => _db = db;

    public async Task<AlexaKitchenCommandResultDto> Handle(
        ProcessAlexaKitchenCommand req,
        CancellationToken ct)
    {
        var rawText = NormalizeText(req.RawText ?? string.Empty);
        var actionText = NormalizeText(req.Action ?? rawText);
        var targetStatus = ResolveStatus(actionText);
        if (targetStatus == null)
            return Fail("No entendi si quieres marcar preparando o listo.");

        var tableCode = NormalizeText(req.TableCode ?? ExtractTableCode(rawText) ?? string.Empty);
        var orderNumber = req.OrderNumber ?? ExtractOrderNumber(rawText);
        if (string.IsNullOrWhiteSpace(tableCode) && orderNumber == null)
            return Fail("No escuche la mesa o el numero de pedido.");

        var items = await _db.OrderItems
            .Where(i =>
                i.BranchId == req.BranchId &&
                !i.IsDeleted &&
                i.Status != OrderItemStatus.Cancelled &&
                i.Status != OrderItemStatus.Ready)
            .Include(i => i.MenuItem)
            .Include(i => i.Station)
            .Include(i => i.Order).ThenInclude(o => o!.Table)
            .Include(i => i.Order).ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
            .Include(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .Where(i => i.Order != null &&
                i.Order.Status != OrderStatus.Cancelled &&
                i.Order.Status != OrderStatus.Delivered &&
                i.Order.Status != OrderStatus.Draft)
            .AsNoTrackingWithIdentityResolution()
            .AsSplitQuery()
            .ToListAsync(ct);

        var candidates = items
            .Where(i => i.PreparationTasks.Count == 0)
            .Where(i => MatchesTarget(i, tableCode, orderNumber))
            .Where(i => AlexaStationScope.Includes(i, req.StationNames))
            .Where(i => KitchenOrderState.CanAdvance(i.Status, targetStatus.Value))
            .ToList();

        var voiceTasks = await ComboPreparation.VoiceTasks(_db, req.BranchId).AsNoTrackingWithIdentityResolution().AsSplitQuery().ToListAsync(ct);
        candidates.AddRange(voiceTasks.Select(ComboPreparation.VoiceItem)
            .Where(i => MatchesTarget(i, tableCode, orderNumber) && AlexaStationScope.Includes(i, req.StationNames)
                && KitchenOrderState.CanAdvance(i.Status, targetStatus.Value)));

        if (candidates.Count == 0)
            return Fail(req.StationNames == null
                ? "No encontre esa mesa o pedido con platos pendientes."
                : "No encontre platos pendientes de esa mesa o pedido en las estaciones de esta skill.");

        var itemText = NormalizeText(req.ItemText ?? ExtractItemText(rawText));
        var isWholeOrder = req.AllItems ||
            WholeOrderWords.Any(w => Regex.IsMatch(itemText, $@"\b{Regex.Escape(w)}\b"));

        if (!isWholeOrder && string.IsNullOrWhiteSpace(itemText))
            return Fail("Dime que plato de la mesa quieres marcar, o di todo el pedido.");

        var match = isWholeOrder
            ? MatchResult.Found(candidates)
            : MatchItems(candidates, itemText);
        if (match.IsAmbiguous)
            return Fail(match.Message ?? "Hay varios platos parecidos. Dime cual exactamente.");

        var selected = match.Items;
        if (selected.Count == 0)
            return Fail("No encontre ese plato en la mesa o pedido.");

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        foreach (var orderId in selected.Select(i => i.OrderId).Distinct().OrderBy(id => id))
            await PosOrderLock.AcquireAsync(_db, req.BranchId, orderId, ct);

        // Reload after locking: matching by voice must not authorize a stale state.
        var selectedIds = selected.Select(i => i.Id).ToList();
        selected = await _db.OrderItems
            .Where(i => selectedIds.Contains(i.Id) && i.BranchId == req.BranchId && !i.IsDeleted)
            .Include(i => i.MenuItem)
            .Include(i => i.Station)
            .Include(i => i.Order).ThenInclude(o => o!.Table)
            .Include(i => i.Order).ThenInclude(o => o!.Items.Where(oi => !oi.IsDeleted))
            .Include(i => i.ModifierSelections.Where(s => !s.IsDeleted))
            .ToListAsync(ct);
        var selectedTasks = await ComboPreparation.VoiceTasks(_db, req.BranchId)
            .Where(t => selectedIds.Contains(t.Id)).AsSplitQuery().ToListAsync(ct);
        selected = selected.Concat(selectedTasks.Select(ComboPreparation.VoiceItem)).ToList();
        if (selected.Count != selectedIds.Count || selected.Any(i =>
            i.Order == null || !AlexaStationScope.Includes(i, req.StationNames)))
            return Fail("El pedido cambio mientras se procesaba la solicitud. Intenta nuevamente.");
        try
        {
            foreach (var item in selected)
                KitchenOrderState.Validate(item.Order!, item, targetStatus.Value);
        }
        catch (InvalidOperationException ex)
        {
            return Fail(ex.Message);
        }

        foreach (var item in selected)
            item.Status = targetStatus.Value;
        foreach (var task in selectedTasks)
        {
            task.Status = targetStatus.Value;
            ComboPreparation.RecalculateItem(task.OrderItem!);
        }

        foreach (var order in selected.Select(i => i.Order!).DistinctBy(o => o.Id))
            KitchenOrderState.Recalculate(order);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var itemDtos = selected.Select(PosMapper.MapOrderItem).ToList();
        var label = BuildSuccessLabel(selected);
        var statusLabel = targetStatus == OrderItemStatus.InPreparation
            ? "en preparacion"
            : "listo";

        return new AlexaKitchenCommandResultDto
        {
            Success = true,
            Status = targetStatus.ToString(),
            UpdatedCount = selected.Count,
            Items = itemDtos,
            Message = $"Oido chef, {label} {statusLabel}.",
        };
    }

    private static AlexaKitchenCommandResultDto Fail(string message) => new()
    {
        Success = false,
        Message = message,
    };

    private static OrderItemStatus? ResolveStatus(string text)
    {
        if (PreparationWords.Any(text.Contains)) return OrderItemStatus.InPreparation;
        if (ReadyWords.Any(text.Contains)) return OrderItemStatus.Ready;
        return null;
    }

    private static bool MatchesTarget(OrderItem item, string tableCode, int? orderNumber)
    {
        var tableMatches = !string.IsNullOrWhiteSpace(tableCode) &&
            MatchesTable(NormalizeText(item.Order?.Table?.Code ?? string.Empty), tableCode);
        var orderMatches = orderNumber.HasValue && item.Order?.Number == orderNumber.Value;
        return tableMatches || orderMatches;
    }

    private static bool MatchesTable(string orderTable, string spokenTable)
    {
        if (orderTable == spokenTable) return true;
        if (orderTable == $"mesa {spokenTable}" || orderTable == $"m {spokenTable}") return true;

        var orderDigits = Regex.Match(orderTable, @"\d+").Value;
        var spokenDigits = Regex.Match(spokenTable, @"\d+").Value;
        return !string.IsNullOrWhiteSpace(orderDigits) &&
            !string.IsNullOrWhiteSpace(spokenDigits) &&
            orderDigits == spokenDigits;
    }

    private static MatchResult MatchItems(List<OrderItem> candidates, string itemText)
    {
        var spokenTokens = Tokens(itemText);
        if (spokenTokens.Count == 0) return MatchResult.NotFound();

        var scored = candidates
            .Select(item => new { Item = item, Score = ScoreItem(item, itemText, spokenTokens) })
            .Where(x => x.Score >= 1.5)
            .OrderByDescending(x => x.Score)
            .ToList();

        if (scored.Count == 0) return MatchResult.NotFound();
        if (scored.Count > 1 && scored[0].Score - scored[1].Score < 0.75)
        {
            var options = scored
                .Take(3)
                .Select(x => x.Item.MenuItem?.Name)
                .Where(name => !string.IsNullOrWhiteSpace(name))
                .Distinct()
                .ToList();
            var message = options.Count > 0
                ? $"Hay varios platos parecidos: {string.Join(", ", options)}. Dime cual exactamente."
                : "Hay varios platos parecidos. Dime cual exactamente.";
            return MatchResult.Ambiguous(message);
        }

        return MatchResult.Found([scored[0].Item]);
    }

    private sealed record MatchResult(
        IReadOnlyList<OrderItem> Items,
        bool IsAmbiguous,
        string? Message)
    {
        public static MatchResult Found(IReadOnlyList<OrderItem> items) => new(items, false, null);
        public static MatchResult NotFound() => new([], false, null);
        public static MatchResult Ambiguous(string message) => new([], true, message);
    }

    private static double ScoreItem(OrderItem item, string spokenText, List<string> spokenTokens)
    {
        var itemName = NormalizeText(item.MenuItem?.Name ?? string.Empty);
        var modifierNames = NormalizeText(string.Join(" ",
            item.ModifierSelections
                .Where(s => !s.IsDeleted)
                .Select(s => s.OptionName)
                .Where(name => !string.IsNullOrWhiteSpace(name))));
        var searchable = $"{itemName} {modifierNames}".Trim();
        var itemTokens = Tokens(searchable);
        var score = 0.0;

        if (itemName == spokenText) score += 8;
        if (searchable.Contains(spokenText) || spokenText.Contains(itemName)) score += 5;

        foreach (var token in spokenTokens)
        {
            if (itemTokens.Contains(token)) score += 2;
            else if (searchable.Contains(token)) score += 1;
        }

        if (itemTokens.Count > 0)
        {
            var matched = spokenTokens.Count(itemTokens.Contains);
            score += (double)matched / itemTokens.Count;
        }

        return score;
    }


    private static string BuildSuccessLabel(IReadOnlyList<OrderItem> items)
    {
        if (items.Count > 1)
        {
            var table = items.First().Order?.Table?.Code;
            return !string.IsNullOrWhiteSpace(table)
                ? $"pedido {FormatTableLabel(table)}"
                : $"pedido #{items.First().Order?.Number}";
        }

        return items[0].MenuItem?.Name ?? "plato";
    }

    private static string FormatTableLabel(string tableCode)
    {
        var normalized = NormalizeText(tableCode);
        if (normalized.StartsWith("mesa ")) return tableCode.Trim();
        if (Regex.IsMatch(normalized, @"^\d+$")) return $"mesa {tableCode.Trim()}";
        return tableCode.Trim();
    }

    private static string? ExtractTableCode(string text)
    {
        var match = Regex.Match(text, @"\bmesas?\s*([a-z0-9]+)\b");
        return match.Success ? match.Groups[1].Value : null;
    }

    private static int? ExtractOrderNumber(string text)
    {
        var match = Regex.Match(text, @"\b(?:pedido|orden|comanda)\s*(\d+)\b");
        return match.Success && int.TryParse(match.Groups[1].Value, out var value)
            ? value
            : null;
    }

    private static string ExtractItemText(string text)
    {
        var cleaned = Regex.Replace(text, @"\bmesas?\s*[a-z0-9]+\b", " ");
        cleaned = Regex.Replace(cleaned, @"\b(?:pedido|orden|comanda)\s*\d+\b", " ");

        return string.Join(' ', cleaned
            .Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(word =>
                !StopWords.Contains(word) &&
                !PreparationWords.Contains(word) &&
                !ReadyWords.Contains(word)));
    }

    private static List<string> Tokens(string text) =>
        NormalizeText(text)
            .Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(word => word.Length > 1 && !StopWords.Contains(word))
            .SelectMany(TokenVariants)
            .Distinct()
            .ToList();

    private static IEnumerable<string> TokenVariants(string token)
    {
        yield return token;

        if (token.Length > 4 && token.EndsWith("es"))
            yield return token[..^2];

        if (token.Length > 3 && token.EndsWith("s"))
            yield return token[..^1];
    }

    private static string NormalizeText(string value)
    {
        var normalized = NormalizeNumbers(value)
            .ToLowerInvariant()
            .Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(normalized.Length);

        foreach (var c in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(c);
            if (category != UnicodeCategory.NonSpacingMark)
                builder.Append(c);
        }

        return Regex.Replace(
                Regex.Replace(builder.ToString().Normalize(NormalizationForm.FormC), @"[^a-z0-9\s]", " "),
                @"\s+",
                " ")
            .Trim();
    }

    private static string NormalizeNumbers(string text)
    {
        var map = new Dictionary<string, string>
        {
            ["cero"] = "0",
            ["uno"] = "1",
            ["dos"] = "2",
            ["tres"] = "3",
            ["cuatro"] = "4",
            ["cinco"] = "5",
            ["seis"] = "6",
            ["siete"] = "7",
            ["ocho"] = "8",
            ["nueve"] = "9",
            ["diez"] = "10",
            ["once"] = "11",
            ["doce"] = "12",
            ["trece"] = "13",
            ["catorce"] = "14",
            ["quince"] = "15",
            ["dieciseis"] = "16",
            ["diecisiete"] = "17",
            ["dieciocho"] = "18",
            ["diecinueve"] = "19",
            ["veinte"] = "20",
            ["veintiuno"] = "21",
            ["veintidos"] = "22",
            ["veintitres"] = "23",
            ["veinticuatro"] = "24",
            ["veinticinco"] = "25",
            ["veintiseis"] = "26",
            ["veintisiete"] = "27",
            ["veintiocho"] = "28",
            ["veintinueve"] = "29",
            ["treinta"] = "30",
        };

        var result = text.ToLowerInvariant();
        foreach (var (word, digit) in map)
            result = Regex.Replace(result, $@"\b{word}\b", digit);

        return Regex.Replace(result, @"\bveinti\s+(\d)\b", "2$1");
    }
}

internal static class PosPromotionCommandHelper
{
    public static async Task ApplyPromotionDataAsync(
        GrimorioDbContext db,
        Promotion entity,
        UpsertPromotionDto dto,
        Guid branchId,
        CancellationToken ct)
    {
        if (!Enum.TryParse<PromotionType>(dto.Type, out var type) || !Enum.IsDefined(type))
            throw new InvalidOperationException($"Tipo de promocion no valido: {dto.Type}");
        if (!Enum.TryParse<PromotionPaymentPolicy>(dto.PaymentPolicy, out var paymentPolicy) || !Enum.IsDefined(paymentPolicy))
            throw new InvalidOperationException($"Politica de pago de promocion no valida: {dto.PaymentPolicy}");

        var menuItemIds = dto.MenuItemIds.Distinct().ToList();
        var menuCategoryIds = dto.MenuCategoryIds.Distinct().ToList();

        var validMenuItemIds = await db.MenuItems
            .Where(x => x.BranchId == branchId && menuItemIds.Contains(x.Id) && !x.IsDeleted)
            .Select(x => x.Id)
            .ToListAsync(ct);
        var validMenuCategoryIds = await db.MenuCategories
            .Where(x => x.BranchId == branchId && menuCategoryIds.Contains(x.Id) && !x.IsDeleted)
            .Select(x => x.Id)
            .ToListAsync(ct);

        if (validMenuItemIds.Count != menuItemIds.Count)
            throw new InvalidOperationException("Uno o mas items de menu no existen en esta sucursal.");
        if (validMenuCategoryIds.Count != menuCategoryIds.Count)
            throw new InvalidOperationException("Una o mas categorias de menu no existen en esta sucursal.");

        entity.Name = dto.Name.Trim();
        entity.Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim();
        entity.Type = type;
        entity.IsActive = dto.IsActive;
        entity.StartsOn = dto.StartsOn;
        entity.EndsOn = dto.EndsOn;
        entity.StartsAt = dto.StartsAt;
        entity.EndsAt = dto.EndsAt;
        entity.DaysOfWeekMask = dto.DaysOfWeekMask;
        entity.DiscountPercent = dto.DiscountPercent;
        entity.DiscountAmount = dto.DiscountAmount;
        entity.FixedPrice = dto.FixedPrice;
        entity.PaymentPolicy = paymentPolicy;
        entity.CardPrice = dto.CardPrice;
        entity.CardDiscountPercent = dto.CardDiscountPercent;
        entity.BuyQuantity = dto.BuyQuantity;
        entity.PayQuantity = dto.PayQuantity;
        entity.Priority = dto.Priority;

        ReconcileMenuItems(db, entity, validMenuItemIds, branchId);
        ReconcileMenuCategories(db, entity, validMenuCategoryIds, branchId);

        PromotionEngine.Validate(entity);
    }

    private static void ReconcileMenuItems(
        GrimorioDbContext db,
        Promotion entity,
        IReadOnlyCollection<Guid> requestedIds,
        Guid branchId)
    {
        var requestedIdSet = requestedIds.ToHashSet();

        foreach (var group in entity.MenuItems.GroupBy(x => x.MenuItemId))
        {
            var shouldBeActive = requestedIdSet.Contains(group.Key);
            var survivor = group.FirstOrDefault(x => !x.IsDeleted) ?? group.First();

            foreach (var target in group)
                SetDeleted(target, !shouldBeActive || target != survivor);

            requestedIdSet.Remove(group.Key);
        }

        foreach (var menuItemId in requestedIdSet)
        {
            var association = new PromotionMenuItem
            {
                Id = Guid.NewGuid(),
                BranchId = branchId,
                PromotionId = entity.Id,
                MenuItemId = menuItemId,
            };
            entity.MenuItems.Add(association);
            db.PromotionMenuItems.Add(association);
        }
    }

    private static void ReconcileMenuCategories(
        GrimorioDbContext db,
        Promotion entity,
        IReadOnlyCollection<Guid> requestedIds,
        Guid branchId)
    {
        var requestedIdSet = requestedIds.ToHashSet();

        foreach (var group in entity.MenuCategories.GroupBy(x => x.MenuCategoryId))
        {
            var shouldBeActive = requestedIdSet.Contains(group.Key);
            var survivor = group.FirstOrDefault(x => !x.IsDeleted) ?? group.First();

            foreach (var target in group)
                SetDeleted(target, !shouldBeActive || target != survivor);

            requestedIdSet.Remove(group.Key);
        }

        foreach (var menuCategoryId in requestedIdSet)
        {
            var association = new PromotionMenuCategory
            {
                Id = Guid.NewGuid(),
                BranchId = branchId,
                PromotionId = entity.Id,
                MenuCategoryId = menuCategoryId,
            };
            entity.MenuCategories.Add(association);
            db.PromotionMenuCategories.Add(association);
        }
    }

    private static void SetDeleted(Grimorio.SharedKernel.BaseEntity entity, bool isDeleted)
    {
        entity.IsDeleted = isDeleted;
        if (!isDeleted)
        {
            entity.DeletedAt = null;
            entity.DeletedBy = null;
        }
    }

    public static async Task<DateTime> GetLocalNowAsync(GrimorioDbContext db, Guid branchId, CancellationToken ct)
    {
        var timeZoneId = await db.Branches
            .Where(x => x.Id == branchId && !x.IsDeleted)
            .Select(x => x.TimeZoneId)
            .FirstOrDefaultAsync(ct);

        return BranchTimeZone.FromUtc(DateTime.UtcNow, timeZoneId);
    }
}

internal static class PosMapper
{
    // El precio ingresado en menú es precio final al público (incluye IVA).
    // Este método extrae la base imponible y el IVA del precio inclusivo.
    public static (decimal discountAmount, decimal taxableBase, decimal taxAmount, decimal totalPrice) CalcItem(
        decimal unitPrice, int quantity, decimal discountPct, decimal? taxPct)
    {
        var gross = unitPrice * quantity;
        var discountAmount = Math.Round(gross * (discountPct / 100m), 2);
        return CalcItemFromDiscountAmount(unitPrice, quantity, discountAmount, taxPct);
    }

    public static PosItemPricing CalcItemWithPromotion(
        decimal unitPrice,
        int quantity,
        decimal discountPct,
        decimal? taxPct,
        Promotion? promotion,
        bool useCardPrice = false,
        decimal modifierUnitPriceDelta = 0m)
    {
        var promoCalculation = promotion == null
            ? null
            : PromotionEngine.Calculate(promotion, unitPrice, quantity, useCardPrice, modifierUnitPriceDelta);
        var effectiveDiscountPct = promoCalculation?.DiscountPct ?? discountPct;
        var discountAmount = promoCalculation?.DiscountAmount ?? Math.Round(unitPrice * quantity * (discountPct / 100m), 2);
        var (_, taxableBase, taxAmount, totalPrice) = CalcItemFromDiscountAmount(unitPrice, quantity, discountAmount, taxPct);

        return new PosItemPricing(
            Math.Clamp(effectiveDiscountPct, 0m, 100m),
            discountAmount,
            taxableBase,
            taxAmount,
            totalPrice);
    }

    public static (decimal discountAmount, decimal taxableBase, decimal taxAmount, decimal totalPrice) CalcItemFromDiscountAmount(
        decimal unitPrice, int quantity, decimal discountAmount, decimal? taxPct)
    {
        var gross = unitPrice * quantity;
        discountAmount = Math.Clamp(Math.Round(discountAmount, 2), 0m, gross);
        var netInclusive = gross - discountAmount;
        decimal taxableBase, taxAmount;
        if (taxPct.HasValue && taxPct.Value > 0)
        {
            taxableBase = Math.Round(netInclusive / (1m + taxPct.Value / 100m), 2);
            taxAmount = Math.Round(netInclusive - taxableBase, 2);
        }
        else
        {
            taxableBase = netInclusive;
            taxAmount = 0m;
        }
        return (discountAmount, taxableBase, taxAmount, netInclusive);
    }

    public static async Task<List<Promotion>> LoadActivePromotionsAsync(
        GrimorioDbContext db,
        Guid branchId,
        DateTime localNow,
        CancellationToken ct)
    {
        var promotions = await db.Promotions
            .Where(x => x.BranchId == branchId && !x.IsDeleted && x.IsActive)
            .Include(x => x.MenuItems.Where(i => !i.IsDeleted))
            .Include(x => x.MenuCategories.Where(c => !c.IsDeleted))
            .ToListAsync(ct);

        return promotions
            .Where(x => PromotionEngine.IsCurrentlyActive(x, localNow))
            .OrderByDescending(x => x.Priority)
            .ThenBy(x => x.Name)
            .ToList();
    }

    public static Promotion? ResolvePromotion(
        Guid? promotionId,
        Grimorio.Domain.Entities.Menu.MenuItem menuItem,
        IReadOnlyList<Promotion> activePromotions)
    {
        if (menuItem.SaleVisibility == Grimorio.Domain.Entities.Menu.MenuItemSaleVisibility.RewardsOnly)
            throw new InvalidOperationException("Este producto pertenece al catalogo privado de recompensas.");
        if (menuItem.SaleVisibility == Grimorio.Domain.Entities.Menu.MenuItemSaleVisibility.ComponentsOnly)
            throw new InvalidOperationException($"{menuItem.Name} solo puede venderse dentro de un combo.");
        if (!promotionId.HasValue)
        {
            if (menuItem.SaleVisibility == Grimorio.Domain.Entities.Menu.MenuItemSaleVisibility.PromotionsOnly)
                throw new InvalidOperationException($"{menuItem.Name} solo puede venderse mediante una promocion activa.");

            return null;
        }

        var promotion = activePromotions.FirstOrDefault(x => x.Id == promotionId.Value)
            ?? throw new InvalidOperationException("La promocion seleccionada ya no esta activa.");

        if (!PromotionEngine.AppliesTo(promotion, menuItem))
            throw new InvalidOperationException($"La promocion {promotion.Name} no aplica para {menuItem.Name}.");

        return promotion;
    }

    public static void ClassifyTax(string? sriCode, decimal taxableBase, decimal taxAmt,
        ref decimal base15, ref decimal base0, ref decimal baseExempt, ref decimal iva15, ref decimal ice)
    {
        if (sriCode is "2" or "4" or "8" or "10")
        {
            base15 += taxableBase;
            iva15 += taxAmt;
        }
        else if (sriCode == "0")
        {
            base0 += taxableBase;
        }
        else
        {
            baseExempt += taxableBase;
        }
    }

    public static WorkStationDto MapWorkStation(WorkStation e) => new()
    {
        Id = e.Id,
        Name = e.Name,
        Type = e.Type.ToString(),
        IsActive = e.IsActive,
    };

    public static void RecalculateOrderTotals(Order order)
    {
        decimal subtotal = 0, discountTotal = 0;
        decimal base15 = 0, base0 = 0, baseExempt = 0, iva15 = 0, ice = 0;

        foreach (var item in order.Items.Where(i => !i.IsDeleted && i.Status != OrderItemStatus.Cancelled))
        {
            var (discountAmt, taxableBase, taxAmt, _) = CalcItemFromDiscountAmount(
                item.UnitPrice,
                item.Quantity,
                item.DiscountAmount,
                item.TaxRate?.Percentage);

            subtotal += item.UnitPrice * item.Quantity;
            discountTotal += discountAmt;
            ClassifyTax(item.TaxRate?.SriCode, taxableBase, taxAmt, ref base15, ref base0, ref baseExempt, ref iva15, ref ice);
        }

        if (order.DeliveryFee > 0)
        {
            subtotal += order.DeliveryFee;
            var deliveryBase = Math.Round(order.DeliveryFee / (1 + order.DeliveryTaxPercentage / 100), 2);
            ClassifyTax(order.DeliveryTaxSriCode, deliveryBase, order.DeliveryFee - deliveryBase,
                ref base15, ref base0, ref baseExempt, ref iva15, ref ice);
        }
        order.Subtotal = subtotal;
        order.DiscountTotal = discountTotal;
        order.TaxableBase15 = base15;
        order.TaxableBase0 = base0;
        order.TaxableBaseExempt = baseExempt;
        order.Iva15 = iva15;
        order.Ice = ice;
        order.TaxAmount = iva15 + ice;
        order.Total = subtotal - discountTotal;
    }

    public static List<OrderItemModifierSelection> BuildModifierSelections(
        Guid branchId,
        CreateOrderItemDto itemDto,
        Grimorio.Domain.Entities.Menu.MenuItem menuItem,
        IReadOnlySet<Guid>? pendingGroups = null)
    {
        if (menuItem.IsCombo) return ComboModifierChoices.BuildSelections(menuItem, itemDto.ModifierSelections);
        var groups = menuItem.ModifierGroups
            .Where(g => !g.IsDeleted && g.IsActive)
            .ToList();
        if (groups.Count == 0)
        {
            if (itemDto.ModifierSelections.Count > 0)
                throw new InvalidOperationException($"{menuItem.Name} no tiene modificadores configurados.");
            return [];
        }

        var optionLookup = groups
            .SelectMany(g => g.Options
                .Where(o => !o.IsDeleted && o.IsActive)
                .Select(o => new { Group = g, Option = o }))
            .ToDictionary(x => x.Option.Id, x => x);

        var selectionsByGroup = new Dictionary<Guid, List<OrderItemModifierSelection>>();
        foreach (var selectionDto in itemDto.ModifierSelections)
        {
            if (selectionDto.Quantity <= 0)
                throw new InvalidOperationException("La cantidad del modificador debe ser mayor a cero.");
            if (!optionLookup.TryGetValue(selectionDto.ModifierOptionId, out var match))
                throw new InvalidOperationException($"Opción de modificador no válida para {menuItem.Name}.");

            if (!match.Group.AllowDuplicates && selectionDto.Quantity > 1)
                throw new InvalidOperationException($"El grupo {match.Group.Name} no permite repetir opciones.");

            if (match.Option.ArticleId.HasValue && (!match.Option.UnitId.HasValue || match.Option.Quantity <= 0))
                throw new InvalidOperationException($"La opción {match.Option.Name} no tiene inventario configurado correctamente.");

            var selection = new OrderItemModifierSelection
            {
                Id = Guid.NewGuid(),
                BranchId = branchId,
                ModifierGroupId = match.Group.Id,
                ModifierOptionId = match.Option.Id,
                GroupName = match.Group.Name,
                OptionName = match.Option.Name,
                Quantity = selectionDto.Quantity,
                UnitPriceDelta = match.Option.PriceDelta,
                ArticleId = match.Option.ArticleId,
                UnitId = match.Option.UnitId,
                InventoryQuantity = match.Option.Quantity,
                AdditionalIngredientsJson = match.Option.AdditionalIngredientsJson,
            };

            if (!selectionsByGroup.TryGetValue(match.Group.Id, out var list))
            {
                list = [];
                selectionsByGroup[match.Group.Id] = list;
            }
            list.Add(selection);
        }

        foreach (var group in groups)
        {
            selectionsByGroup.TryGetValue(group.Id, out var selections);
            var selectedCount = selections?.Sum(s => s.Quantity) ?? 0;
            var minSelections = group.IsRequired && group.MinSelections == 0 ? 1 : group.MinSelections;

            if (selectedCount < minSelections && pendingGroups?.Contains(group.Id) != true)
                throw new InvalidOperationException($"Debes seleccionar al menos {minSelections} opción(es) en {group.Name}.");
            if (selectedCount > group.MaxSelections)
                throw new InvalidOperationException($"Solo puedes seleccionar hasta {group.MaxSelections} opción(es) en {group.Name}.");
            if (!group.AllowDuplicates && selections != null)
            {
                var duplicated = selections
                    .GroupBy(s => s.ModifierOptionId)
                    .Any(g => g.Count() > 1 || g.Sum(s => s.Quantity) > 1);
                if (duplicated)
                    throw new InvalidOperationException($"El grupo {group.Name} no permite opciones repetidas.");
            }
        }

        foreach (var group in groups.Where(g => g.QuantitySourceGroupId.HasValue))
        {
            if (!selectionsByGroup.TryGetValue(group.Id, out var dependent)) continue;
            if (!selectionsByGroup.TryGetValue(group.QuantitySourceGroupId!.Value, out var sources) || sources.Count != 1 || sources[0].Quantity != 1)
                throw new InvalidOperationException($"Selecciona primero el tamano que determina la cantidad de {group.Name}.");
            var rule = group.QuantityRules.SingleOrDefault(r => r.SourceOptionId == sources[0].ModifierOptionId)
                ?? throw new InvalidOperationException($"No existe una cantidad de {group.Name} configurada para el tamano seleccionado.");
            if (rule.Quantity <= 0) throw new InvalidOperationException("La cantidad dependiente debe ser mayor a cero.");
            foreach (var selection in dependent)
            {
                if (!selection.ArticleId.HasValue || !selection.UnitId.HasValue)
                    throw new InvalidOperationException($"Configura el articulo y unidad de {selection.OptionName}.");
                selection.InventoryQuantity = rule.Quantity;
            }
        }
        return selectionsByGroup.Values.SelectMany(x => x).ToList();
    }

    public static OrderDto MapOrder(Order o)
    {
        var paidAmount = o.Payments.Where(p => !p.IsDeleted).Sum(p => p.OrderAmount);
        return new OrderDto
        {
            Id = o.Id,
            Number = o.Number,
            Type = o.Type.ToString(),
            Status = o.Status.ToString(),
            TableId = o.TableId,
            TableCode = o.Table?.Code,
            CustomerName = o.CustomerName,
            DeliveryAddress = o.DeliveryAddress,
            DeliveryFee = o.DeliveryFee,
            DeliveryTaxPercentage = o.DeliveryTaxPercentage,
            Notes = o.Notes,
            Subtotal = o.Subtotal,
            DiscountTotal = o.DiscountTotal,
            TaxableBase15 = o.TaxableBase15,
            TaxableBase0 = o.TaxableBase0,
            TaxableBaseExempt = o.TaxableBaseExempt,
            Iva15 = o.Iva15,
            Ice = o.Ice,
            TaxAmount = o.TaxAmount,
            Total = o.Total,
            PaidAmount = paidAmount,
            PendingPaymentTotal = Math.Max(0, o.Total - paidAmount),
            CreatedAt = o.CreatedAt,
            ConfirmedAt = o.ConfirmedAt,
            DeliveredAt = o.DeliveredAt,
            PaidAt = o.PaidAt,
            TotalItems = o.Items.Count(i => !i.IsDeleted),
            Items = o.Items.Where(i => !i.IsDeleted).Select(MapOrderItem).ToList(),
        };
    }

    public static OrderItemDto MapOrderItem(OrderItem i)
    {
        var dto = new OrderItemDto
    {
        CreatedAt = i.CreatedAt,
        Id = i.Id,
        OrderId = i.OrderId,
        MenuItemId = i.MenuItemId,
        ItemName = MenuItemNames.Format(i.MenuItem?.Name, i.MenuItem?.GeneralName),
        ItemCode = i.MenuItem?.InternalCode,
        CorrectionReason = i.Correction?.Reason,
        CorrectionDisposition = i.Correction?.Disposition,
        ReplacementItemId = i.Correction?.ReplacementItemId,
        StationId = i.StationId,
        StationName = i.Station?.Name,
        Quantity = i.Quantity,
        UnitPrice = i.UnitPrice,
        DiscountPct = i.DiscountPct,
        DiscountAmount = i.DiscountAmount,
        PromotionGroupId = i.PromotionGroupId,
        PromotionCashDiscountAmount = i.PromotionCashDiscountAmount,
        PromotionCardDiscountAmount = i.PromotionCardDiscountAmount,
        PromotionId = i.PromotionId,
        PromotionName = i.PromotionName,
        TaxRateId = i.TaxRateId,
        TaxRateName = i.TaxRate?.Name,
        TaxRatePercentage = i.TaxRate?.Percentage,
        TaxAmount = i.TaxAmount,
        TotalPrice = i.TotalPrice,
        Notes = i.Notes,
        IsTakeout = i.IsTakeout,
        Status = i.Status.ToString(),
        ModifierSelections = i.ModifierSelections
            .Where(s => !s.IsDeleted)
            .Select(s => new ModifierSelectionDto
            {
                ModifierGroupId = s.ModifierGroupId,
                ModifierOptionId = s.ModifierOptionId,
                GroupName = s.GroupName,
                OptionName = s.OptionName,
                Quantity = s.Quantity,
                UnitPriceDelta = s.UnitPriceDelta,
                TotalPriceDelta = s.UnitPriceDelta * s.Quantity,
            }).ToList(),
        };
        dto.PreparationTasks = i.PreparationTasks.Where(x => !x.IsDeleted)
            .Select(x => ComboPreparation.MapTask(x, dto)).ToList();
        return dto;
    }
}

internal sealed record PosItemPricing(
    decimal DiscountPct,
    decimal DiscountAmount,
    decimal TaxableBase,
    decimal TaxAmount,
    decimal TotalPrice);
