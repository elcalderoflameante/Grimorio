using Grimorio.API.Hubs;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Branches.Queries;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Application.Features.POS.Queries;
using Grimorio.Infrastructure.Services;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace Grimorio.API.Controllers;

[ApiController]
[Route("api/pos")]
[Authorize]
public class PosController : ControllerBase
{
    private readonly IMediator _mediator;
    private readonly IHubContext<KitchenHub> _kitchenHub;

    public PosController(IMediator mediator, IHubContext<KitchenHub> kitchenHub)
    {
        _mediator = mediator;
        _kitchenHub = kitchenHub;
    }

    // ── Estaciones ──────────────────────────────────────────────────────────

    [Authorize(Policy = "POS.Stations.View")]
    [HttpGet("estaciones")]
    public async Task<IActionResult> GetStations()
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetWorkStationsQuery { BranchId = branchId });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Stations.Manage")]
    [HttpPost("estaciones")]
    public async Task<IActionResult> CreateStation([FromBody] CreateWorkStationDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new CreateWorkStationCommand
        {
            BranchId = branchId,
            Name = dto.Name,
            Type = dto.Type,
        });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Stations.Manage")]
    [HttpPut("estaciones/{id:guid}")]
    public async Task<IActionResult> UpdateStation(Guid id, [FromBody] UpdateWorkStationDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpdateWorkStationCommand
        {
            Id = id,
            BranchId = branchId,
            Name = dto.Name,
            Type = dto.Type,
            IsActive = dto.IsActive,
        });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Stations.Manage")]
    [HttpDelete("estaciones/{id:guid}")]
    public async Task<IActionResult> DeleteStation(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        await _mediator.Send(new DeleteWorkStationCommand { Id = id, BranchId = branchId });
        return Ok(new { message = "Estación eliminada." });
    }

    // ── Promociones ────────────────────────────────────────────────────────

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("promociones")]
    public async Task<IActionResult> GetPromotions([FromQuery] bool activeOnly = false)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetPromotionsQuery { BranchId = branchId, ActiveOnly = activeOnly });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("promociones/activas")]
    public async Task<IActionResult> GetActivePromotions()
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetActivePromotionsQuery { BranchId = branchId });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPost("promociones")]
    public async Task<IActionResult> CreatePromotion([FromBody] UpsertPromotionDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            var result = await _mediator.Send(new CreatePromotionCommand { BranchId = branchId, Data = dto });
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPut("promociones/{id:guid}")]
    public async Task<IActionResult> UpdatePromotion(Guid id, [FromBody] UpsertPromotionDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            var result = await _mediator.Send(new UpdatePromotionCommand { Id = id, BranchId = branchId, Data = dto });
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpDelete("promociones/{id:guid}")]
    public async Task<IActionResult> DeletePromotion(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        await _mediator.Send(new DeletePromotionCommand { Id = id, BranchId = branchId });
        return Ok(new { message = "Promoción eliminada." });
    }

    // ── Posición de mesas ───────────────────────────────────────────────────

    [Authorize(Policy = "POS.Tables.Manage")]
    [HttpPatch("tables/{id:guid}/position")]
    public async Task<IActionResult> UpdateTablePosition(Guid id, [FromBody] UpdateTablePositionDto dto)
    {
        await _mediator.Send(new UpdateTablePositionCommand { Id = id, PosX = dto.PosX, PosY = dto.PosY });
        return Ok(new { message = "Posición actualizada." });
    }

    // ── Órdenes ─────────────────────────────────────────────────────────────

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("ordenes")]
    public async Task<IActionResult> GetOrders(
        [FromQuery] string? status = null,
        [FromQuery] string? type = null,
        [FromQuery] Guid? tableId = null,
        [FromQuery] bool activeOnly = true)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetOrdersQuery
        {
            BranchId = branchId,
            Status = status,
            Type = type,
            TableId = tableId,
            ActiveOnly = activeOnly,
        });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("ordenes/activas/resumen")]
    public async Task<IActionResult> GetActiveOrderSummaries()
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetActiveOrderSummariesQuery { BranchId = branchId }));
    }

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("ordenes/{id:guid}")]
    public async Task<IActionResult> GetOrder(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetOrderDetailQuery { OrderId = id, BranchId = branchId });
        if (result == null) return NotFound();
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPost("ordenes/{id:guid}/promociones/recalcular")]
    public async Task<IActionResult> RecalculatePromotions(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try { return Ok(await _mediator.Send(new RecalculateOrderPromotionsCommand(branchId, id))); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPost("ordenes/{id:guid}/trasladar-mesa")]
    public async Task<IActionResult> TransferOrderTable(Guid id, [FromBody] TransferOrderTableDto dto)
    {
        if (!TryGetBranchId(out var branchId) || !TryGetUserId(out var userId)) return Unauthorized();
        try
        {
            var order = await _mediator.Send(new TransferOrderTableCommand(branchId, id, userId, dto));
            await _kitchenHub.Clients.Group(KitchenHub.GetBranchGroup(branchId)).SendAsync(KitchenHub.OrderTableChangedEvent,
                new { orderId = order.Id, tableId = order.TableId, tableCode = order.TableCode });
            return Ok(order);
        }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("ordenes/{id:guid}/precuenta")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetOrderPrebill(Guid id, CancellationToken ct)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            var result = await _mediator.Send(new GetOrderPrebillQuery(branchId, id), ct);
            return result is null ? NotFound() : Ok(result);
        }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "POS.Orders.View")]
    [HttpGet("domicilios/tarifas")]
    public async Task<IActionResult> GetDeliveryTaxRates()
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var rates = await _mediator.Send(new Grimorio.Application.Features.Billing.Queries.GetTaxRatesQuery
        { BranchId = branchId, ActiveOnly = true });
        return Ok(rates.Where(t => t.Percentage > 0 && t.SriCode is "2" or "4" or "8" or "10"));
    }

    [Authorize(Policy = "POS.Orders.Create")]
    [HttpPost("ordenes")]
    public async Task<IActionResult> CreateOrder([FromBody] CreateOrderDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        if (User.IsInRole(AppConstants.Roles.Waiter) &&
            !User.IsInRole(AppConstants.Roles.Admin) &&
            !User.HasClaim(AppConstants.Claims.Permissions, AppConstants.Permissions.BillingCashCharge) &&
            (!string.Equals(dto.Type, "DineIn", StringComparison.OrdinalIgnoreCase) || !dto.TableId.HasValue))
        {
            return BadRequest(new { message = "Los meseros solo pueden iniciar pedidos asociados a una mesa." });
        }
        TryGetUserId(out var userId);

        try
        {
            var result = await _mediator.Send(new CreateOrderCommand
            {
                BranchId = branchId,
                WaiterId = userId == Guid.Empty ? null : userId,
                Type = dto.Type,
                TableId = dto.TableId,
                CustomerName = dto.CustomerName,
                DeliveryAddress = dto.DeliveryAddress,
                DeliveryFee = dto.DeliveryFee,
                DeliveryTaxRateId = dto.DeliveryTaxRateId,
                Notes = dto.Notes,
                Items = dto.Items,
            });
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Policy = "POS.DirectSale.Create")]
    [HttpPost("ventas-directas")]
    public async Task<IActionResult> CreateDirectSale([FromBody] CreateOrderDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        TryGetUserId(out var userId);

        OrderDto result;
        try
        {
            result = await _mediator.Send(new CreateDirectSaleCommand
            {
                BranchId = branchId,
                CashierId = userId == Guid.Empty ? null : userId,
                CustomerName = dto.CustomerName,
                Notes = dto.Notes,
                Items = dto.Items,
            });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }

        var confirmedAt = result.ConfirmedAt ?? result.CreatedAt;
        var itemsByStation = result.Items
            .SelectMany(i => i.PreparationTasks.Count > 0 ? i.PreparationTasks : [i])
            .Where(i => i.StationId.HasValue)
            .GroupBy(i => i.StationId!.Value);
        foreach (var group in itemsByStation)
        {
            var payload = group.Select(i => new
            {
                orderItemId = i.Id,
                orderId = result.Id,
                orderNumber = result.Number,
                orderType = result.Type,
                tableCode = result.TableCode,
                customerName = result.CustomerName,
                orderNotes = result.Notes,
                itemName = i.ItemName,
                comboOrderItemId = i.ComboOrderItemId,
                comboName = i.ComboName,
                comboQuantity = i.ComboQuantity,
                componentName = i.ComponentName,
                promotionName = i.PromotionName,
                quantity = i.Quantity,
                notes = i.Notes,
                isTakeout = i.IsTakeout,
                status = i.Status,
                confirmedAt,
                queuedAt = Latest(confirmedAt, i.CreatedAt),
                modifierSelections = i.ModifierSelections.Select(s => new
                {
                    groupName = s.GroupName,
                    optionName = s.OptionName,
                    quantity = s.Quantity,
                }),
            });
            await _kitchenHub.Clients
                .Group(KitchenHub.GetStationGroup(group.Key))
                .SendAsync(KitchenHub.NewItemsEvent, payload);
        }

        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPut("ordenes/{id:guid}/domicilio")]
    public async Task<IActionResult> UpdateDeliveryCharge(Guid id, [FromBody] DeliveryChargeDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try { return Ok(await _mediator.Send(new UpdateDeliveryChargeCommand(branchId, id, dto.Amount, dto.TaxRateId))); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPut("ordenes/{id:guid}/items")]
    public async Task<IActionResult> UpdateItems(Guid id, [FromBody] UpdateOrderItemsDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        OrderDto result;
        try
        {
            result = await _mediator.Send(new UpdateOrderItemsCommand
            {
                OrderId = id,
                BranchId = branchId,
                IdempotencyKey = dto.IdempotencyKey,
                ExpectedIsDraft = dto.ExpectedIsDraft,
                Items = dto.Items,
            });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }

        await NotifyAddedItemsAsync(result);
        return Ok(result);
    }

    private async Task NotifyAddedItemsAsync(OrderDto result, bool isCorrection = false)
    {
        // Drafts reach kitchen only when confirmed; retries have no added IDs.
        if (!string.Equals(result.Status, "Draft", StringComparison.OrdinalIgnoreCase))
        {
            // Notificar a cada estación los ítems nuevos (Pending) del pedido actualizado
            var confirmedAt = result.ConfirmedAt ?? result.CreatedAt;
            var addedItemIds = result.AddedItemIds.ToHashSet();
            var newItemsByStation = result.Items
                .Where(i => addedItemIds.Contains(i.Id))
                .SelectMany(i => i.PreparationTasks.Count > 0 ? i.PreparationTasks : [i])
                .Where(i => i.StationId.HasValue && i.Status == "Pending")
                .GroupBy(i => i.StationId!.Value);
            foreach (var group in newItemsByStation)
            {
                var payload = group.Select(i => new
                {
                    orderItemId = i.Id,
                    orderId = result.Id,
                    orderNumber = result.Number,
                    orderType = result.Type,
                    tableCode = result.TableCode,
                    customerName = result.CustomerName,
                    orderNotes = result.Notes,
                    itemName = i.ItemName,
                    comboOrderItemId = i.ComboOrderItemId,
                    comboName = i.ComboName,
                    comboQuantity = i.ComboQuantity,
                    componentName = i.ComponentName,
                    promotionName = i.PromotionName,
                    quantity = i.Quantity,
                    notes = i.Notes,
                    isTakeout = i.IsTakeout,
                    status = i.Status,
                    confirmedAt,
                    queuedAt = Latest(confirmedAt, i.CreatedAt),
                    changeKind = isCorrection ? "Correction" : "Addition",
                    modifierSelections = i.ModifierSelections.Select(s => new
                    {
                        groupName = s.GroupName,
                        optionName = s.OptionName,
                        quantity = s.Quantity,
                    }),
                });
                await _kitchenHub.Clients
                    .Group(KitchenHub.GetStationGroup(group.Key))
                    .SendAsync(KitchenHub.NewItemsEvent, payload);
            }
        }

    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPost("ordenes/{id:guid}/confirmar")]
    public async Task<IActionResult> ConfirmOrder(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        OrderDto result;
        try
        {
            result = await _mediator.Send(new ConfirmOrderCommand { OrderId = id, BranchId = branchId });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }

        // Notificar a cada estación sus nuevos ítems
        var confirmedAt = result.ConfirmedAt ?? result.CreatedAt;
        var itemsByStation = result.Items
            .Where(i => i.Status != "Cancelled")
            .SelectMany(i => i.PreparationTasks.Count > 0 ? i.PreparationTasks : [i])
            .Where(i => i.StationId.HasValue)
            .GroupBy(i => i.StationId!.Value);
        foreach (var group in itemsByStation)
        {
            var payload = group.Select(i => new
            {
                orderItemId = i.Id,
                orderId = result.Id,
                orderNumber = result.Number,
                orderType = result.Type,
                tableCode = result.TableCode,
                customerName = result.CustomerName,
                orderNotes = result.Notes,
                itemName = i.ItemName,
                comboOrderItemId = i.ComboOrderItemId,
                comboName = i.ComboName,
                comboQuantity = i.ComboQuantity,
                componentName = i.ComponentName,
                promotionName = i.PromotionName,
                quantity = i.Quantity,
                notes = i.Notes,
                isTakeout = i.IsTakeout,
                status = i.Status,
                confirmedAt,
                queuedAt = Latest(confirmedAt, i.CreatedAt),
                modifierSelections = i.ModifierSelections.Select(s => new
                {
                    groupName = s.GroupName,
                    optionName = s.OptionName,
                    quantity = s.Quantity,
                }),
            });
            await _kitchenHub.Clients
                .Group(KitchenHub.GetStationGroup(group.Key))
                .SendAsync(KitchenHub.NewItemsEvent, payload);
        }

        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPost("ordenes/{id:guid}/entregar")]
    public async Task<IActionResult> DeliverOrder(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new DeliverOrderCommand { OrderId = id, BranchId = branchId });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Cancel")]
    [HttpPost("ordenes/{id:guid}/cancelar")]
    public async Task<IActionResult> CancelOrder(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new CancelOrderCommand { OrderId = id, BranchId = branchId });

        // Notificar a todas las estaciones de la sucursal que la orden fue cancelada
        await _kitchenHub.Clients
            .Group(KitchenHub.GetBranchGroup(branchId))
            .SendAsync(KitchenHub.OrderCancelledEvent, new { orderId = result.Id });

        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Cancel")]
    [HttpPost("ordenes/items/{id:guid}/cancelar")]
    [HttpPost("orden-items/{id:guid}/cancelar")]
    public async Task<IActionResult> CancelOrderItem(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new CancelOrderItemCommand { OrderItemId = id, BranchId = branchId });

        await _kitchenHub.Clients
            .Group(KitchenHub.GetBranchGroup(branchId))
            .SendAsync(KitchenHub.ItemUpdatedEvent, new
            {
                orderItemId = id,
                orderId = result.Id,
                status = "Cancelled",
            });
        foreach (var task in result.Items.FirstOrDefault(i => i.Id == id)?.PreparationTasks ?? [])
            await _kitchenHub.Clients.Group(KitchenHub.GetStationGroup(task.StationId!.Value))
                .SendAsync(KitchenHub.ItemUpdatedEvent, new { orderItemId = task.Id, orderId = result.Id, status = "Cancelled" });

        return Ok(result);
    }

    [Authorize(Policy = AppConstants.Permissions.PosOrdersCorrectItems)]
    [HttpPost("ordenes/items/{id:guid}/corregir")]
    public async Task<IActionResult> CorrectOrderItem(Guid id, [FromBody] CorrectOrderItemDto dto)
    {
        if (!TryGetBranchId(out var branchId) || !TryGetUserId(out var userId)) return Unauthorized();
        OrderDto result;
        try { result = await _mediator.Send(new CorrectOrderItemCommand(branchId, id, userId, dto)); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
        await _kitchenHub.Clients.Group(KitchenHub.GetBranchGroup(branchId))
            .SendAsync(KitchenHub.ItemUpdatedEvent, new { orderItemId = id, orderId = result.Id, status = "Cancelled" });
        var original = result.Items.FirstOrDefault(i => i.Id == id);
        foreach (var task in original?.PreparationTasks ?? [])
            if (task.StationId.HasValue)
                await _kitchenHub.Clients.Group(KitchenHub.GetStationGroup(task.StationId.Value))
                    .SendAsync(KitchenHub.ItemUpdatedEvent, new { orderItemId = task.Id, orderId = result.Id, status = "Cancelled" });
        await NotifyAddedItemsAsync(result, isCorrection: true);
        return Ok(result);
    }

    [Authorize(Policy = "POS.Orders.Update")]
    [HttpPatch("ordenes/items/{id:guid}/observacion")]
    public async Task<IActionResult> UpdateOrderItemNotes(Guid id, [FromBody] UpdateOrderItemNotesDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpdateOrderItemNotesCommand
        {
            OrderItemId = id,
            BranchId = branchId,
            Notes = dto.Notes,
        });

        foreach (var preparation in result.PreparationTasks.Count > 0 ? result.PreparationTasks : [result])
        {
            if (!preparation.StationId.HasValue) continue;
            await _kitchenHub.Clients
                .Group(KitchenHub.GetStationGroup(preparation.StationId.Value))
                .SendAsync(KitchenHub.ItemUpdatedEvent, new
                {
                    orderItemId = preparation.Id,
                    orderId = result.OrderId,
                    status = preparation.Status,
                    notes = result.Notes ?? string.Empty,
                });
        }

        return Ok(result);
    }

    [Authorize(Policy = "POS.Kitchen.Update")]
    [HttpPatch("ordenes/items/{id:guid}/estado")]
    [HttpPatch("orden-items/{id:guid}/estado")]
    public async Task<IActionResult> SetItemEstado(Guid id, [FromBody] SetItemEstadoBody body)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        OrderItemDto result;
        try
        {
            result = await _mediator.Send(new SetOrderItemStatusCommand
            {
                OrderItemId = id,
                BranchId = branchId,
                Status = body.Estado,
            });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { message = ex.Message });
        }

        // Notificar a la estación correspondiente el cambio de estado
        if (result.StationId.HasValue)
        {
            await _kitchenHub.Clients
                .Group(KitchenHub.GetStationGroup(result.StationId.Value))
                .SendAsync(KitchenHub.ItemUpdatedEvent, new
                {
                    orderItemId = result.Id,
                    orderId = result.OrderId,
                    status = result.Status,
                });
        }

        return Ok(result);
    }

    // ── Monitor de estación ─────────────────────────────────────────────────

    [Authorize(Policy = "POS.Kitchen.View")]
    [HttpGet("ordenes/items/{id:guid}/receta")]
    public async Task<IActionResult> GetKitchenRecipe(Guid id, CancellationToken ct)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var recipe = await _mediator.Send(new GetKitchenRecipeQuery(branchId, id), ct);
        return recipe is null ? NotFound(new { message = "Receta no disponible para este plato." }) : Ok(recipe);
    }

    [Authorize(Policy = "POS.Kitchen.View")]
    [HttpGet("estaciones/{id:guid}/items")]
    public async Task<IActionResult> GetStationItems(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetItemsByStationQuery { StationId = id, BranchId = branchId });
        return Ok(result);
    }

    [Authorize(Policy = "POS.Kitchen.View")]
    [HttpGet("estaciones/{id:guid}/completados")]
    public async Task<IActionResult> GetCompletedStationItems(Guid id, [FromQuery] DateOnly? date = null)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var branch = await _mediator.Send(new GetCurrentBranchQuery { BranchId = branchId });
        var today = BranchTimeZone.DateFromUtc(DateTime.UtcNow, branch?.TimeZoneId);
        var result = await _mediator.Send(new GetCompletedStationItemsQuery
        {
            StationId = id,
            BranchId = branchId,
            Date = date ?? today,
        });
        return Ok(result);
    }

    private static DateTime Latest(DateTime first, DateTime second) =>
        first >= second ? first : second;

    // ── Helpers ─────────────────────────────────────────────────────────────

    private bool TryGetBranchId(out Guid branchId)
    {
        branchId = Guid.Empty;
        var claim = User.FindFirst(AppConstants.Claims.BranchId)?.Value;
        return claim != null && Guid.TryParse(claim, out branchId);
    }

    private bool TryGetUserId(out Guid userId)
    {
        userId = Guid.Empty;
        var claim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst(AppConstants.Claims.UserId)?.Value
            ?? User.FindFirst("sub")?.Value;
        return claim != null && Guid.TryParse(claim, out userId);
    }

    public class SetItemEstadoBody { public string Estado { get; set; } = string.Empty; }
    public class UpdateTablePositionDto { public int PosX { get; set; } public int PosY { get; set; } }
}
