using MediatR;
using Microsoft.AspNetCore.Mvc;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Auth.Commands;
using Grimorio.Application.Features.Auth.Queries;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Grimorio.API.Authorization;
using Grimorio.SharedKernel.Constants;

namespace Grimorio.API.Controllers;

/// <summary>
/// Controlador para autenticación y autorización.
/// Maneja login, refresh tokens, y otros endpoints de auth.
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IMediator _mediator;

    /// <summary>
    /// Inicializa una nueva instancia del controlador de autenticación.
    /// </summary>
    /// <param name="mediator">Instancia de MediatR para enviar comandos.</param>
    public AuthController(IMediator mediator)
    {
        _mediator = mediator;
    }

    /// <summary>Changes only the authenticated user's operational PIN, after verifying the current PIN.</summary>
    [Authorize]
    [HttpPost("change-pin")]
    [EnableRateLimiting(OwnPinRateLimit.PolicyName)]
    public async Task<IActionResult> ChangeOwnPin([FromBody] ChangeOwnPinRequest request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            || !Guid.TryParse(User.FindFirstValue("BranchId"), out var branchId))
            return Unauthorized(new { message = "La sesion no es valida." });
        var versionClaim = User.FindFirstValue("auth_version");
        var version = 0;
        if (versionClaim != null && !int.TryParse(versionClaim, out version))
            return Unauthorized(new { message = "La sesion no es valida." });
        try
        {
            await _mediator.Send(new ChangeOwnPinCommand(userId, branchId, version, request.CurrentPin, request.NewPin), ct);
            return Ok(new { success = true, message = "PIN actualizado correctamente." });
        }
        catch (InvalidOperationException error) { return BadRequest(new { message = error.Message }); }
        catch (UnauthorizedAccessException error) { return Unauthorized(new { message = error.Message }); }
    }

    /// <summary>
    /// Autentica un usuario y devuelve JWT + refresh token.
    /// </summary>
    /// <param name="request">Solicitud de login con email y contraseña.</param>
    /// <returns>AuthResponse con tokens y datos del usuario.</returns>
    /// <response code="200">Autenticación exitosa, devuelve JWT y refresh token.</response>
    /// <response code="400">Solicitud inválida (ModelState no válido).</response>
    /// <response code="401">Credenciales inválidas o usuario inactivo.</response>
    /// <response code="500">Error interno del servidor al procesar login.</response>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        try
        {
            var command = new LoginUserCommand
            {
                Email = request.Email,
                Password = request.Password
            };

            var result = await _mediator.Send(command);
            return Ok(result);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error interno del servidor.", error = ex.Message });
        }
    }

    [HttpGet("kds/branches")]
    public async Task<IActionResult> GetKdsBranches()
    {
        var result = await _mediator.Send(new GetKdsBranchesQuery());
        return Ok(result);
    }

    [HttpGet("kds/users")]
    public async Task<IActionResult> GetKdsUsers([FromQuery] Guid branchId)
    {
        if (branchId == Guid.Empty)
            return BadRequest(new { message = "Sucursal requerida." });

        var result = await _mediator.Send(new GetKdsUsersQuery { BranchId = branchId });
        return Ok(result);
    }

    [HttpPost("kds/login")]
    public async Task<IActionResult> KdsLogin([FromBody] KdsLoginRequest request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        if (request.BranchId == Guid.Empty || request.UserId == Guid.Empty)
            return BadRequest(new { message = "Sucursal y usuario son requeridos." });

        if (string.IsNullOrWhiteSpace(request.Pin) || request.Pin.Length != 4 || !request.Pin.All(char.IsDigit))
            return BadRequest(new { message = "PIN inválido." });

        try
        {
            var result = await _mediator.Send(new KdsLoginCommand
            {
                BranchId = request.BranchId,
                UserId = request.UserId,
                Pin = request.Pin
            });
            return Ok(result);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error interno del servidor.", error = ex.Message });
        }
    }

    [Authorize(Policy = AppConstants.Permissions.PosKitchenView)]
    [HttpPost("kds/renew")]
    public async Task<IActionResult> RenewKdsSession(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            || !Guid.TryParse(User.FindFirstValue(AppConstants.Claims.BranchId), out var branchId)
            || !int.TryParse(User.FindFirstValue("auth_version"), out var version) || version < 0
            || User.FindFirstValue(AppConstants.Claims.ClientType) != AppConstants.ClientTypes.Kds
            || !long.TryParse(User.FindFirstValue("exp"), out var expires))
            return Unauthorized(new { message = "La sesion KDS no es valida." });
        try
        {
            var until = DateTimeOffset.FromUnixTimeSeconds(expires).UtcDateTime;
            return Ok(await _mediator.Send(new RenewKdsSessionCommand(userId, branchId, version,
                until, AppConstants.ClientTypes.Kds), ct));
        }
        catch (ArgumentOutOfRangeException) { return Unauthorized(); }
        catch (UnauthorizedAccessException error) { return Unauthorized(new { message = error.Message }); }
    }

    [HttpGet("waitstaff/branches")]
    [HttpGet("inventory/branches")]
    public async Task<IActionResult> GetWaitstaffBranches()
    {
        return Ok(await _mediator.Send(new GetKdsBranchesQuery()));
    }

    /// <summary>Users authorized for staff inventory counts in the selected branch.</summary>
    [HttpGet("inventory/users")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("inventory-pin")]
    public async Task<IActionResult> GetInventoryUsers([FromQuery] Guid branchId)
    {
        if (branchId == Guid.Empty) return BadRequest(new { message = "Sucursal requerida." });
        return Ok(await _mediator.Send(new GetInventoryUsersQuery(branchId)));
    }

    /// <summary>Uses the user's existing operational PIN, with inventory count permission.</summary>
    [HttpPost("inventory/login")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("inventory-pin")]
    public async Task<IActionResult> InventoryLogin(KdsLoginRequest request)
    {
        if (request.BranchId == Guid.Empty || request.UserId == Guid.Empty || request.Pin == null || request.Pin.Length != 4 || !request.Pin.All(c => c is >= '0' and <= '9'))
            return BadRequest(new { message = "Sucursal, usuario y PIN de cuatro digitos son requeridos." });
        try { return Ok(await _mediator.Send(new KdsLoginCommand { BranchId = request.BranchId, UserId = request.UserId, Pin = request.Pin, RequireInventoryPermission = true })); }
        catch (UnauthorizedAccessException ex) { return Unauthorized(new { message = ex.Message }); }
    }

    [HttpGet("waitstaff/users")]
    public async Task<IActionResult> GetWaitstaffUsers([FromQuery] Guid branchId)
    {
        if (branchId == Guid.Empty)
            return BadRequest(new { message = "Sucursal requerida." });

        return Ok(await _mediator.Send(new GetWaitstaffUsersQuery { BranchId = branchId }));
    }

    [HttpPost("waitstaff/login")]
    public async Task<IActionResult> WaitstaffLogin([FromBody] KdsLoginRequest request)
    {
        if (request.BranchId == Guid.Empty || request.UserId == Guid.Empty)
            return BadRequest(new { message = "Sucursal y usuario son requeridos." });
        if (string.IsNullOrWhiteSpace(request.Pin) || request.Pin.Length != 4 || !request.Pin.All(char.IsDigit))
            return BadRequest(new { message = "PIN inválido." });

        try
        {
            return Ok(await _mediator.Send(new KdsLoginCommand
            {
                BranchId = request.BranchId,
                UserId = request.UserId,
                Pin = request.Pin,
                RequireWaitstaffRole = true
            }));
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Refresca el JWT usando un refresh token.
    /// Nota: Por ahora no implementado completamente.
    /// El refresh token debe ser incluido en el body de la solicitud.
    /// </summary>
    /// <param name="request">Solicitud con refresh token válido.</param>
    /// <returns>AuthResponse con nuevo JWT.</returns>
    /// <response code="200">Refresh exitoso, devuelve nuevo JWT.</response>
    /// <response code="400">Solicitud inválida (ModelState no válido).</response>
    /// <response code="500">Error al refrescar token (refresh token inválido o expirado).</response>
    [HttpPost("refresh")]
    public async Task<IActionResult> RefreshToken([FromBody] RefreshTokenRequest request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        try
        {
            var command = new RefreshTokenCommand
            {
                RefreshToken = request.RefreshToken
            };

            var result = await _mediator.Send(command);
            return Ok(result);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Error al refrescar token.", error = ex.Message });
        }
    }
}
