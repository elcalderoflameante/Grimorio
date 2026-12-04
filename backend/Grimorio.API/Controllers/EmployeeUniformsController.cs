using System.Security.Claims;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Grimorio.API.Controllers;

[ApiController, Authorize, Route("api/employees/{employeeId:guid}/uniforms")]
public class EmployeeUniformsController(IMediator mediator) : ControllerBase
{
    private bool Identity(out Guid branch, out Guid actor) {
        var validBranch = Guid.TryParse(User.FindFirst("BranchId")?.Value, out branch);
        return Guid.TryParse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("UserId")?.Value
            ?? User.FindFirst("sub")?.Value, out actor) && validBranch;
    }
    private async Task<IActionResult> Execute<T>(IRequest<T> request, CancellationToken ct) {
        try { return Ok(await mediator.Send(request, ct)); }
        catch (KeyNotFoundException e) { return NotFound(new { message = e.Message }); }
        catch (InvalidOperationException e) { return BadRequest(new { message = e.Message }); }
    }

    [HttpGet, Authorize(Policy = "RRHH.Employees.View")]
    public Task<IActionResult> History(Guid employeeId, CancellationToken ct) {
        if (!Identity(out var branch, out _)) return Task.FromResult<IActionResult>(Unauthorized());
        return Execute(new GetEmployeeUniformsQuery(branch, employeeId), ct);
    }

    [HttpPost("deliveries"), Authorize(Policy = "RRHH.Employees.Update")]
    public Task<IActionResult> Deliver(Guid employeeId, CreateUniformDeliveryDto data, CancellationToken ct) {
        if (!Identity(out var branch, out var actor)) return Task.FromResult<IActionResult>(Unauthorized());
        return Execute(new CreateUniformDeliveryCommand(branch, employeeId, actor, data), ct);
    }

    [HttpPost("items/{itemId:guid}/returns"), Authorize(Policy = "RRHH.Employees.Update")]
    public Task<IActionResult> Return(Guid employeeId, Guid itemId, CreateUniformReturnDto data, CancellationToken ct) {
        if (!Identity(out var branch, out var actor)) return Task.FromResult<IActionResult>(Unauthorized());
        return Execute(new CreateUniformReturnCommand(branch, employeeId, itemId, actor, data), ct);
    }

    public record CancelUniformDto(string Reason);
    [HttpPost("deliveries/{deliveryId:guid}/cancel"), Authorize(Policy = "RRHH.Employees.Update")]
    public Task<IActionResult> Cancel(Guid employeeId, Guid deliveryId, CancelUniformDto data, CancellationToken ct) {
        if (!Identity(out var branch, out var actor)) return Task.FromResult<IActionResult>(Unauthorized());
        return Execute(new CancelUniformDeliveryCommand(branch, employeeId, deliveryId, actor, data.Reason), ct);
    }
}
