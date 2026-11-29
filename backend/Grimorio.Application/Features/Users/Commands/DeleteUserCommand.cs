using MediatR;

namespace Grimorio.Application.Features.Users.Commands;

public class DeleteUserCommand : IRequest<bool>
{
    public Guid BranchId { get; set; }
    public Guid ActorId { get; set; }
    public Guid UserId { get; set; }
}
