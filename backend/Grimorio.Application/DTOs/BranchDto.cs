using Grimorio.Domain.Entities.Organization;
namespace Grimorio.Application.DTOs;

/// <summary>
/// DTO para sucursal.
/// </summary>
public class BranchDto
{
    public Guid Id { get; set; }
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
    public List<DeliveryRate> DeliveryRates { get; set; } = [];
    public bool WebOrderingEnabled { get; set; }
    public bool IsActive { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
}

/// <summary>
/// DTO para actualizar datos de sucursal.
/// </summary>
public class UpdateBranchDto
{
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
