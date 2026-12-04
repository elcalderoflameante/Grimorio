using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Employees.Commands;

public record GetEmployeeUniformsQuery(Guid BranchId, Guid EmployeeId) : IRequest<EmployeeUniformHistoryDto>;
public record CreateUniformDeliveryCommand(Guid BranchId, Guid EmployeeId, Guid ActorId, CreateUniformDeliveryDto Data) : IRequest<EmployeeUniformDeliveryDto>;
public record CreateUniformReturnCommand(Guid BranchId, Guid EmployeeId, Guid ItemId, Guid ActorId, CreateUniformReturnDto Data) : IRequest<EmployeeUniformReturnDto>;
public record CancelUniformDeliveryCommand(Guid BranchId, Guid EmployeeId, Guid DeliveryId, Guid ActorId, string Reason) : IRequest<EmployeeUniformDeliveryDto>;
