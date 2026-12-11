using Grimorio.Domain.Entities.Organization;
using MediatR;
using Grimorio.Application.DTOs;

namespace Grimorio.Application.Features.Branches.Commands;

/// <summary>
/// Comando para actualizar datos de la sucursal actual.
/// </summary>
public class UpdateBranchCommand : IRequest<BranchDto>
{
    public Guid BranchId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string IdentificationNumber { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string TimeZoneId { get; set; } = "America/Guayaquil";
    public string? LogoUrl { get; set; }
    public bool PublicMenuEnabled { get; set; } = true;
    public bool PublicOrderingEnabled { get; set; } = true;
    public List<DeliveryRate>? DeliveryRates { get; set; }
    public bool? WebOrderingEnabled { get; set; }
    public bool IsActive { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
}
