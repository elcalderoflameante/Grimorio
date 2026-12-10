using Grimorio.Domain.Entities.Menu;
using Grimorio.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.API.Controllers;

[ApiController, AllowAnonymous, Route("api/menu/public")]
public sealed class PublicMenuController(GrimorioDbContext db, IConfiguration configuration) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var branchSetting = configuration["PublicMenu:BranchId"] ?? configuration["LoyaltyWhatsApp:PublicBranchId"];
        if (!Guid.TryParse(branchSetting, out var branchId) || branchId == Guid.Empty)
            return StatusCode(StatusCodes.Status503ServiceUnavailable);

        var items = await db.MenuItems.AsNoTracking()
            .Where(item => item.BranchId == branchId && item.ShowOnWebsite && item.IsActive && !item.IsDeleted
                && item.SaleVisibility == MenuItemSaleVisibility.MenuAndPromotions
                && item.Category != null && item.Category.BranchId == branchId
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
        return Ok(items);
    }
}
