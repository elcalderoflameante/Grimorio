using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Employees.Queries;

public record GetEmployeeAccessOptionsQuery(Guid BranchId) : IRequest<EmployeeAccessOptionsDto>;
