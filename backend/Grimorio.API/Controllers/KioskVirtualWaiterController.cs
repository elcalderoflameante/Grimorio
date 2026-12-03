using Grimorio.API.Services.VirtualWaiter;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.TableService.Queries;
using Grimorio.Application.Features.TableService.Commands;
using Grimorio.API.Hubs;
using Grimorio.API.Notifications;
using Grimorio.Domain.Entities.POS;
using Microsoft.AspNetCore.SignalR;
using System.ComponentModel.DataAnnotations;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Grimorio.API.Controllers;

[ApiController]
[Route("api/kiosk/virtual-waiter")]
[Authorize(Policy = AppConstants.Permissions.PosTablesManage)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class KioskVirtualWaiterController(IMediator mediator, VirtualWaiterConversation conversation,
    IWebHostEnvironment environment, IConfiguration configuration,
    IHubContext<TableServiceHub> hub, IFcmPushNotificationService push) : ControllerBase
{
    private bool Enabled => environment.IsDevelopment() && configuration.GetValue<bool>("Kiosk:Enabled");

    [HttpGet("tables")]
    public async Task<IActionResult> Tables(CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!TryBranch(out var branch)) return Unauthorized();
        var tables = await mediator.Send(new GetRestaurantTablesQuery { BranchId = branch }, ct);
        return Ok(tables.Where(t => t.BranchId == branch && t.IsActive)
            .Select(t => new { t.Id, t.Code, t.Area }));
    }

    [HttpGet("tables/{tableId:guid}/context")]
    public async Task<IActionResult> Context(Guid tableId, CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!TryBranch(out var branch)) return Unauthorized();
        var table = await FindTable(branch, tableId, ct);
        if (table is null) return NotFound();
        try
        {
            var (info, menu, active) = await Load(table, ct);
            return Ok(new { table = new { table.Id, table.Code, table.Area },
                conversationEnabled = conversation.IsAvailable, hasActiveOrder = active is not null,
                proposalEnabled = info.PublicOrderingEnabled && active is null,
                activeOrder = active,
                activeRequest = await mediator.Send(new GetActivePublicTableRequestQuery { TableToken = table.PublicToken }, ct),
                menu = new { items = menu.Items.Where(i => i.SaleVisibility == "MenuAndPromotions") } });
        }
        catch (InvalidOperationException) { return Conflict(new { message = "La mesa o el menu no estan disponibles." }); }
    }

    [HttpPost("tables/{tableId:guid}/order")]
    [EnableRateLimiting("kiosk-waiter")]
    [RequestSizeLimit(32768)]
    public async Task<IActionResult> Order(Guid tableId, KioskOrder body, CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!TryBranch(out var branch)) return Unauthorized();
        var table = await FindTable(branch, tableId, ct);
        if (table is null) return NotFound();
        if (body.IdempotencyKey == Guid.Empty || body.Items.Count is < 1 or > 40 ||
            body.Items.Any(i => i.Quantity is < 1 or > 20 || i.DiscountPct != 0 || i.PromotionId != null))
            return BadRequest(new { message = "Revisa los platos y cantidades antes de confirmar." });
        try
        {
            // Existing command owns stock, live prices, modifiers and transactional idempotency.
            var result = await mediator.Send(new PublicCreateDraftOrderCommand {
                TableToken = table.PublicToken, IdempotencyKey = body.IdempotencyKey,
                Notes = body.Notes, Items = body.Items,
                SourceIp = HttpContext.Connection.RemoteIpAddress?.ToString(),
            }, ct);
            if (result.IsNew)
            {
                await hub.Clients.Group(TableServiceHub.GetBranchGroup(branch))
                    .SendAsync(TableServiceHub.NewRequestEvent, result.Notification, ct);
                await push.SendNewTableRequestAsync(result.Notification);
            }
            return Ok(result);
        }
        catch (InvalidOperationException error) { return Conflict(new { message = error.Message }); }
    }

    [HttpPost("tables/{tableId:guid}/request")]
    [EnableRateLimiting("kiosk-waiter")]
    [RequestSizeLimit(4096)]
    public async Task<IActionResult> RequestService(Guid tableId, KioskRequest body, CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!TryBranch(out var branch)) return Unauthorized();
        var table = await FindTable(branch, tableId, ct);
        if (table is null) return NotFound();
        if ((int)body.Type is < 1 or > 8) return BadRequest();
        try
        {
            // Never replace an active service request with a second one.
            var active = await mediator.Send(new GetActivePublicTableRequestQuery { TableToken = table.PublicToken }, ct);
            if (active is not null)
                return Conflict(new { message = "Ya hay una solicitud en curso. Espera a que la atiendan." });
            var result = await mediator.Send(new PublicCreateTableServiceRequestCommand {
                TableToken = table.PublicToken, Type = body.Type,
                SourceIp = HttpContext.Connection.RemoteIpAddress?.ToString(),
            }, ct);
            await hub.Clients.Group(TableServiceHub.GetBranchGroup(branch))
                .SendAsync(TableServiceHub.NewRequestEvent, result, ct);
            await hub.Clients.Group(TableServiceHub.GetPublicTableGroup(tableId))
                .SendAsync(TableServiceHub.RequestUpdatedEvent, result, ct);
            await push.SendNewTableRequestAsync(result);
            return Ok(result);
        }
        catch (InvalidOperationException error) { return Conflict(new { message = error.Message }); }
    }

    public class KioskOrder
    {
        public Guid IdempotencyKey { get; set; }
        [MaxLength(500)] public string? Notes { get; set; }
        [Required] public List<CreateOrderItemDto> Items { get; set; } = [];
    }
    public class KioskRequest { public TableServiceRequestType Type { get; set; } }

    [HttpPost("tables/{tableId:guid}/conversation")]
    [EnableRateLimiting("kiosk-waiter")]
    [RequestSizeLimit(4096)]
    public async Task<IActionResult> Reply(Guid tableId, VirtualWaiterTurn turn, CancellationToken ct)
    {
        if (!Enabled) return NotFound();
        if (!TryBranch(out var branch)) return Unauthorized();
        var table = await FindTable(branch, tableId, ct);
        if (table is null) return NotFound();
        try
        {
            if (!conversation.IsAvailable)
                return StatusCode(503, new { message = "La conversacion de Brasa no esta habilitada." });
            var (info, menu, active) = await Load(table, ct);
            return Ok(await conversation.ReplyAsync(turn,
                new VirtualWaiterContext(table.Id, true, info.PublicOrderingEnabled, active is not null, menu.Items), ct));
        }
        catch (VirtualWaiterException error) { return StatusCode(error.StatusCode, new { message = error.Message }); }
        catch (HttpRequestException) { return StatusCode(503, new { message = "No pudimos conectar con Brasa." }); }
        catch (InvalidOperationException) { return Conflict(new { message = "La mesa o el menu cambiaron. Actualiza antes de continuar." }); }
    }

    private bool TryBranch(out Guid branch) => Guid.TryParse(User.FindFirst(AppConstants.Claims.BranchId)?.Value, out branch);

    private async Task<RestaurantTableDto?> FindTable(Guid branch, Guid tableId, CancellationToken ct)
    {
        var tables = await mediator.Send(new GetRestaurantTablesQuery { BranchId = branch }, ct);
        return tables.SingleOrDefault(t => t.Id == tableId && t.BranchId == branch && t.IsActive);
    }

    private async Task<(PublicTableInfoDto, PublicTableMenuDto, OrderDto?)> Load(RestaurantTableDto table, CancellationToken ct)
    {
        // Resolve the public token on the server; it never leaves the kiosk boundary.
        var info = await mediator.Send(new GetRestaurantTableByTokenQuery { Token = table.PublicToken }, ct);
        if (info is null || info.TableId != table.Id || !info.IsActive || !info.PublicMenuEnabled)
            throw new InvalidOperationException("Mesa no disponible.");
        var menu = await mediator.Send(new GetPublicTableMenuQuery { TableToken = table.PublicToken }, ct);
        var order = await mediator.Send(new GetActivePublicTableOrderQuery { TableToken = table.PublicToken }, ct);
        return (info, menu, order);
    }
}
