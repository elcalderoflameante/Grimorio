using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Auth.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Security;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;

namespace Grimorio.Infrastructure.Features.Auth.Commands;

public class RenewKdsSessionCommandHandler(GrimorioDbContext db, IJwtService jwt)
    : IRequestHandler<RenewKdsSessionCommand, AuthResponse>
{
    public async Task<AuthResponse> Handle(RenewKdsSessionCommand request, CancellationToken ct)
    {
        void ValidateLifetime()
        {
            if (request.ClientType != AppConstants.ClientTypes.Kds || request.ValidUntil <= DateTime.UtcNow)
                throw new UnauthorizedAccessException("La sesion vencio. Ingresa nuevamente con tu PIN.");
        }
        ValidateLifetime();
        var user = await db.Users.AsNoTracking().Include(u => u.Employee)
            .SingleOrDefaultAsync(u => u.Id == request.UserId && u.BranchId == request.BranchId
                && !u.IsDeleted && u.AuthVersion == request.AuthVersion, ct);
        if (user is null || !UserAccessPolicy.CanAuthenticate(user) || user.MustChangePassword
            || string.IsNullOrWhiteSpace(user.KdsPinHash)
            || !await db.Branches.AnyAsync(b => b.Id == request.BranchId && b.IsActive && !b.IsDeleted, ct))
            throw new UnauthorizedAccessException("La cuenta ya no permite renovar esta sesion.");

        var roles = await db.UserRoles.AsNoTracking()
            .Where(ur => ur.UserId == user.Id && ur.BranchId == user.BranchId && !ur.IsDeleted
                && ur.Role != null && ur.Role.IsActive && !ur.Role.IsDeleted)
            .Select(ur => new { ur.RoleId, ur.Role!.Name }).ToListAsync(ct);
        var roleIds = roles.Select(r => r.RoleId).Distinct().ToList();
        var permissions = await db.RolePermissions.AsNoTracking()
            .Where(rp => roleIds.Contains(rp.RoleId) && !rp.IsDeleted
                && rp.Permission != null && rp.Permission.IsActive && !rp.Permission.IsDeleted)
            .Select(rp => rp.Permission!.Code).Distinct().ToListAsync(ct);
        if (!permissions.Contains(AppConstants.Permissions.PosKitchenView))
            throw new UnauthorizedAccessException("El usuario ya no tiene permiso para usar estaciones.");

        ValidateLifetime();
        if (!await UserAccessPolicy.HasCurrentSessionAsync(db, user.Id, user.BranchId, request.AuthVersion, false, ct))
            throw new UnauthorizedAccessException("La cuenta cambio. Ingresa nuevamente con tu PIN.");
        ValidateLifetime();
        var token = jwt.GenerateAccessToken(new JwtUser
        {
            UserId = user.Id, BranchId = user.BranchId, AuthVersion = user.AuthVersion,
            FirstName = user.FirstName, LastName = user.LastName, Email = user.Email,
            ClientType = AppConstants.ClientTypes.Kds,
            Roles = roles.Select(r => r.Name).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct().ToList(),
            Permissions = permissions,
        });
        return new AuthResponse
        {
            UserId = user.Id, FirstName = user.FirstName, LastName = user.LastName, Email = user.Email,
            AccessToken = token, Permissions = permissions,
            ExpiresAt = new JwtSecurityTokenHandler().ReadJwtToken(token).ValidTo,
        };
    }
}
