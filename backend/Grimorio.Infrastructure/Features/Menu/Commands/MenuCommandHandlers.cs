using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Menu.Commands;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Infrastructure.Features.Menu;
using Grimorio.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Menu.Commands;

public class CreateMenuCategoryHandler : IRequestHandler<CreateMenuCategoryCommand, MenuCategoryDto>
{
    private readonly GrimorioDbContext _db;
    public CreateMenuCategoryHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuCategoryDto> Handle(CreateMenuCategoryCommand req, CancellationToken ct)
    {
        if (req.CostCenterId.HasValue)
        {
            var exists = await _db.CostCenters.AnyAsync(x => x.Id == req.CostCenterId.Value && x.BranchId == req.BranchId, ct);
            if (!exists) throw new InvalidOperationException("Centro de costo no válido.");
        }

        var cat = new MenuCategory
        {
            BranchId = req.BranchId, Name = req.Name, Description = req.Description,
            Color = req.Color, Order = req.Order, CostCenterId = req.CostCenterId,
        };
        _db.MenuCategories.Add(cat);
        await _db.SaveChangesAsync(ct);
        return new MenuCategoryDto { Id = cat.Id, Name = cat.Name, Description = cat.Description, Color = cat.Color, Order = cat.Order, IsActive = cat.IsActive, CostCenterId = cat.CostCenterId };
    }
}

public class UpdateMenuCategoryHandler : IRequestHandler<UpdateMenuCategoryCommand, MenuCategoryDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateMenuCategoryHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuCategoryDto> Handle(UpdateMenuCategoryCommand req, CancellationToken ct)
    {
        var cat = await _db.MenuCategories.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Categoría no encontrada");
        if (req.CostCenterId.HasValue)
        {
            var exists = await _db.CostCenters.AnyAsync(x => x.Id == req.CostCenterId.Value && x.BranchId == req.BranchId, ct);
            if (!exists) throw new InvalidOperationException("Centro de costo no válido.");
        }

        cat.Name = req.Name; cat.Description = req.Description;
        cat.Color = req.Color; cat.Order = req.Order; cat.IsActive = req.IsActive;
        cat.CostCenterId = req.CostCenterId;
        await _db.SaveChangesAsync(ct);
        var costCenterName = cat.CostCenterId.HasValue
            ? (await _db.CostCenters.FindAsync([cat.CostCenterId.Value], ct))?.Name
            : null;
        return new MenuCategoryDto { Id = cat.Id, Name = cat.Name, Description = cat.Description, Color = cat.Color, Order = cat.Order, IsActive = cat.IsActive, CostCenterId = cat.CostCenterId, CostCenterName = costCenterName };
    }
}

public class DeleteMenuCategoryHandler : IRequestHandler<DeleteMenuCategoryCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeleteMenuCategoryHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeleteMenuCategoryCommand req, CancellationToken ct)
    {
        var cat = await _db.MenuCategories.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Categoría no encontrada");
        cat.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

public class CreateItemMenuHandler : IRequestHandler<CreateMenuItemCommand, MenuItemDto>
{
    private readonly GrimorioDbContext _db;
    public CreateItemMenuHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuItemDto> Handle(CreateMenuItemCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({req.BranchId.ToString()}), 7301)", ct);
        var item = new MenuItem
        {
            BranchId = req.BranchId, MenuCategoryId = req.MenuCategoryId,
            Name = MenuMapper.NormalizeRequiredName(req.Name, "nombre tematico"),
            GeneralName = MenuMapper.NormalizeGeneralName(req.GeneralName, req.Name),
            Description = req.Description,
            ImageUrl = req.ImageUrl, Price = req.Price,
            DisplayOrder = req.DisplayOrder, ShowOnWebsite = req.ShowOnWebsite ?? false,
            SaleVisibility = MenuMapper.ParseSaleVisibility(req.SaleVisibility),
            StationId = req.StationId, TaxRateId = req.TaxRateId,
        };
        item.InternalCode = await MenuMapper.ResolveInternalCodeAsync(
            _db, req.BranchId, item.Id, req.InternalCode, ct);
        _db.MenuItems.Add(item);
        await MenuComboDefinition.ApplyAsync(_db, item, req.IsCombo, req.ComboComponents, ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var cat = await _db.MenuCategories.FindAsync([req.MenuCategoryId], ct);
        var est = req.StationId.HasValue ? await _db.WorkStations.FindAsync([req.StationId.Value], ct) : null;
        var tax = req.TaxRateId.HasValue ? await _db.TaxRates.FindAsync([req.TaxRateId.Value], ct) : null;
        return MenuMapper.MapItem(item, cat?.Name ?? string.Empty, cat?.Color, 0, est?.Name, tax);
    }
}

public class UpdateItemMenuHandler : IRequestHandler<UpdateMenuItemCommand, MenuItemDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateItemMenuHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuItemDto> Handle(UpdateMenuItemCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({req.BranchId.ToString()}), 7301)", ct);
        var item = await _db.MenuItems
            .Include(x => x.ComboComponents.Where(c => !c.IsDeleted)).ThenInclude(c => c.ComponentItem)!.ThenInclude(c => c!.Station)
            .Include(x => x.Category)
            .Include(x => x.Station)
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Item no encontrado");

        item.MenuCategoryId = req.MenuCategoryId;
        item.Name = MenuMapper.NormalizeRequiredName(req.Name, "nombre tematico");
        item.GeneralName = MenuMapper.NormalizeGeneralName(req.GeneralName, req.Name);
        item.Description = req.Description;
        item.InternalCode = await MenuMapper.ResolveInternalCodeAsync(
            _db, req.BranchId, item.Id, req.InternalCode, ct);
        item.Price = req.Price; item.IsActive = req.IsActive;
        item.DisplayOrder = req.DisplayOrder;
        item.ShowOnWebsite = req.ShowOnWebsite ?? item.ShowOnWebsite;
        item.AvailableForSale = req.AvailableForSale;
        item.SaleVisibility = MenuMapper.ParseSaleVisibility(req.SaleVisibility);
        item.StationId = req.StationId;
        item.TaxRateId = req.TaxRateId;
        await MenuComboDefinition.ApplyAsync(_db, item, req.IsCombo ?? item.IsCombo, req.ComboComponents, ct);
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        string? stationName = item.StationId.HasValue
            ? (await _db.WorkStations.FindAsync([item.StationId.Value], ct))?.Name
            : null;
        var taxRate = item.TaxRateId.HasValue ? await _db.TaxRates.FindAsync([item.TaxRateId.Value], ct) : null;
        return MenuMapper.MapItem(item, item.Category?.Name ?? string.Empty, item.Category?.Color, 0, stationName, taxRate);
    }
}

public class UpdateMenuItemImageHandler : IRequestHandler<UpdateMenuItemImageCommand, MenuItemDto>
{
    private readonly GrimorioDbContext _db;
    public UpdateMenuItemImageHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuItemDto> Handle(UpdateMenuItemImageCommand req, CancellationToken ct)
    {
        var item = await _db.MenuItems
            .Include(x => x.ComboComponents.Where(c => !c.IsDeleted)).ThenInclude(c => c.ComponentItem)!.ThenInclude(c => c!.Station)
            .Include(x => x.Category)
            .Include(x => x.Station)
            .Include(x => x.TaxRate)
            .FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Item no encontrado");

        item.ImageUrl = req.ImageUrl;
        await _db.SaveChangesAsync(ct);

        return MenuMapper.MapItem(
            item,
            item.Category?.Name ?? string.Empty,
            item.Category?.Color,
            item.Recipe.Count(r => !r.IsDeleted),
            item.Station?.Name,
            item.TaxRate);
    }
}

public class DeleteItemMenuHandler : IRequestHandler<DeleteMenuItemCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeleteItemMenuHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeleteMenuItemCommand req, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({req.BranchId.ToString()}), 7301)", ct);
        if (await _db.MenuComboComponents.AnyAsync(x => x.ComponentItemId == req.Id && !x.IsDeleted && !x.Combo!.IsDeleted, ct))
            throw new InvalidOperationException("Este plato forma parte de un combo. Retiralo de sus componentes antes de eliminarlo.");
        var item = await _db.MenuItems.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Item no encontrado");
        if (await _db.OrderItems.IgnoreQueryFilters().AnyAsync(x => x.BranchId == req.BranchId && x.MenuItemId == item.Id, ct)
            || await _db.OrderItemPreparationTasks.IgnoreQueryFilters().AnyAsync(x => x.BranchId == req.BranchId && x.ComponentItemId == item.Id, ct))
            throw new InvalidOperationException("Este item ya tiene pedidos o ventas. Desactivalo para conservar sus referencias e historial.");
        item.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}

public class UpsertRecipeHandler : IRequestHandler<UpsertRecipeCommand, List<RecipeIngredientDto>>
{
    private readonly GrimorioDbContext _db;
    public UpsertRecipeHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<RecipeIngredientDto>> Handle(UpsertRecipeCommand req, CancellationToken ct)
    {
        var itemExists = await _db.MenuItems.AnyAsync(x => x.Id == req.MenuItemId && x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (!itemExists) throw new KeyNotFoundException("Item no encontrado");
        if (await _db.MenuItems.AnyAsync(x => x.Id == req.MenuItemId && x.IsCombo, ct))
            throw new InvalidOperationException("Los combos utilizan las recetas de sus componentes y no admiten una receta propia.");

        var existentes = await _db.RecipeIngredients
            .Where(x => x.MenuItemId == req.MenuItemId && x.BranchId == req.BranchId)
            .ToListAsync(ct);
        foreach (var e in existentes) e.IsDeleted = true;

        foreach (var ing in req.Ingredients)
        {
            if (ing.Quantity <= 0) throw new InvalidOperationException("La cantidad de la receta debe ser mayor a cero.");
            var type = Enum.TryParse<RecipeIngredientType>(ing.Type, true, out var parsedType)
                ? parsedType
                : RecipeIngredientType.Article;

            if (type == RecipeIngredientType.Article && !ing.ArticleId.HasValue)
                throw new InvalidOperationException("Seleccione un artículo para el ingrediente.");
            if (type == RecipeIngredientType.SubRecipe && !ing.SubRecipeId.HasValue)
                throw new InvalidOperationException("Seleccione una subreceta.");

            var recipeIng = new RecipeIngredient
            {
                BranchId = req.BranchId, MenuItemId = req.MenuItemId,
                Type = type,
                ArticleId = type == RecipeIngredientType.Article ? ing.ArticleId : null,
                SubRecipeId = type == RecipeIngredientType.SubRecipe ? ing.SubRecipeId : null,
                UnitId = ing.UnitId,
                Quantity = ing.Quantity, Notes = ing.Notes,
            };
            _db.RecipeIngredients.Add(recipeIng);
        }
        await _db.SaveChangesAsync(ct);

        var result = await _db.RecipeIngredients
            .Include(r => r.Article)
            .Include(r => r.SubRecipe)
            .Include(r => r.Unit)
            .Where(r => r.MenuItemId == req.MenuItemId && r.BranchId == req.BranchId && !r.IsDeleted)
            .ToListAsync(ct);

        return result.Select(MenuMapper.MapRecipeIngredient).ToList();
    }
}

public class UpsertSubRecipeHandler : IRequestHandler<UpsertSubRecipeCommand, SubRecipeDto>
{
    private readonly GrimorioDbContext _db;
    public UpsertSubRecipeHandler(GrimorioDbContext db) => _db = db;

    public async Task<SubRecipeDto> Handle(UpsertSubRecipeCommand req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.SubRecipe.Name))
            throw new InvalidOperationException("La subreceta requiere nombre.");
        if (req.SubRecipe.OutputQuantity <= 0)
            throw new InvalidOperationException("El rendimiento debe ser mayor a cero.");
        if (req.SubRecipe.Ingredients.Count == 0)
            throw new InvalidOperationException("La subreceta requiere al menos un insumo.");

        var subRecipe = req.Id.HasValue
            ? await _db.SubRecipes
                .Include(x => x.Ingredients)
                .FirstOrDefaultAsync(x => x.Id == req.Id.Value && x.BranchId == req.BranchId, ct)
            : null;

        if (req.Id.HasValue && subRecipe is null)
            throw new KeyNotFoundException("Subreceta no encontrada");

        if (subRecipe is null)
        {
            subRecipe = new SubRecipe { BranchId = req.BranchId };
            _db.SubRecipes.Add(subRecipe);
        }

        subRecipe.IsDeleted = false;
        subRecipe.Name = req.SubRecipe.Name.Trim();
        subRecipe.Description = req.SubRecipe.Description?.Trim();
        subRecipe.OutputQuantity = req.SubRecipe.OutputQuantity;
        subRecipe.OutputUnitId = req.SubRecipe.OutputUnitId;
        subRecipe.IsActive = req.SubRecipe.IsActive;

        foreach (var existing in subRecipe.Ingredients.Where(x => !x.IsDeleted))
            existing.IsDeleted = true;

        foreach (var ingredient in req.SubRecipe.Ingredients)
        {
            if (ingredient.Quantity <= 0)
                throw new InvalidOperationException("La cantidad de los insumos debe ser mayor a cero.");

            _db.SubRecipeIngredients.Add(new SubRecipeIngredient
            {
                BranchId = req.BranchId,
                SubRecipeId = subRecipe.Id,
                ArticleId = ingredient.ArticleId,
                UnitId = ingredient.UnitId,
                Quantity = ingredient.Quantity,
                Notes = ingredient.Notes?.Trim(),
            });
        }

        await _db.SaveChangesAsync(ct);

        var result = await _db.SubRecipes
            .AsNoTracking()
            .Include(x => x.OutputUnit)
            .Include(x => x.Ingredients.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.Article)
            .Include(x => x.Ingredients.Where(i => !i.IsDeleted))
                .ThenInclude(i => i.Unit)
            .FirstAsync(x => x.Id == subRecipe.Id, ct);

        return MenuMapper.MapSubRecipe(result);
    }
}

public class DeleteSubRecipeHandler : IRequestHandler<DeleteSubRecipeCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeleteSubRecipeHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeleteSubRecipeCommand req, CancellationToken ct)
    {
        var inUse = await _db.RecipeIngredients.AnyAsync(x =>
            x.BranchId == req.BranchId && !x.IsDeleted && x.SubRecipeId == req.Id, ct);
        if (inUse) throw new InvalidOperationException("No se puede eliminar una subreceta usada en platos.");

        var subRecipe = await _db.SubRecipes.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Subreceta no encontrada");
        subRecipe.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

public class DeleteRecipeIngredientHandler : IRequestHandler<DeleteRecipeIngredientCommand, bool>
{
    private readonly GrimorioDbContext _db;
    public DeleteRecipeIngredientHandler(GrimorioDbContext db) => _db = db;

    public async Task<bool> Handle(DeleteRecipeIngredientCommand req, CancellationToken ct)
    {
        var ing = await _db.RecipeIngredients.FirstOrDefaultAsync(x => x.Id == req.Id && x.BranchId == req.BranchId, ct)
            ?? throw new KeyNotFoundException("Ingrediente no encontrado");
        ing.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}

public class UpsertMenuItemModifiersHandler : IRequestHandler<UpsertMenuItemModifiersCommand, List<MenuItemModifierGroupDto>>
{
    private readonly GrimorioDbContext _db;
    public UpsertMenuItemModifiersHandler(GrimorioDbContext db) => _db = db;

    public async Task<List<MenuItemModifierGroupDto>> Handle(UpsertMenuItemModifiersCommand req, CancellationToken ct)
    {
        if (await _db.MenuItems.AnyAsync(x => x.Id == req.MenuItemId && x.BranchId == req.BranchId && x.IsCombo, ct))
            throw new InvalidOperationException("Los combos fijos no admiten modificadores propios.");
        var itemExists = await _db.MenuItems
            .AnyAsync(x => x.Id == req.MenuItemId && x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (!itemExists)
            throw new KeyNotFoundException("Item no encontrado");

        foreach (var groupDto in req.Groups)
        {
            if (string.IsNullOrWhiteSpace(groupDto.Name))
                throw new InvalidOperationException("El grupo de opciones requiere nombre.");
            if (groupDto.MaxSelections < 1)
                throw new InvalidOperationException("El máximo de selecciones debe ser mayor a cero.");
            if (groupDto.MinSelections < 0 || groupDto.MinSelections > groupDto.MaxSelections)
                throw new InvalidOperationException("El mínimo de selecciones no puede superar el máximo.");
            if (groupDto.IsRequired && groupDto.MinSelections == 0)
                groupDto.MinSelections = 1;
            if (groupDto.Options.Count == 0)
                throw new InvalidOperationException($"El grupo {groupDto.Name} requiere opciones.");
        }

        var existingGroups = await _db.MenuItemModifierGroups
            .Include(g => g.Options)
            .Where(g => g.MenuItemId == req.MenuItemId && g.BranchId == req.BranchId && !g.IsDeleted)
            .ToListAsync(ct);

        foreach (var group in req.Groups)
        {
            group.Id ??= Guid.NewGuid();
            foreach (var option in group.Options) option.Id ??= Guid.NewGuid();
        }
        var suppliedIds = req.Groups.Where(g => g.Id.HasValue).Select(g => g.Id!.Value).ToList();
        var suppliedOptionIds = req.Groups.SelectMany(g => g.Options).Where(o => o.Id.HasValue).Select(o => o.Id!.Value).ToList();
        if (suppliedIds.Contains(Guid.Empty) || suppliedOptionIds.Contains(Guid.Empty)
            || suppliedIds.Distinct().Count() != suppliedIds.Count || suppliedOptionIds.Distinct().Count() != suppliedOptionIds.Count
            || await _db.MenuItemModifierGroups.AnyAsync(g => suppliedIds.Contains(g.Id)
                && (g.MenuItemId != req.MenuItemId || g.BranchId != req.BranchId || g.IsDeleted), ct)
            || await _db.MenuItemModifierOptions.AnyAsync(o => suppliedOptionIds.Contains(o.Id)
                && (o.BranchId != req.BranchId || o.IsDeleted || !suppliedIds.Contains(o.ModifierGroupId)), ct)
            || req.Groups.Any(g => g.Options.Any(o => existingGroups.Any(old => old.Id != g.Id && old.Options.Any(option => option.Id == o.Id)))))
            throw new InvalidOperationException("Los identificadores de las opciones no corresponden a este plato.");

        foreach (var group in req.Groups)
        {
            if (!group.QuantitySourceGroupId.HasValue)
            {
                if (group.QuantityRules.Count > 0) throw new InvalidOperationException("Selecciona el grupo que determina la cantidad.");
                continue;
            }
            var source = req.Groups.SingleOrDefault(g => g.Id == group.QuantitySourceGroupId);
            if (source is null || source.Id == group.Id || !source.IsActive || source.QuantitySourceGroupId.HasValue
                || source.MaxSelections != 1 || (!source.IsRequired && source.MinSelections != 1) || source.AllowDuplicates)
                throw new InvalidOperationException("La cantidad debe depender de un grupo obligatorio de una sola opcion, sin dependencias circulares.");
            var sourceIds = source.Options.Where(o => o.IsActive).Select(o => o.Id!.Value).ToHashSet();
            if (sourceIds.Count == 0 || group.QuantityRules.Count != sourceIds.Count
                || group.QuantityRules.Select(r => r.SourceOptionId).Distinct().Count() != sourceIds.Count
                || group.QuantityRules.Any(r => !sourceIds.Contains(r.SourceOptionId) || r.Quantity <= 0 || Math.Round(r.Quantity, 4) != r.Quantity)
                || group.Options.Any(o => o.IsActive && (!o.ArticleId.HasValue || !o.UnitId.HasValue)))
                throw new InvalidOperationException("Configura una cantidad mayor a cero para cada tamano y un articulo con unidad en cada opcion dependiente.");
            var optionUnits = group.Options.Where(o => o.IsActive).Select(o => o.UnitId).Distinct().Count();
            if (optionUnits != 1) throw new InvalidOperationException("Las opciones con cantidad segun tamano deben utilizar la misma unidad.");
        }

        var consumption = req.Groups.SelectMany(g => g.Options).SelectMany(o =>
            o.AdditionalIngredients.Concat(o.ArticleId.HasValue && o.UnitId.HasValue
                ? [new ModifierIngredient(o.ArticleId.Value, o.UnitId.Value, o.Quantity)] : [])).ToList();
        if (req.Groups.SelectMany(g => g.Options).Any(o => o.AdditionalIngredients.Count > 20)
            || consumption.Any(i => i.ArticleId == Guid.Empty || i.UnitId == Guid.Empty || i.Quantity <= 0))
            throw new InvalidOperationException("Revisa los consumos adicionales: articulo, unidad y cantidad mayor a cero (maximo 20).");
        var articleIds = consumption.Select(i => i.ArticleId).Distinct().ToList();
        var articles = await _db.InventoryArticles.Where(a => a.BranchId == req.BranchId && !a.IsDeleted && a.IsActive && articleIds.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, ct);
        var units = await _db.MeasurementUnits.Where(u => u.BranchId == req.BranchId && !u.IsDeleted)
            .Select(u => u.Id).ToListAsync(ct);
        var conversions = await _db.UnitConversions.Where(c => c.BranchId == req.BranchId && !c.IsDeleted)
            .Select(c => new UnitConversionInfo(c.OriginUnitId, c.DestinationUnitId, c.Factor)).ToListAsync(ct);
        if (consumption.Any(i => !articles.TryGetValue(i.ArticleId, out var article) || !units.Contains(i.UnitId)
            || MenuRecipeExpansion.ConvertQuantity(i.Quantity, i.UnitId, article.BaseUnitId, conversions) <= 0))
            throw new InvalidOperationException("Un consumo de la opcion tiene articulo, unidad o conversion no disponible en esta sucursal.");

        foreach (var existing in existingGroups)
        {
            existing.IsDeleted = true;
            foreach (var option in existing.Options.Where(o => !o.IsDeleted))
                option.IsDeleted = true;
        }

        foreach (var groupDto in req.Groups)
        {
            var group = existingGroups.FirstOrDefault(g => g.Id == groupDto.Id);
            if (group is null)
            {
                group = new MenuItemModifierGroup { Id = groupDto.Id!.Value, BranchId = req.BranchId, MenuItemId = req.MenuItemId };
                _db.MenuItemModifierGroups.Add(group);
            }
            group.IsDeleted = false;
            group.Name = groupDto.Name.Trim();
            group.MinSelections = groupDto.MinSelections;
            group.MaxSelections = groupDto.MaxSelections;
            group.IsRequired = groupDto.IsRequired;
            group.AllowDuplicates = groupDto.AllowDuplicates;
            group.DisplayOrder = groupDto.DisplayOrder;
            group.IsActive = groupDto.IsActive;
            group.QuantitySourceGroupId = groupDto.QuantitySourceGroupId;
            group.QuantityRules = groupDto.QuantityRules;

            foreach (var optionDto in groupDto.Options)
            {
                if (string.IsNullOrWhiteSpace(optionDto.Name))
                    throw new InvalidOperationException($"Una opción del grupo {groupDto.Name} no tiene nombre.");
                if (optionDto.ArticleId.HasValue && (!optionDto.UnitId.HasValue || optionDto.Quantity <= 0))
                    throw new InvalidOperationException($"La opción {optionDto.Name} requiere unidad y cantidad para inventario.");

                var option = group.Options.FirstOrDefault(o => o.Id == optionDto.Id);
                if (option is null)
                {
                    option = new MenuItemModifierOption { Id = optionDto.Id!.Value, BranchId = req.BranchId, ModifierGroupId = group.Id };
                    _db.MenuItemModifierOptions.Add(option);
                }
                option.IsDeleted = false;
                option.Name = optionDto.Name.Trim();
                option.ArticleId = optionDto.ArticleId;
                option.UnitId = optionDto.UnitId;
                option.Quantity = optionDto.Quantity;
                option.PriceDelta = optionDto.PriceDelta;
                option.DisplayOrder = optionDto.DisplayOrder;
                option.IsActive = optionDto.IsActive;
                option.AdditionalIngredients = optionDto.AdditionalIngredients;
            }
        }

        await _db.SaveChangesAsync(ct);

        var groups = await _db.MenuItemModifierGroups
            .AsNoTracking()
            .Include(g => g.Options.Where(o => !o.IsDeleted))
                .ThenInclude(o => o.Article)
            .Include(g => g.Options.Where(o => !o.IsDeleted))
                .ThenInclude(o => o.Unit)
            .Where(g => g.MenuItemId == req.MenuItemId && g.BranchId == req.BranchId && !g.IsDeleted)
            .OrderBy(g => g.DisplayOrder).ThenBy(g => g.Name)
            .ToListAsync(ct);

        return MenuMapper.MapModifierGroups(groups);
    }
}

public class UpsertMenuItemPreparationHandler : IRequestHandler<UpsertMenuItemPreparationCommand, MenuItemPreparationDto>
{
    private readonly GrimorioDbContext _db;
    public UpsertMenuItemPreparationHandler(GrimorioDbContext db) => _db = db;

    public async Task<MenuItemPreparationDto> Handle(UpsertMenuItemPreparationCommand req, CancellationToken ct)
    {
        var itemExists = await _db.MenuItems
            .AnyAsync(x => x.Id == req.MenuItemId && x.BranchId == req.BranchId && !x.IsDeleted, ct);
        if (!itemExists)
            throw new KeyNotFoundException("Item no encontrado");

        var validSteps = req.Preparation.Steps
            .Where(x => !string.IsNullOrWhiteSpace(x.Instructions))
            .OrderBy(x => x.StepNumber)
            .ToList();

        for (var i = 0; i < validSteps.Count; i++)
            validSteps[i].StepNumber = i + 1;

        var preparation = await _db.MenuItemPreparations
            .Include(x => x.Steps)
            .FirstOrDefaultAsync(x => x.MenuItemId == req.MenuItemId && x.BranchId == req.BranchId, ct);

        if (preparation is null)
        {
            preparation = new MenuItemPreparation
            {
                BranchId = req.BranchId,
                MenuItemId = req.MenuItemId,
            };
            _db.MenuItemPreparations.Add(preparation);
        }

        preparation.IsDeleted = false;
        preparation.EstimatedMinutes = req.Preparation.EstimatedMinutes;
        preparation.Yield = req.Preparation.Yield?.Trim();
        preparation.Temperature = req.Preparation.Temperature?.Trim();
        preparation.Presentation = req.Preparation.Presentation?.Trim();
        preparation.Notes = req.Preparation.Notes?.Trim();

        foreach (var existingStep in preparation.Steps.Where(x => !x.IsDeleted))
            existingStep.IsDeleted = true;

        foreach (var stepDto in validSteps)
        {
            _db.MenuItemPreparationSteps.Add(new MenuItemPreparationStep
            {
                BranchId = req.BranchId,
                MenuItemPreparationId = preparation.Id,
                StepNumber = stepDto.StepNumber,
                Instructions = stepDto.Instructions.Trim(),
                EstimatedMinutes = stepDto.EstimatedMinutes,
                Temperature = stepDto.Temperature?.Trim(),
                IsCritical = stepDto.IsCritical,
            });
        }

        await _db.SaveChangesAsync(ct);

        var result = await _db.MenuItemPreparations
            .AsNoTracking()
            .Include(x => x.Steps.Where(s => !s.IsDeleted))
            .FirstAsync(x => x.Id == preparation.Id, ct);

        return MenuMapper.MapPreparation(result);
    }
}

internal static class MenuMapper
{
    internal static string NormalizeRequiredName(string? value, string fieldName)
    {
        var normalized = value?.Trim();
        if (string.IsNullOrWhiteSpace(normalized))
            throw new InvalidOperationException($"El {fieldName} es obligatorio.");
        if (normalized.Length > 150)
            throw new InvalidOperationException($"El {fieldName} admite maximo 150 caracteres.");
        return normalized;
    }

    internal static string NormalizeGeneralName(string? generalName, string thematicName)
    {
        var value = string.IsNullOrWhiteSpace(generalName) ? thematicName : generalName;
        return NormalizeRequiredName(value, "nombre general");
    }

    internal static async Task<string> ResolveInternalCodeAsync(
        GrimorioDbContext db,
        Guid branchId,
        Guid itemId,
        string? requestedCode,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(requestedCode))
        {
            var id = itemId.ToString("N").ToUpperInvariant();
            for (var offset = 0; offset <= 24; offset += 6)
            {
                var generatedCode = $"M-{id.Substring(offset, 6)}";
                if (!await InternalCodeExistsAsync(db, branchId, itemId, generatedCode, ct))
                    return generatedCode;
            }

            while (true)
            {
                var generatedCode = $"M-{Guid.NewGuid():N}"[..8].ToUpperInvariant();
                if (!await InternalCodeExistsAsync(db, branchId, itemId, generatedCode, ct))
                    return generatedCode;
            }
        }

        var code = requestedCode.Trim().ToUpperInvariant();

        if (code.Length > 25)
            throw new InvalidOperationException("El codigo interno admite maximo 25 caracteres.");

        if (await InternalCodeExistsAsync(db, branchId, itemId, code, ct))
            throw new InvalidOperationException($"El codigo interno {code} ya esta asignado a otro item.");

        return code;
    }

    private static Task<bool> InternalCodeExistsAsync(
        GrimorioDbContext db,
        Guid branchId,
        Guid itemId,
        string code,
        CancellationToken ct) =>
        db.MenuItems.AnyAsync(x =>
            x.BranchId == branchId
            && x.Id != itemId
            && x.InternalCode != null
            && x.InternalCode.ToUpper() == code,
            ct);

    internal static MenuItemSaleVisibility ParseSaleVisibility(string value)
    {
        if (!Enum.TryParse<MenuItemSaleVisibility>(value, true, out var visibility)
            || !Enum.IsDefined(visibility))
        {
            throw new InvalidOperationException("La visibilidad de venta no es valida.");
        }

        return visibility;
    }

    internal static MenuItemDto MapItem(MenuItem item, string categoryName, string? categoriaColor,
        int totalIngredients = 0, string? stationName = null,
        Grimorio.Domain.Entities.Billing.TaxRate? taxRate = null) =>
        new()
        {
            Id = item.Id, MenuCategoryId = item.MenuCategoryId,
            IsCombo = item.IsCombo, ComboComponents = MenuComboDefinition.Map(item),
            CategoryName = categoryName, CategoryColor = categoriaColor,
            Name = item.Name, GeneralName = item.GeneralName, Description = item.Description,
            InternalCode = item.InternalCode, ImageUrl = item.ImageUrl, Price = item.Price,
            DisplayOrder = item.DisplayOrder, ShowOnWebsite = item.ShowOnWebsite,
            IsActive = item.IsActive, AvailableForSale = item.AvailableForSale,
            SaleVisibility = item.SaleVisibility.ToString(),
            TotalIngredients = totalIngredients,
            StationId = item.StationId, StationName = stationName,
            TaxRateId = item.TaxRateId,
            TaxRateName = taxRate?.Name ?? item.TaxRate?.Name,
            TaxRatePercentage = taxRate?.Percentage ?? item.TaxRate?.Percentage,
            TaxRateSriCode = taxRate?.SriCode ?? item.TaxRate?.SriCode,
            HasModifiers = ComboModifierChoices.Groups(item).Any(),
            ModifierGroups = MapModifierGroups(ComboModifierChoices.Groups(item)
                .Where(g => !g.IsDeleted && g.IsActive)
                .OrderBy(g => g.DisplayOrder)
                .ThenBy(g => g.Name)
                .ToList()),
        };

    internal static List<MenuItemModifierGroupDto> MapModifierGroups(IEnumerable<MenuItemModifierGroup> groups) =>
        groups.Select(g => new MenuItemModifierGroupDto
        {
            Id = g.Id,
            MenuItemId = g.MenuItemId,
            Name = g.Name,
            MinSelections = g.MinSelections,
            QuantitySourceGroupId = g.QuantitySourceGroupId,
            QuantityRules = g.QuantityRules,
            MaxSelections = g.MaxSelections,
            IsRequired = g.IsRequired,
            AllowDuplicates = g.AllowDuplicates,
            DisplayOrder = g.DisplayOrder,
            IsActive = g.IsActive,
            Options = g.Options
                .Where(o => !o.IsDeleted && o.IsActive)
                .OrderBy(o => o.DisplayOrder)
                .ThenBy(o => o.Name)
                .Select(o => new MenuItemModifierOptionDto
                {
                    Id = o.Id,
                    ModifierGroupId = o.ModifierGroupId,
                    Name = o.Name,
                    ArticleId = o.ArticleId,
                    ArticleName = o.Article?.Name,
                    UnitId = o.UnitId,
                    UnitName = o.Unit?.Name,
                    UnitSymbol = o.Unit?.Symbol,
                    Quantity = o.Quantity,
                    AdditionalIngredients = o.AdditionalIngredients,
                    PriceDelta = o.PriceDelta,
                    DisplayOrder = o.DisplayOrder,
                    IsActive = o.IsActive,
                }).ToList(),
        }).ToList();

    internal static MenuItemPreparationDto MapPreparation(MenuItemPreparation preparation) =>
        new()
        {
            Id = preparation.Id,
            MenuItemId = preparation.MenuItemId,
            EstimatedMinutes = preparation.EstimatedMinutes,
            Yield = preparation.Yield,
            Temperature = preparation.Temperature,
            Presentation = preparation.Presentation,
            Notes = preparation.Notes,
            Steps = preparation.Steps
                .Where(s => !s.IsDeleted)
                .OrderBy(s => s.StepNumber)
                .Select(s => new MenuItemPreparationStepDto
                {
                    Id = s.Id,
                    StepNumber = s.StepNumber,
                    Instructions = s.Instructions,
                    EstimatedMinutes = s.EstimatedMinutes,
                    Temperature = s.Temperature,
                    IsCritical = s.IsCritical,
                })
                .ToList(),
        };

    internal static RecipeIngredientDto MapRecipeIngredient(RecipeIngredient r) =>
        new()
        {
            Id = r.Id,
            Type = r.Type.ToString(),
            ArticleId = r.ArticleId,
            ArticleName = r.Article?.Name ?? string.Empty,
            InternalCode = r.Article?.InternalCode,
            SubRecipeId = r.SubRecipeId,
            SubRecipeName = r.SubRecipe?.Name,
            UnitId = r.UnitId,
            UnitName = r.Unit?.Name ?? string.Empty,
            UnitSymbol = r.Unit?.Symbol ?? string.Empty,
            Quantity = r.Quantity,
            Notes = r.Notes,
        };

    internal static SubRecipeDto MapSubRecipe(SubRecipe subRecipe) =>
        new()
        {
            Id = subRecipe.Id,
            Name = subRecipe.Name,
            Description = subRecipe.Description,
            OutputQuantity = subRecipe.OutputQuantity,
            OutputUnitId = subRecipe.OutputUnitId,
            OutputUnitName = subRecipe.OutputUnit?.Name ?? string.Empty,
            OutputUnitSymbol = subRecipe.OutputUnit?.Symbol ?? string.Empty,
            IsActive = subRecipe.IsActive,
            Ingredients = subRecipe.Ingredients
                .Where(i => !i.IsDeleted)
                .Select(i => new SubRecipeIngredientDto
                {
                    Id = i.Id,
                    ArticleId = i.ArticleId,
                    ArticleName = i.Article?.Name ?? string.Empty,
                    InternalCode = i.Article?.InternalCode,
                    UnitId = i.UnitId,
                    UnitName = i.Unit?.Name ?? string.Empty,
                    UnitSymbol = i.Unit?.Symbol ?? string.Empty,
                    Quantity = i.Quantity,
                    Notes = i.Notes,
                })
                .ToList(),
        };
}
