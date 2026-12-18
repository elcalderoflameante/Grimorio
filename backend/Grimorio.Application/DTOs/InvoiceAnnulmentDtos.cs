namespace Grimorio.Application.DTOs;

public class InvoiceAnnulmentPreviewDto
{
    public decimal Amount { get; set; }
    public Guid CashSessionId { get; set; }
    public string CashRegisterName { get; set; } = "";
    public int StockMovementCount { get; set; }
    public List<InvoiceAnnulmentMethodDto> Methods { get; set; } = [];
}

public record InvoiceAnnulmentMethodDto(string Name, decimal Amount);
public record InvoiceAnnulmentMovementDto(Guid OriginalMovementId, Guid RestorationMovementId, decimal BaseQuantity);

public class InvoiceAnnulmentAuditDto : InvoiceAnnulmentPreviewDto
{
    public Guid RequestId { get; set; }
    public string RequestHash { get; set; } = "";
    public DateTime AnnulledAt { get; set; }
    public Guid ActorUserId { get; set; }
    public string ActorName { get; set; } = "";
    public string Reason { get; set; } = "";
    public string SriReference { get; set; } = "";
    public List<InvoiceAnnulmentMovementDto> Movements { get; set; } = [];
}
