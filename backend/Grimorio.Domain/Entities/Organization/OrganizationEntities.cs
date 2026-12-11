using Grimorio.SharedKernel;
using Grimorio.Domain.Enums;

namespace Grimorio.Domain.Entities.Organization;

/// <summary>
/// Entidad de rama (sucursal del negocio en Ecuador).
/// Cada sucursal es aislada en el mismo DB usando BranchId.
/// </summary>
public sealed record DeliveryRate(decimal MaxKm, decimal Fee);

public class Branch : BaseEntity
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
    public string DeliveryRatesJson { get; set; } = "[]";

    [System.ComponentModel.DataAnnotations.Schema.NotMapped]
    public List<DeliveryRate> DeliveryRates
    {
        get => System.Text.Json.JsonSerializer.Deserialize<List<DeliveryRate>>(DeliveryRatesJson) ?? [];
        set => DeliveryRatesJson = System.Text.Json.JsonSerializer.Serialize(value);
    }

    public bool WebOrderingEnabled { get; set; }
    public bool IsActive { get; set; } = true;

    // Ubicación geográfica
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    // Relaciones
    public ICollection<Position> Positions { get; set; } = new List<Position>();
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
}

/// <summary>
/// Entidad de cargo/puesto de trabajo.
/// Define los cargos disponibles en la empresa (e.g., Chef, Mesero, Cajero).
/// </summary>
public class Position : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;

    // Relación
    public Guid BranchIdParent { get; set; } // BranchId donde se define el cargo
    public Branch? Branch { get; set; }

    // Relación inversa
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
}

/// <summary>
/// Entidad de empleado.
/// Incluye datos personales, cargo, sucursal asignada, y estado.
/// </summary>
public class Employee : BaseEntity
{
    public Auth.User? UserAccount { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string IdentificationNumber { get; set; } = string.Empty; // Cédula en Ecuador
    public DateTime HireDate { get; set; }
    public DateTime? TerminationDate { get; set; }
    public bool IsActive { get; set; } = true;

    // Relaciones
    public Guid PositionId { get; set; }
    public Position? Position { get; set; }

    public Branch? Branch { get; set; }
    
    // Configuración de contrato del empleado
    public ContractType ContractType { get; set; } = ContractType.FullTime;
    public decimal WeeklyMinHours { get; set; } = 40m; // Horas mínimas por semana (required)
    public decimal WeeklyMaxHours { get; set; } = 40m; // Horas máximas por semana (required)
    public int FreeDaysPerMonth { get; set; } = 6; // Días libres que debe tener al mes

    // Información personal adicional
    public string? Photo { get; set; } // Base64 encoded image or URL
    public DateTime? DateOfBirth { get; set; }
    public string CivilStatus { get; set; } = string.Empty; // Single, Married, Divorced, Widowed
    public string Sex { get; set; } = string.Empty; // M, F, Other
    public string Nationality { get; set; } = string.Empty;
    
    // Información de contacto de emergencia
    public string EmergencyContactPerson { get; set; } = string.Empty;
    public string EmergencyContactRelationship { get; set; } = string.Empty; // Parent, Sibling, Spouse, Other
    public string EmergencyContactPhone { get; set; } = string.Empty;

    // Nomina
    public decimal BaseSalary { get; set; } = 0m;
    public string BankAccount { get; set; } = string.Empty;
    public bool DecimoThirdMonthly { get; set; } = true;
    public bool DecimoFourthMonthly { get; set; } = true;
    public bool ReserveFundMonthly { get; set; } = false;

    // Relación inversa
    public ICollection<EmployeeShift> EmployeeShifts { get; set; } = new List<EmployeeShift>();
    public ICollection<EmployeeClocking> EmployeeClockings { get; set; } = new List<EmployeeClocking>();
    public ICollection<EmployeeFacialTemplate> FacialTemplates { get; set; } = new List<EmployeeFacialTemplate>();
}

/// <summary>
/// Entidad de turno de empleado.
/// Define horarios de trabajo (mañana, tarde, noche, etc.).
/// </summary>
public class EmployeeShift : BaseEntity
{
    public Guid EmployeeId { get; set; }
    public string ShiftName { get; set; } = string.Empty; // e.g., "Morning", "Afternoon", "Night"
    public TimeSpan StartTime { get; set; }
    public TimeSpan EndTime { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public bool IsActive { get; set; } = true;

    // Relación
    public Employee? Employee { get; set; }
}
