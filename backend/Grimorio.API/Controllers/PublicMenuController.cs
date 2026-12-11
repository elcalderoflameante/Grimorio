using Grimorio.Domain.Entities.Menu;
using Grimorio.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.API.Controllers;

[ApiController, AllowAnonymous, Route("api/menu/public")]
public sealed class PublicMenuController(GrimorioDbContext db, IConfiguration configuration) : ControllerBase
{
    private IQueryable<Grimorio.Domain.Entities.Organization.Branch> PublishedBranches() =>
        db.Branches.AsNoTracking().Where(branch => branch.IsActive && branch.PublicMenuEnabled && !branch.IsDeleted);

    private Guid DefaultBranchId()
    {
        var configured = configuration["PublicMenu:BranchId"];
        if (Guid.TryParse(configured, out var id) && id != Guid.Empty) return id;
        return Guid.TryParse(configuration["LoyaltyWhatsApp:PublicBranchId"], out id) ? id : Guid.Empty;
    }

    [HttpGet("branches")]
    public async Task<IActionResult> GetBranches(CancellationToken ct)
    {
        var preferred = DefaultBranchId();
        var branches = await PublishedBranches()
            .OrderByDescending(branch => branch.Id == preferred).ThenBy(branch => branch.Name).ThenBy(branch => branch.Id)
            .Select(branch => new { branch.Id, branch.Name, branch.Address, branch.Latitude, branch.Longitude, branch.WebOrderingEnabled, branch.DeliveryRatesJson })
            .ToListAsync(ct);
        return Ok(new { DefaultBranchId = branches.FirstOrDefault()?.Id, Branches = branches.Select(branch => new
        {
            branch.Id, branch.Name, branch.Address, branch.Latitude, branch.Longitude, branch.WebOrderingEnabled,
            DeliveryRates = branch.WebOrderingEnabled
                ? System.Text.Json.JsonSerializer.Deserialize<List<Grimorio.Domain.Entities.Organization.DeliveryRate>>(branch.DeliveryRatesJson) ?? []
                : [],
        }) });
    }

    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] Guid? branchId, CancellationToken ct)
    {
        var preferred = DefaultBranchId();
        var published = PublishedBranches();
        var selected = branchId ?? await published
            .OrderByDescending(branch => branch.Id == preferred).ThenBy(branch => branch.Name).ThenBy(branch => branch.Id)
            .Select(branch => (Guid?)branch.Id).FirstOrDefaultAsync(ct);

        if (selected is null) return Ok(Array.Empty<object>());
        if (branchId.HasValue && !await published.AnyAsync(branch => branch.Id == selected, ct))
            return NotFound();

        var items = await db.MenuItems.AsNoTracking()
            .Where(item => item.BranchId == selected && item.ShowOnWebsite && item.IsActive && !item.IsDeleted
                && item.SaleVisibility == MenuItemSaleVisibility.MenuAndPromotions
                && item.Category != null && item.Category.BranchId == selected
                && item.Category.IsActive && !item.Category.IsDeleted)
            .OrderBy(item => item.Category!.Order).ThenBy(item => item.Category!.Name)
            .ThenBy(item => item.DisplayOrder).ThenBy(item => item.Name).ThenBy(item => item.Id)
            .Select(item => new
            {
                item.Id,
                item.Name,
                item.Description,
                item.ImageUrl,
                item.Price,
                Category = item.Category!.Name,
                item.AvailableForSale,
            })
            .ToListAsync(ct);
        var choices = await Grimorio.Infrastructure.Features.Menu.WebMenuChoices.LoadAsync(
            db, selected.Value, items.Where(item => item.AvailableForSale).Select(item => item.Id).ToList(), ct);
        return Ok(items.Select(item => new
        {
            item.Id, item.Name, item.Description, item.ImageUrl, item.Price, item.Category,
            AvailableForSale = item.AvailableForSale && choices.Availability.GetValueOrDefault(item.Id, false),
            ModifierGroups = choices.Groups.GetValueOrDefault(item.Id) ?? [],
        }));
    }
}
