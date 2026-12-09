using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Employees.Queries;

public record EmployeePageDto(List<EmployeeDto> Items, int TotalCount, int PageNumber, int PageSize);

public record GetEmployeePageQuery(Guid BranchId, int PageNumber = 1, int PageSize = 10,
    bool OnlyActive = true, string? Search = null) : IRequest<EmployeePageDto>;
