using MediatR;

namespace Grimorio.Application.Features.Auth.Commands;

/// <summary>Actor and branch are supplied exclusively by the authenticated session.</summary>
public sealed record ChangeOwnPinCommand(Guid UserId, Guid BranchId, int AuthVersion, string CurrentPin, string NewPin) : IRequest<bool>
{
    public override string ToString() => nameof(ChangeOwnPinCommand);
}
