using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Billing.Commands;

public class RegisterInvoiceAnnulmentDto
{
    public Guid RequestId { get; set; }
    public bool SriAnnulmentConfirmed { get; set; }
    public string Reason { get; set; } = "";
    public string SriReference { get; set; } = "";
}

public class RegisterInvoiceAnnulmentCommand : IRequest<InvoiceAnnulmentAuditDto>
{
    public Guid BranchId { get; set; }
    public Guid ActorUserId { get; set; }
    public Guid DocumentId { get; set; }
    public RegisterInvoiceAnnulmentDto Data { get; set; } = new();
}

public class GetInvoiceAnnulmentPreviewQuery : IRequest<InvoiceAnnulmentPreviewDto>
{
    public Guid BranchId { get; set; }
    public Guid ActorUserId { get; set; }
    public Guid DocumentId { get; set; }
}
