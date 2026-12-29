using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Auth.Commands;

public record RenewKdsSessionCommand(Guid UserId, Guid BranchId, int AuthVersion,
    DateTime ValidUntil, string ClientType) : IRequest<AuthResponse>;
