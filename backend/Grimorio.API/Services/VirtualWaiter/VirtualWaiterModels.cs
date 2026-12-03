using System.ComponentModel.DataAnnotations;
using Grimorio.Application.DTOs;

namespace Grimorio.API.Services.VirtualWaiter;

public class VirtualWaiterTurn
{
    public Guid SessionId { get; set; }
    public Guid TurnId { get; set; }
    [Required, MaxLength(400)] public string Message { get; set; } = string.Empty;
}

public class VirtualWaiterReply
{
    public string Kind { get; set; } = "message";
    public string Text { get; set; } = string.Empty;
    public List<Guid> ItemIds { get; set; } = [];
    public int Quantity { get; set; } = 1;
    public int? RequestType { get; set; }
    public string? Label { get; set; }
    public List<VirtualWaiterSelectionLine> Lines { get; set; } = [];
}

public class VirtualWaiterSelectionLine
{
    public Guid MenuItemId { get; set; }
    public int Quantity { get; set; }
    public List<Guid> ModifierOptionIds { get; set; } = [];
    public string Notes { get; set; } = string.Empty;
}

public record VirtualWaiterContext(Guid TableId, bool Enabled, bool OrderingEnabled,
    bool HasActiveOrder, IReadOnlyList<PublicMenuItemDto> Menu)
{
    public IReadOnlyList<VirtualWaiterSelectionLine> PendingSelection { get; init; } = [];
}
public record VirtualWaiterHistory(string Role, string Content);

public interface IVirtualWaiterProvider
{
    Task<VirtualWaiterReply> ReplyAsync(string message, VirtualWaiterContext context,
        IReadOnlyList<VirtualWaiterHistory> history, CancellationToken cancellationToken);
}

public sealed class VirtualWaiterException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
