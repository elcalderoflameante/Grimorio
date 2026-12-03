namespace Grimorio.API.Services.VirtualWaiter;

public class VirtualWaiterOptions
{
    public bool Enabled { get; set; }
    public bool AllowPaidRequests { get; set; }
    public string ApiKey { get; set; } = string.Empty;
    public string Model { get; set; } = string.Empty;
    public string ReasoningEffort { get; set; } = string.Empty;
    public int TimeoutSeconds { get; set; } = 20;
    public int DailyRequestLimit { get; set; } = 100;
    public int DailyTableRequestLimit { get; set; } = 30;
    public int SessionTurnLimit { get; set; } = 12;
}
