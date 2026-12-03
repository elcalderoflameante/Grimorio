using Grimorio.Application.DTOs;

namespace Grimorio.API.Notifications;

public interface IFcmPushNotificationService
{
    Task<int> SendNewTableRequestAsync(TableServiceRequestDto request, CancellationToken cancellationToken = default);
}
