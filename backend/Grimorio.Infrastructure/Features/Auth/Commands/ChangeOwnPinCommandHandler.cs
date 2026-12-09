using Grimorio.Application.Features.Auth.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Security;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Auth.Commands;

public class ChangeOwnPinCommandHandler(GrimorioDbContext db, IPasswordHashingService passwords)
    : IRequestHandler<ChangeOwnPinCommand, bool>
{
    public async Task<bool> Handle(ChangeOwnPinCommand request, CancellationToken ct)
    {
        static bool ValidPin(string? value) => value is { Length: 4 } && value.All(c => c is >= '0' and <= '9');
        if (!ValidPin(request.CurrentPin) || !ValidPin(request.NewPin))
            throw new InvalidOperationException("Los PIN deben tener exactamente 4 digitos.");
        if (request.UserId == Guid.Empty || request.BranchId == Guid.Empty)
            throw new UnauthorizedAccessException("La sesion no es valida.");

        var account = db.Users.Where(UserAccessPolicy.ActiveAccount)
            .Where(u => u.Id == request.UserId && u.BranchId == request.BranchId
                && u.AuthVersion == request.AuthVersion && !u.MustChangePassword);
        var user = await account.AsNoTracking().SingleOrDefaultAsync(ct)
            ?? throw new UnauthorizedAccessException("La cuenta cambio. Inicia sesion nuevamente.");
        if (string.IsNullOrEmpty(user.KdsPinHash))
            throw new InvalidOperationException("Tu usuario no tiene PIN configurado. Solicita al administrador que lo restablezca.");
        if (!passwords.VerifyPassword(request.CurrentPin, user.KdsPinHash))
            throw new InvalidOperationException("El PIN actual no es correcto.");
        if (request.CurrentPin == request.NewPin)
            throw new InvalidOperationException("El nuevo PIN debe ser diferente del actual.");

        var newHash = passwords.HashPassword(request.NewPin);
        // Compare-and-set protects against concurrent PIN changes and credential resets.
        // Keep existing sessions valid, consistently with the administrative PIN action.
        var updated = await account.Where(u => u.KdsPinHash == user.KdsPinHash)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(u => u.KdsPinHash, newHash)
                .SetProperty(u => u.UpdatedBy, request.UserId)
                .SetProperty(u => u.UpdatedAt, DateTime.UtcNow), ct);
        if (updated != 1)
            throw new InvalidOperationException("La cuenta o el PIN cambiaron durante la solicitud. Comprueba el PIN vigente antes de reintentar.");
        return true;
    }
}
