using System.Security.Claims;
using System.Threading.RateLimiting;

namespace Grimorio.API.Authorization;

public static class OwnPinRateLimit
{
    public const string PolicyName = "own-pin";

    public static RateLimitPartition<string> Partition(HttpContext context) =>
        RateLimitPartition.GetFixedWindowLimiter(
            $"{context.User.FindFirstValue("BranchId")}:{context.User.FindFirstValue(ClaimTypes.NameIdentifier)}",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0,
            });
}
