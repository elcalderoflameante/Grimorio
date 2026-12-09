using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using Grimorio.Application.Features.Employees.Queries;
using System.Security.Claims;
using Grimorio.API.Services;
using Grimorio.Infrastructure.Persistence;

namespace Grimorio.API.Controllers;

/// <summary>
/// Controlador para gestionar empleados.
/// Todos los endpoints requieren autenticación.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class EmployeesController : ControllerBase
{
    private readonly IAuthorizationService _authorization;
    private readonly IMediator _mediator;

    public EmployeesController(IMediator mediator, IAuthorizationService authorization)
    {
        _mediator = mediator;
        _authorization = authorization;
    }

    private async Task<bool> CanManageAccess(EmployeeAccessDto? access) => access == null ||
        ((await _authorization.AuthorizeAsync(User, "Admin.Users.Update")).Succeeded &&
         (access.Action != "Create" || (await _authorization.AuthorizeAsync(User, "Admin.Users.Create")).Succeeded));

    [HttpGet("access-options")]
    [Authorize(Policy = "RRHH.Employees.View")]
    [Authorize(Policy = "Admin.Users.Update")]
    public async Task<IActionResult> AccessOptions()
    {
        if (!Guid.TryParse(User.FindFirst("BranchId")?.Value, out var branch)) return Unauthorized();
        return Ok(await _mediator.Send(new GetEmployeeAccessOptionsQuery(branch)));
    }

    /// <summary>
    /// Obtiene un empleado por su ID.
    /// </summary>
    [HttpGet("{id}")]
    [Authorize(Policy = "RRHH.Employees.View")]
    public async Task<IActionResult> GetEmployee(Guid id)
    {
        var branchId = User.FindFirst("BranchId");
        if (branchId == null || !Guid.TryParse(branchId.Value, out var parsedBranchId))
            return Unauthorized("BranchId no válido en el token.");

        var query = new GetEmployeeQuery
        {
            EmployeeId = id,
            BranchId = parsedBranchId
        };

        var result = await _mediator.Send(query);
        if (result == null)
            return NotFound(new { message = "Empleado no encontrado." });

        return Ok(result);
    }

    /// <summary>
    /// Obtiene todos los empleados de la rama del usuario.
    /// Soporta paginación.
    /// </summary>
    [HttpGet]
    [Authorize(Policy = "RRHH.Employees.View")]
    public async Task<IActionResult> GetEmployees([FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10, [FromQuery] bool onlyActive = true)
    {
        var branchId = User.FindFirst("BranchId");
        if (branchId == null || !Guid.TryParse(branchId.Value, out var parsedBranchId))
            return Unauthorized("BranchId no válido en el token.");

        var query = new GetEmployeesQuery
        {
            BranchId = parsedBranchId,
            OnlyActive = onlyActive,
            PageNumber = pageNumber,
            PageSize = pageSize
        };

        var result = await _mediator.Send(query);
        return Ok(result);
    }

    [HttpGet("paged")]
    [Authorize(Policy = "RRHH.Employees.View")]
    public async Task<IActionResult> GetEmployeePage([FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 10,
        [FromQuery] bool onlyActive = true, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        if (!Guid.TryParse(User.FindFirst("BranchId")?.Value, out var branchId)) return Unauthorized();
        try { return Ok(await _mediator.Send(new GetEmployeePageQuery(branchId, pageNumber, pageSize, onlyActive, search), ct)); }
        catch (InvalidOperationException e) { return BadRequest(new { message = e.Message }); }
    }

    /// <summary>
    /// Crea un nuevo empleado.
    /// Requiere permiso: RRHH.Employees.Create
    /// </summary>
    [HttpPost]
    [Authorize(Policy = "RRHH.Employees.Create")]
    public async Task<IActionResult> CreateEmployee([FromBody] CreateEmployeeDto dto)
    {
        if (!await CanManageAccess(dto.Access)) return Forbid();
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        var branchId = User.FindFirst("BranchId");
        if (branchId == null || !Guid.TryParse(branchId.Value, out var parsedBranchId))
            return Unauthorized("BranchId no válido en el token.");

        var command = new CreateEmployeeCommand
        {
            Access = dto.Access,
            BranchId = parsedBranchId,
            FirstName = dto.FirstName,
            LastName = dto.LastName,
            Email = dto.Email,
            Phone = dto.Phone,
            IdentificationNumber = dto.IdentificationNumber,
            PositionId = dto.PositionId,
            HireDate = dto.HireDate,
            ContractType = dto.ContractType,
            WeeklyMinHours = dto.WeeklyMinHours,
            WeeklyMaxHours = dto.WeeklyMaxHours,
            BaseSalary = dto.BaseSalary,
            BankAccount = dto.BankAccount,
            DecimoThirdMonthly = dto.DecimoThirdMonthly,
            DecimoFourthMonthly = dto.DecimoFourthMonthly,
            ReserveFundMonthly = dto.ReserveFundMonthly,
            FreeDaysPerMonth = dto.FreeDaysPerMonth,
            // Información personal adicional
            Photo = dto.Photo,
            DateOfBirth = dto.DateOfBirth,
            CivilStatus = dto.CivilStatus,
            Sex = dto.Sex,
            Nationality = dto.Nationality,
            // Información de contacto de emergencia
            EmergencyContactPerson = dto.EmergencyContactPerson,
            EmergencyContactRelationship = dto.EmergencyContactRelationship,
            EmergencyContactPhone = dto.EmergencyContactPhone
        };

        try
        {
            var result = await _mediator.Send(command);
            if (result.UserId.HasValue && dto.Access != null)
                HttpContext.RequestServices.GetRequiredService<UserSessionRegistry>().Revoke(result.UserId.Value);
            return CreatedAtAction(nameof(GetEmployee), new { id = result.Id }, result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error al crear empleado.", error = ex.Message });
        }
    }

    /// <summary>
    /// Actualiza un empleado existente.
    /// </summary>
    [HttpPut("{id}")]
    [Authorize(Policy = "RRHH.Employees.Update")]
    public async Task<IActionResult> UpdateEmployee(Guid id, [FromBody] UpdateEmployeeDto dto)
    {
        if (!await CanManageAccess(dto.Access)) return Forbid();
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        var branchId = User.FindFirst("BranchId");
        if (branchId == null || !Guid.TryParse(branchId.Value, out var parsedBranchId))
            return Unauthorized("BranchId no válido en el token.");

        var command = new UpdateEmployeeCommand
        {
            ActorId = Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : Guid.Empty,
            Access = dto.Access,
            EmployeeId = id,
            BranchId = parsedBranchId,
            FirstName = dto.FirstName,
            LastName = dto.LastName,
            Email = dto.Email,
            Phone = dto.Phone,
            IdentificationNumber = dto.IdentificationNumber,
            PositionId = dto.PositionId,
            TerminationDate = dto.TerminationDate,
            IsActive = dto.IsActive,
            ContractType = dto.ContractType,
            WeeklyMinHours = dto.WeeklyMinHours,
            WeeklyMaxHours = dto.WeeklyMaxHours,
            BaseSalary = dto.BaseSalary,
            BankAccount = dto.BankAccount,
            DecimoThirdMonthly = dto.DecimoThirdMonthly,
            DecimoFourthMonthly = dto.DecimoFourthMonthly,
            ReserveFundMonthly = dto.ReserveFundMonthly,
            FreeDaysPerMonth = dto.FreeDaysPerMonth,
            // Información personal adicional
            Photo = dto.Photo,
            DateOfBirth = dto.DateOfBirth,
            CivilStatus = dto.CivilStatus,
            Sex = dto.Sex,
            Nationality = dto.Nationality,
            // Información de contacto de emergencia
            EmergencyContactPerson = dto.EmergencyContactPerson,
            EmergencyContactRelationship = dto.EmergencyContactRelationship,
            EmergencyContactPhone = dto.EmergencyContactPhone
        };

        try
        {
            var result = await _mediator.Send(command);
            if (result.UserId.HasValue && (!result.IsActive || dto.Access != null))
                HttpContext.RequestServices.GetRequiredService<UserSessionRegistry>().Revoke(result.UserId.Value);
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error al actualizar empleado.", error = ex.Message });
        }
    }

    /// <summary>
    /// Elimina (soft delete) un empleado.
    /// </summary>
    [HttpDelete("{id}")]
    [Authorize(Policy = "RRHH.Employees.Delete")]
    public async Task<IActionResult> DeleteEmployee(Guid id)
    {
        var branchId = User.FindFirst("BranchId");
        if (branchId == null || !Guid.TryParse(branchId.Value, out var parsedBranchId))
            return Unauthorized("BranchId no válido en el token.");

        var command = new DeleteEmployeeCommand
        {
            ActorId = Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : Guid.Empty,
            EmployeeId = id,
            BranchId = parsedBranchId
        };

        try
        {
            var result = await _mediator.Send(command);
            await HttpContext.RequestServices.GetRequiredService<UserSessionRegistry>().RevokeEmployeeAsync(
                HttpContext.RequestServices.GetRequiredService<GrimorioDbContext>(), parsedBranchId, id, CancellationToken.None);
            return Ok(new { message = "Empleado eliminado correctamente." });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error al eliminar empleado.", error = ex.Message });
        }
    }
}
