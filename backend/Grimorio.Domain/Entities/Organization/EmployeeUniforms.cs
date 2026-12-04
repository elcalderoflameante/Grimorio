using Grimorio.SharedKernel;

namespace Grimorio.Domain.Entities.Organization;

public enum UniformUsageState { New = 1, Used = 2 }
public enum UniformCondition { Excellent = 1, Good = 2, Fair = 3, Poor = 4 }

public class EmployeeUniformDelivery : BaseEntity
{
    public Guid EmployeeId { get; set; }
    public Guid RequestId { get; set; }
    public DateOnly DeliveryDate { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeIdentification { get; set; } = string.Empty;
    public Guid DeliveredBy { get; set; }
    public string DeliveredByName { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public DateTime? CancelledAt { get; set; }
    public Guid? CancelledBy { get; set; }
    public string? CancelledByName { get; set; }
    public string? CancellationReason { get; set; }
    public Employee? Employee { get; set; }
    public ICollection<EmployeeUniformItem> Items { get; set; } = [];
}

public class EmployeeUniformItem : BaseEntity
{
    public Guid DeliveryId { get; set; }
    public int LineNumber { get; set; }
    public string Garment { get; set; } = string.Empty;
    public string? Size { get; set; }
    public int Quantity { get; set; }
    public UniformUsageState UsageState { get; set; }
    public UniformCondition Condition { get; set; }
    public bool RequiresReturn { get; set; } = true;
    public string? Notes { get; set; }
    public EmployeeUniformDelivery? Delivery { get; set; }
    public ICollection<EmployeeUniformReturn> Returns { get; set; } = [];
}

public class EmployeeUniformReturn : BaseEntity
{
    public Guid ItemId { get; set; }
    public Guid RequestId { get; set; }
    public DateOnly ReturnDate { get; set; }
    public int Quantity { get; set; }
    public UniformUsageState UsageState { get; set; }
    public UniformCondition Condition { get; set; }
    public string? Notes { get; set; }
    public Guid ReceivedBy { get; set; }
    public string ReceivedByName { get; set; } = string.Empty;
    public EmployeeUniformItem? Item { get; set; }
}
