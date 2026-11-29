using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Queries;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Employees.Queries;

public class GetEmployeeAccessOptionsHandler(GrimorioDbContext db)
    : IRequestHandler<GetEmployeeAccessOptionsQuery, EmployeeAccessOptionsDto>
{
    public async Task<EmployeeAccessOptionsDto> Handle(GetEmployeeAccessOptionsQuery request, CancellationToken ct)
    {
        var roles = await db.Roles.AsNoTracking().Where(r => r.BranchId == request.BranchId && r.IsActive && !r.IsDeleted)
            .OrderBy(r => r.Name).Select(r => new UserRoleDto { RoleId = r.Id, RoleName = r.Name }).ToListAsync(ct);
        var users = await db.Users.AsNoTracking().Where(u => u.BranchId == request.BranchId && !u.EmployeeId.HasValue && !u.IsDeleted)
            .OrderBy(u => u.Email).Select(u => new UserDto { Id = u.Id, Email = u.Email, FirstName = u.FirstName,
                LastName = u.LastName, IsActive = u.IsActive,
                Roles = u.UserRoles.Where(ur => !ur.IsDeleted && ur.Role != null && !ur.Role.IsDeleted).Select(ur => ur.Role!.Name).ToList() })
            .ToListAsync(ct);
        return new(roles, users);
    }
}
