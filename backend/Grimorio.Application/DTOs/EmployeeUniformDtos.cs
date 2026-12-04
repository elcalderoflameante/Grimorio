namespace Grimorio.Application.DTOs;

public class EmployeeUniformHistoryDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public bool EmployeeIsActive { get; set; }
    public string BranchName { get; set; } = string.Empty;
    public int DeliveredQuantity { get; set; }
    public int ReturnedQuantity { get; set; }
    public int InPossessionQuantity { get; set; }
    public int PendingReturnQuantity { get; set; }
    public List<EmployeeUniformDeliveryDto> Deliveries { get; set; } = [];
}

public class EmployeeUniformDeliveryDto
{
    public Guid Id { get; set; }
    public Guid RequestId { get; set; }
    public DateOnly DeliveryDate { get; set; }
    public DateTime RegisteredAt { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeIdentification { get; set; } = string.Empty;
    public string DeliveredByName { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public DateTime? CancelledAt { get; set; }
    public string? CancelledByName { get; set; }
    public string? CancellationReason { get; set; }
    public List<EmployeeUniformItemDto> Items { get; set; } = [];
}

public class EmployeeUniformItemDto
{
    public Guid Id { get; set; }
    public string Garment { get; set; } = string.Empty;
    public string? Size { get; set; }
    public int Quantity { get; set; }
    public string UsageState { get; set; } = string.Empty;
    public string Condition { get; set; } = string.Empty;
    public bool RequiresReturn { get; set; }
    public string? Notes { get; set; }
    public int ReturnedQuantity { get; set; }
    public int RemainingQuantity { get; set; }
    public List<EmployeeUniformReturnDto> Returns { get; set; } = [];
}

public class EmployeeUniformReturnDto
{
    public Guid Id { get; set; }
    public Guid RequestId { get; set; }
    public DateOnly ReturnDate { get; set; }
    public DateTime RegisteredAt { get; set; }
    public int Quantity { get; set; }
    public string UsageState { get; set; } = string.Empty;
    public string Condition { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string ReceivedByName { get; set; } = string.Empty;
}

public class CreateUniformDeliveryDto
{
    public Guid RequestId { get; set; }
    public DateOnly DeliveryDate { get; set; }
    public string? Notes { get; set; }
    public List<CreateUniformItemDto> Items { get; set; } = [];
}

public class CreateUniformItemDto
{
    public string Garment { get; set; } = string.Empty;
    public string? Size { get; set; }
    public int Quantity { get; set; }
    public string UsageState { get; set; } = "New";
    public string Condition { get; set; } = "Excellent";
    public bool RequiresReturn { get; set; } = true;
    public string? Notes { get; set; }
}

public class CreateUniformReturnDto
{
    public Guid RequestId { get; set; }
    public DateOnly ReturnDate { get; set; }
    public int Quantity { get; set; }
    public string UsageState { get; set; } = "Used";
    public string Condition { get; set; } = "Good";
    public string? Notes { get; set; }
}
