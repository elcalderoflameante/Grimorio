using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Grimorio.API.Controllers;
using Grimorio.API.Services.VirtualWaiter;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.TableService.Queries;
using Grimorio.Application.Features.TableService.Commands;
using Grimorio.API.Notifications;
using Grimorio.Domain.Entities.POS;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

var count = 0;
void Check(bool ok, string description) { if (!ok) throw new Exception(description); count++; }
var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Development", Args = [] });
builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Logging.ClearProviders();
builder.Services.AddControllers().AddApplicationPart(typeof(KioskVirtualWaiterController).Assembly);
builder.Services.AddAuthentication("Checks").AddScheme<AuthenticationSchemeOptions, FakeAuth>("Checks", _ => { });
builder.Services.AddAuthorization(options => options.AddPolicy(AppConstants.Permissions.PosTablesManage,
    policy => policy.RequireClaim(AppConstants.Claims.Permissions, AppConstants.Permissions.PosTablesManage)));
builder.Services.AddRateLimiter(options => options.AddFixedWindowLimiter("kiosk-waiter", limiter => {
    limiter.PermitLimit = 100; limiter.Window = TimeSpan.FromMinutes(1);
}));
var mediator = DispatchProxy.Create<IMediator, FakeMediator>();
var provider = new FakeProvider();
builder.Services.AddSingleton(mediator);
builder.Services.AddSignalR();
builder.Services.AddSingleton<IFcmPushNotificationService, FakePush>();
builder.Services.AddSingleton<IVirtualWaiterProvider>(provider);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.Configure<VirtualWaiterOptions>(options => {
    options.Enabled = true; options.AllowPaidRequests = true; options.ApiKey = "test-never-sent"; options.Model = "fake";
});
builder.Services.AddSingleton<VirtualWaiterConversation>();
await using var app = builder.Build();
app.UseAuthentication(); app.UseAuthorization(); app.UseRateLimiter(); app.MapControllers();
await app.StartAsync();
try {
    var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
    using var client = new HttpClient { BaseAddress = new Uri(address) };
    var root = "/api/kiosk/virtual-waiter";
    Check((await client.GetAsync(root + "/tables")).StatusCode == HttpStatusCode.Unauthorized, "Anonymous blocked");
    client.DefaultRequestHeaders.Add("X-User", "blocked");
    builder.Configuration["Kiosk:Enabled"] = "true";
    Check((await client.GetAsync(root + "/tables")).StatusCode == HttpStatusCode.Forbidden, "Permission required");
    client.DefaultRequestHeaders.Remove("X-User"); client.DefaultRequestHeaders.Add("X-User", "allowed");
    builder.Configuration["Kiosk:Enabled"] = "false";
    Check((await client.GetAsync(root + "/tables")).StatusCode == HttpStatusCode.NotFound, "Disabled by default");
    builder.Configuration["Kiosk:Enabled"] = "true";
    var list = await client.GetStringAsync(root + "/tables?branchId=" + FakeMediator.OtherBranch);
    Check(list.Contains("VIP 1") && !list.Contains("Other") && !list.Contains("Inactive"), "Branch from JWT, inactive and foreign tables filtered");
    Check(!list.Contains("token", StringComparison.OrdinalIgnoreCase), "QR tokens are not returned");
    var contextResponse = await client.GetAsync(root + $"/tables/{FakeMediator.Table}/context");
    var context = await contextResponse.Content.ReadAsStringAsync();
    Check(contextResponse.IsSuccessStatusCode && context.Contains("Ribeye"), "Context uses live menu query");
    Check(contextResponse.Headers.CacheControl?.NoStore == true, "Context no-store");
    Check(!context.Contains("private-fixture-token"), "Context does not leak QR token");
    Check((await client.GetAsync(root + $"/tables/{FakeMediator.OtherTable}/context")).StatusCode == HttpStatusCode.NotFound, "Foreign table rejected");
    Check((await client.GetAsync(root + $"/tables/{FakeMediator.InactiveTable}/context")).StatusCode == HttpStatusCode.NotFound, "Inactive table rejected");
    var turn = new VirtualWaiterTurn { SessionId = Guid.NewGuid(), TurnId = Guid.NewGuid(), Message = "Un ribeye" };
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.OtherTable}/conversation", turn)).StatusCode == HttpStatusCode.NotFound, "Foreign conversation rejected");
    Check(provider.Calls == 0, "Forbidden lookup does not invoke provider");
    var reply = await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/conversation", turn);
    Check(reply.IsSuccessStatusCode && provider.Calls == 1 && provider.TableId == FakeMediator.Table, "Authenticated conversation uses selected scoped table");
    await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/conversation", turn);
    Check(provider.Calls == 1, "Same turn does not invoke provider twice");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/conversation", new { message = new string('a', 401) })).StatusCode == HttpStatusCode.BadRequest, "Messages bounded");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/order", new { })).StatusCode == HttpStatusCode.BadRequest, "Empty order rejected");
    var submission = new { idempotencyKey = Guid.NewGuid(), items = new[] { new { menuItemId = Guid.NewGuid(), quantity = 2, expectedUnitPrice = 11.5 } } };
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.OtherTable}/order", submission)).StatusCode == HttpStatusCode.NotFound, "Foreign order rejected");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/order", submission)).IsSuccessStatusCode, "Reviewed order accepted through existing command");
    Check(FakeMediator.LastOrder?.TableToken == "private-fixture-token" && FakeMediator.LastOrder.Items.Single().Quantity == 2, "Server chooses token and retains quantities");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.OtherTable}/request", new { type = 1 })).StatusCode == HttpStatusCode.NotFound, "Foreign request rejected");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/request", new { type = 99 })).StatusCode == HttpStatusCode.BadRequest, "Unsupported request rejected");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/request", new { type = 1 })).IsSuccessStatusCode, "Service request uses existing notification flow");
    FakeMediator.ActiveRequest = true;
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/request", new { type = 1 })).StatusCode == HttpStatusCode.Conflict, "Active request prevents duplicate submission");
    Check((await client.PostAsJsonAsync($"/api/tableservice/public/table/private-fixture-token/conversation", turn)).StatusCode == HttpStatusCode.NotFound, "Public conversation route removed");
    app.Environment.EnvironmentName = "Production";
    Check((await client.GetAsync(root + "/tables")).StatusCode == HttpStatusCode.NotFound, "Production blocked even with flag enabled");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/conversation", turn)).StatusCode == HttpStatusCode.NotFound, "Production cannot converse");
    Check((await client.PostAsJsonAsync(root + $"/tables/{FakeMediator.Table}/order", submission)).StatusCode == HttpStatusCode.NotFound, "Production cannot submit kiosk orders");
} finally { await app.StopAsync(); }
Console.WriteLine($"{count} kiosk checks passed. Synthetic authentication, mediator and AI; no database or paid requests.");

public class FakeMediator : DispatchProxy
{
    public static PublicCreateDraftOrderCommand? LastOrder;
    public static bool ActiveRequest;
    public static readonly Guid Branch = Guid.Parse("10000000-0000-4000-8000-000000000001");
    public static readonly Guid OtherBranch = Guid.Parse("10000000-0000-4000-8000-000000000002");
    public static readonly Guid Table = Guid.Parse("20000000-0000-4000-8000-000000000001");
    public static readonly Guid OtherTable = Guid.Parse("20000000-0000-4000-8000-000000000002");
    public static readonly Guid InactiveTable = Guid.Parse("20000000-0000-4000-8000-000000000003");
    protected override object? Invoke(MethodInfo? method, object?[]? args) => args?[0] switch {
        GetRestaurantTablesQuery => Task.FromResult(new List<RestaurantTableDto> {
            new() { Id = Table, BranchId = Branch, Code = "VIP 1", IsActive = true, PublicToken = "private-fixture-token" },
            new() { Id = OtherTable, BranchId = OtherBranch, Code = "Other", IsActive = true },
            new() { Id = InactiveTable, BranchId = Branch, Code = "Inactive", IsActive = false },
        }),
        GetRestaurantTableByTokenQuery => Task.FromResult<PublicTableInfoDto?>(new() {
            TableId = Table, IsActive = true, PublicMenuEnabled = true, PublicOrderingEnabled = true,
        }),
        GetPublicTableMenuQuery => Task.FromResult(new PublicTableMenuDto { Items = [new() {
            Id = Guid.NewGuid(), Name = "Ribeye", IsAvailable = true, SaleVisibility = "MenuAndPromotions",
        }] }),
        GetActivePublicTableOrderQuery => Task.FromResult<OrderDto?>(null),
        GetActivePublicTableRequestQuery => Task.FromResult<PublicActiveTableRequestDto?>(ActiveRequest ? new() { Id = Guid.NewGuid(), Status = TableServiceRequestStatus.Pending } : null),
        PublicCreateDraftOrderCommand order => Draft(order),
        PublicCreateTableServiceRequestCommand request => Task.FromResult(new TableServiceRequestDto { Id = Guid.NewGuid(), BranchId = Branch, RestaurantTableId = Table, Type = request.Type }),
        _ => throw new InvalidOperationException("Unexpected command or query"),
    };
    private static Task<PublicDraftOrderResultDto> Draft(PublicCreateDraftOrderCommand order)
    {
        LastOrder = order;
        return Task.FromResult(new PublicDraftOrderResultDto { IsNew = true, Order = new() { Id = Guid.NewGuid(), Number = 1 }, Notification = new() { BranchId = Branch, RestaurantTableId = Table } });
    }
}

sealed class FakePush : IFcmPushNotificationService
{
    public Task<int> SendNewTableRequestAsync(TableServiceRequestDto request, CancellationToken cancellationToken = default) => Task.FromResult(0);
}

sealed class FakeProvider : IVirtualWaiterProvider
{
    public int Calls; public Guid TableId;
    public Task<VirtualWaiterReply> ReplyAsync(string message, VirtualWaiterContext context,
        IReadOnlyList<VirtualWaiterHistory> history, CancellationToken ct)
    {
        Calls++; TableId = context.TableId;
        return Task.FromResult(new VirtualWaiterReply { Kind = "message", Text = "¿En qué término?" });
    }
}

sealed class FakeAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var user = Request.Headers["X-User"].ToString();
        if (user is not ("allowed" or "blocked")) return Task.FromResult(AuthenticateResult.NoResult());
        var claims = new List<Claim> { new(AppConstants.Claims.BranchId, FakeMediator.Branch.ToString()) };
        if (user == "allowed") claims.Add(new(AppConstants.Claims.Permissions, AppConstants.Permissions.PosTablesManage));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme.Name)), Scheme.Name)));
    }
}
