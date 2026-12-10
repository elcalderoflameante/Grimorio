using Grimorio.Application.DTOs;
using MediatR;

namespace Grimorio.Application.Features.Menu.Commands;

// ── Categorías ────────────────────────────────────────────────────────────

public class CreateMenuCategoryCommand : IRequest<MenuCategoryDto>
{
    public Guid BranchId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Color { get; set; }
    public int Order { get; set; }
    public Guid? CostCenterId { get; set; }
}

public class UpdateMenuCategoryCommand : IRequest<MenuCategoryDto>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Color { get; set; }
    public int Order { get; set; }
    public bool IsActive { get; set; }
    public Guid? CostCenterId { get; set; }
}

public class DeleteMenuCategoryCommand : IRequest<bool>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
}

// ── Items ─────────────────────────────────────────────────────────────────

public class CreateMenuItemCommand : IRequest<MenuItemDto>
{
    public bool IsCombo { get; set; }
    public List<UpsertMenuComboComponentDto> ComboComponents { get; set; } = [];
    public Guid BranchId { get; set; }
    public Guid MenuCategoryId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? GeneralName { get; set; }
    public string? Description { get; set; }
    public string? InternalCode { get; set; }
    public string? ImageUrl { get; set; }
    public decimal Price { get; set; }
    public bool? ShowOnWebsite { get; set; }
    public int DisplayOrder { get; set; }
    public string SaleVisibility { get; set; } = "MenuAndPromotions";
    public Guid? StationId { get; set; }
    public Guid? TaxRateId { get; set; }
}

public class UpdateMenuItemCommand : IRequest<MenuItemDto>
{
    public bool? IsCombo { get; set; }
    public List<UpsertMenuComboComponentDto>? ComboComponents { get; set; }
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
    public Guid MenuCategoryId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? GeneralName { get; set; }
    public string? Description { get; set; }
    public string? InternalCode { get; set; }
    public string? ImageUrl { get; set; }
    public decimal Price { get; set; }
    public bool? ShowOnWebsite { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; }
    public bool AvailableForSale { get; set; }
    public string SaleVisibility { get; set; } = "MenuAndPromotions";
    public Guid? StationId { get; set; }
    public Guid? TaxRateId { get; set; }
}

public class DeleteMenuItemCommand : IRequest<bool>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
}

public class UpdateMenuItemImageCommand : IRequest<MenuItemDto>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
    public string? ImageUrl { get; set; }
}

// ── Recipe ────────────────────────────────────────────────────────────────

public class UpsertRecipeCommand : IRequest<List<RecipeIngredientDto>>
{
    public Guid MenuItemId { get; set; }
    public Guid BranchId { get; set; }
    public List<UpsertRecipeIngredientDto> Ingredients { get; set; } = [];
}

public class DeleteRecipeIngredientCommand : IRequest<bool>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
}

public class UpsertSubRecipeCommand : IRequest<SubRecipeDto>
{
    public Guid? Id { get; set; }
    public Guid BranchId { get; set; }
    public UpsertSubRecipeDto SubRecipe { get; set; } = new();
}

public class DeleteSubRecipeCommand : IRequest<bool>
{
    public Guid Id { get; set; }
    public Guid BranchId { get; set; }
}

public class UpsertMenuItemModifiersCommand : IRequest<List<MenuItemModifierGroupDto>>
{
    public Guid MenuItemId { get; set; }
    public Guid BranchId { get; set; }
    public List<UpsertMenuItemModifierGroupDto> Groups { get; set; } = [];
}

// ── Descuento por venta ───────────────────────────────────────────────────

public class UpsertMenuItemPreparationCommand : IRequest<MenuItemPreparationDto>
{
    public Guid MenuItemId { get; set; }
    public Guid BranchId { get; set; }
    public UpsertMenuItemPreparationDto Preparation { get; set; } = new();
}
