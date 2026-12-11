using Grimorio.Application.DTOs;
using Grimorio.Infrastructure.Features.TableService.Queries;
using Grimorio.Infrastructure.Persistence;

namespace Grimorio.Infrastructure.Features.Menu;

public static class WebMenuChoices
{
    public static async Task<(Dictionary<Guid, bool> Availability,
        Dictionary<Guid, List<PublicMenuItemModifierGroupDto>> Groups)> LoadAsync(
        GrimorioDbContext db, Guid branchId, List<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0) return (new(), new());
        var items = await MenuRecipeExpansion.LoadMenuItemsWithRecipeAsync(db, branchId, ids, ct);
        var availability = await PublicMenuAvailability.BuildAsync(db, branchId, items, ct);
        return (items.ToDictionary(item => item.Id, item => availability.MenuItems.GetValueOrDefault(item.Id, true)),
            items.ToDictionary(item => item.Id, item => ComboModifierChoices.Groups(item)
                .OrderBy(group => group.DisplayOrder).ThenBy(group => group.Name)
                .Select(group => new PublicMenuItemModifierGroupDto
                {
                    Id = group.Id, Name = group.Name, IsRequired = group.IsRequired,
                    MinSelections = group.MinSelections, MaxSelections = group.MaxSelections,
                    AllowDuplicates = group.AllowDuplicates,
                    Options = group.Options.Where(option => option.IsActive && !option.IsDeleted)
                        .OrderBy(option => option.DisplayOrder).ThenBy(option => option.Name)
                        .Select(option => new PublicMenuItemModifierOptionDto
                        {
                            Id = option.Id, Name = option.Name, PriceDelta = option.PriceDelta,
                            IsAvailable = availability.ModifierOptions.GetValueOrDefault((item.Id, option.Id), true),
                        }).ToList(),
                }).ToList()));
    }
}
