using AutoMapper;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Queries;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Employees.Queries;

public class GetEmployeePageHandler(GrimorioDbContext db, IMapper mapper) : IRequestHandler<GetEmployeePageQuery, EmployeePageDto>
{
    public async Task<EmployeePageDto> Handle(GetEmployeePageQuery request, CancellationToken ct)
    {
        if (request.BranchId == Guid.Empty || request.PageNumber < 1 || request.PageSize is < 1 or > 200 || request.Search?.Length > 150)
            throw new InvalidOperationException("Revisa la sucursal, la pagina, el tamano de pagina y la busqueda (maximo 150 caracteres).");
        var query = db.Employees.AsNoTracking().Where(e => e.BranchId == request.BranchId && !e.IsDeleted);
        if (request.OnlyActive) query = query.Where(e => e.IsActive);
        if (!string.IsNullOrWhiteSpace(request.Search)) {
            var term = request.Search.Trim().ToLowerInvariant();
            query = query.Where(e => (e.FirstName + " " + e.LastName).ToLower().Contains(term)
                || e.Email.ToLower().Contains(term) || e.IdentificationNumber.Contains(term));
        }
        var total = await query.CountAsync(ct);
        var page = Math.Min(request.PageNumber, Math.Max(1, (int)Math.Ceiling(total / (double)request.PageSize)));
        var employees = await query.Include(e => e.Position)
            .Include(e => e.UserAccount)!.ThenInclude(u => u!.UserRoles).ThenInclude(ur => ur.Role)
            .OrderBy(e => e.FirstName).ThenBy(e => e.LastName).ThenBy(e => e.Id)
            .Skip((page - 1) * request.PageSize).Take(request.PageSize).ToListAsync(ct);
        var items = mapper.Map<List<EmployeeDto>>(employees);
        for (var i = 0; i < items.Count; i++) items[i].PositionName = employees[i].Position?.Name ?? string.Empty;
        return new(items, total, page, request.PageSize);
    }
}
