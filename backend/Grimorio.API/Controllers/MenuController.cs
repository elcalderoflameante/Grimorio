using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Menu.Commands;
using Grimorio.Application.Features.Menu.Queries;
using Grimorio.Application.Features.Menu;
using Grimorio.API.Services;
using Grimorio.SharedKernel.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Grimorio.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MenuController : ControllerBase
{
    private readonly IMediator _mediator;
    private readonly IWebHostEnvironment _environment;
    private readonly ILogger<MenuController> _logger;

    public MenuController(IMediator mediator, IWebHostEnvironment environment, ILogger<MenuController> logger)
    {
        _mediator = mediator;
        _environment = environment;
        _logger = logger;
    }

    // â”€â”€ CategorÃ­as â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    [Authorize(Policy = "Menu.Categories.View")]
    [HttpGet("categorias")]
    public async Task<IActionResult> GetCategories()
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetMenuCategoriesQuery { BranchId = branchId }));
    }

    [Authorize(Policy = "Menu.Categories.Manage")]
    [HttpPost("categorias")]
    public async Task<IActionResult> CreateCategory([FromBody] CreateMenuCategoryDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new CreateMenuCategoryCommand
        {
            BranchId = branchId, Name = dto.Name, Description = dto.Description,
            Color = dto.Color, Order = dto.Order, CostCenterId = dto.CostCenterId,
        });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Categories.Manage")]
    [HttpPut("categorias/{id:guid}")]
    public async Task<IActionResult> UpdateCategory(Guid id, [FromBody] MenuCategoryDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpdateMenuCategoryCommand
        {
            Id = id, BranchId = branchId, Name = dto.Name, Description = dto.Description,
            Color = dto.Color, Order = dto.Order, IsActive = dto.IsActive,
            CostCenterId = dto.CostCenterId,
        });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Categories.Manage")]
    [HttpDelete("categorias/{id:guid}")]
    public async Task<IActionResult> DeleteCategory(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        await _mediator.Send(new DeleteMenuCategoryCommand { Id = id, BranchId = branchId });
        return NoContent();
    }

    // â”€â”€ Items â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("items")]
    public async Task<IActionResult> GetItems(
        [FromQuery] Guid? categoryId,
        [FromQuery] bool? activeOnly,
        [FromQuery] bool? availableOnly,
        [FromQuery] bool lightweight = false)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetMenuItemsQuery
        {
            BranchId = branchId, CategoryId = categoryId,
            ActiveOnly = activeOnly, AvailableOnly = availableOnly,
            Lightweight = lightweight,
        }));
    }

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("items/{id:guid}")]
    public async Task<IActionResult> GetItem(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new GetMenuItemDetailQuery { Id = id, BranchId = branchId });
        return result is null ? NotFound() : Ok(result);
    }

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("items/{id:guid}/ficha-operativa/pdf")]
    public async Task<IActionResult> GetItemOperationalSheetPdf(Guid id, CancellationToken ct)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();

        var webRoot = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
        var pdf = await _mediator.Send(new GenerateMenuItemOperationalSheetPdfQuery
        {
            Id = id,
            BranchId = branchId,
            WebRootPath = webRoot,
        }, ct);

        return pdf is null
            ? NotFound()
            : File(pdf, "application/pdf", $"ficha-operativa-{id:N}.pdf");
    }

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("items/disponibilidad")]
    public async Task<IActionResult> GetAvailability(
        [FromQuery] Guid? categoryId,
        [FromQuery] bool activeOnly = true,
        [FromQuery] bool availableOnly = true)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetMenuAvailabilityQuery
        {
            BranchId = branchId,
            CategoryId = categoryId,
            ActiveOnly = activeOnly,
            AvailableOnly = availableOnly,
        }));
    }

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("rentabilidad")]
    public async Task<IActionResult> GetProfitability(
        [FromQuery] Guid? categoryId,
        [FromQuery] bool activeOnly = true,
        [FromQuery] bool availableOnly = false)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetMenuProfitabilityQuery
        {
            BranchId = branchId,
            CategoryId = categoryId,
            ActiveOnly = activeOnly,
            AvailableOnly = availableOnly,
        }));
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPost("items")]
    public async Task<IActionResult> CreateItem([FromBody] CreateMenuItemDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            var result = await _mediator.Send(new CreateMenuItemCommand
            {
                IsCombo = dto.IsCombo, ComboComponents = dto.ComboComponents,
                BranchId = branchId, MenuCategoryId = dto.MenuCategoryId,
                Name = dto.Name, GeneralName = dto.GeneralName, Description = dto.Description,
                InternalCode = dto.InternalCode, ImageUrl = dto.ImageUrl, Price = dto.Price,
                DisplayOrder = dto.DisplayOrder, ShowOnWebsite = dto.ShowOnWebsite,
                SaleVisibility = dto.SaleVisibility,
                StationId = dto.StationId, TaxRateId = dto.TaxRateId,
            });
            return Ok(result);
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPut("items/{id:guid}")]
    public async Task<IActionResult> UpdateItem(Guid id, [FromBody] UpdateMenuItemDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            var result = await _mediator.Send(new UpdateMenuItemCommand
            {
                IsCombo = dto.IsCombo, ComboComponents = dto.ComboComponents,
                Id = id, BranchId = branchId, MenuCategoryId = dto.MenuCategoryId,
                Name = dto.Name, GeneralName = dto.GeneralName, Description = dto.Description,
                InternalCode = dto.InternalCode, ImageUrl = dto.ImageUrl, Price = dto.Price,
                DisplayOrder = dto.DisplayOrder, ShowOnWebsite = dto.ShowOnWebsite,
                IsActive = dto.IsActive, AvailableForSale = dto.AvailableForSale,
                SaleVisibility = dto.SaleVisibility,
                StationId = dto.StationId, TaxRateId = dto.TaxRateId,
            });
            return Ok(result);
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPost("items/{id:guid}/image")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadItemImage(Guid id, [FromForm] IFormFile? image, CancellationToken ct)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        if (image is null || image.Length == 0) return BadRequest("Selecciona una imagen valida.");
        if (image.Length > MenuImageProcessor.MaxUploadBytes) return BadRequest("La imagen no puede superar 10 MB.");

        var oldItem = await _mediator.Send(new GetMenuItemDetailQuery { Id = id, BranchId = branchId }, ct);
        if (oldItem is null) return NotFound();

        var extension = Path.GetExtension(image.FileName).ToLowerInvariant();
        var allowedExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".jpg", ".jpeg", ".png", ".webp" };
        if (!allowedExtensions.Contains(extension)) return BadRequest("Formato no permitido. Usa JPG, PNG o WEBP.");

        ProcessedMenuImage processed;
        try
        {
            await using var input = image.OpenReadStream();
            processed = await MenuImageProcessor.ProcessAsync(input, ct);
        }
        catch (ArgumentException error)
        {
            return BadRequest(error.Message);
        }

        var webRoot = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
        var relativeFolder = Path.Combine("uploads", "menu-items", branchId.ToString("N"));
        var targetFolder = Path.Combine(webRoot, relativeFolder);
        Directory.CreateDirectory(targetFolder);

        var fileName = $"{id:N}-{Guid.NewGuid():N}{MenuImageUrls.DetailSuffix}";
        var fullPath = Path.Combine(targetFolder, fileName);
        var imageUrl = "/" + Path.Combine(relativeFolder, fileName).Replace('\\', '/');
        var thumbnailPath = Path.Combine(webRoot, MenuImageUrls.Thumbnail(imageUrl)!.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        MenuItemDto result;
        try
        {
            await System.IO.File.WriteAllBytesAsync(fullPath, processed.Detail, ct);
            await System.IO.File.WriteAllBytesAsync(thumbnailPath, processed.Thumbnail, ct);
            result = await _mediator.Send(new UpdateMenuItemImageCommand
            {
                Id = id,
                BranchId = branchId,
                ImageUrl = imageUrl,
            }, ct);
        }
        catch
        {
            DeleteLocalUpload(imageUrl);
            throw;
        }

        DeleteLocalUpload(oldItem.ImageUrl);
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpDelete("items/{id:guid}/image")]
    public async Task<IActionResult> DeleteItemImage(Guid id, CancellationToken ct)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();

        var oldItem = await _mediator.Send(new GetMenuItemDetailQuery { Id = id, BranchId = branchId }, ct);
        if (oldItem is null) return NotFound();

        var result = await _mediator.Send(new UpdateMenuItemImageCommand
        {
            Id = id,
            BranchId = branchId,
            ImageUrl = null,
        }, ct);

        DeleteLocalUpload(oldItem.ImageUrl);
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpDelete("items/{id:guid}")]
    public async Task<IActionResult> DeleteItem(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        try
        {
            await _mediator.Send(new DeleteMenuItemCommand { Id = id, BranchId = branchId });
            return NoContent();
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (InvalidOperationException ex) { return BadRequest(new { message = ex.Message }); }
    }

    // â”€â”€ Recipe â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPut("items/{id:guid}/receta")]
    public async Task<IActionResult> UpsertRecipe(Guid id, [FromBody] List<UpsertRecipeIngredientDto> ingredients)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpsertRecipeCommand
        {
            MenuItemId = id, BranchId = branchId, Ingredients = ingredients,
        });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpDelete("receta/{id:guid}")]
    public async Task<IActionResult> DeleteIngredient(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        await _mediator.Send(new DeleteRecipeIngredientCommand { Id = id, BranchId = branchId });
        return NoContent();
    }

    [Authorize(Policy = "Menu.Items.View")]
    [HttpGet("subrecetas")]
    public async Task<IActionResult> GetSubRecipes([FromQuery] bool activeOnly = false)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        return Ok(await _mediator.Send(new GetSubRecipesQuery { BranchId = branchId, ActiveOnly = activeOnly }));
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPost("subrecetas")]
    public async Task<IActionResult> CreateSubRecipe([FromBody] UpsertSubRecipeDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpsertSubRecipeCommand { BranchId = branchId, SubRecipe = dto });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPut("subrecetas/{id:guid}")]
    public async Task<IActionResult> UpdateSubRecipe(Guid id, [FromBody] UpsertSubRecipeDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpsertSubRecipeCommand { Id = id, BranchId = branchId, SubRecipe = dto });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpDelete("subrecetas/{id:guid}")]
    public async Task<IActionResult> DeleteSubRecipe(Guid id)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        await _mediator.Send(new DeleteSubRecipeCommand { Id = id, BranchId = branchId });
        return NoContent();
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPut("items/{id:guid}/modifiers")]
    public async Task<IActionResult> UpsertModifiers(Guid id, [FromBody] List<UpsertMenuItemModifierGroupDto> groups)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpsertMenuItemModifiersCommand
        {
            MenuItemId = id,
            BranchId = branchId,
            Groups = groups,
        });
        return Ok(result);
    }

    [Authorize(Policy = "Menu.Items.Manage")]
    [HttpPut("items/{id:guid}/preparacion")]
    public async Task<IActionResult> UpsertPreparation(Guid id, [FromBody] UpsertMenuItemPreparationDto dto)
    {
        if (!TryGetBranchId(out var branchId)) return Unauthorized();
        var result = await _mediator.Send(new UpsertMenuItemPreparationCommand
        {
            MenuItemId = id,
            BranchId = branchId,
            Preparation = dto,
        });
        return Ok(result);
    }

    // â”€â”€ Descuento por venta â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    // â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    private bool TryGetBranchId(out Guid branchId)
    {
        var claim = User.FindFirst(AppConstants.Claims.BranchId)?.Value;
        return Guid.TryParse(claim, out branchId);
    }

    private void DeleteLocalUpload(string? imageUrl)
    {
        if (string.IsNullOrWhiteSpace(imageUrl) || !imageUrl.StartsWith("/uploads/menu-items/", StringComparison.OrdinalIgnoreCase))
            return;

        var webRoot = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
        var uploadsRoot = Path.GetFullPath(Path.Combine(webRoot, "uploads", "menu-items")) + Path.DirectorySeparatorChar;
        foreach (var url in new[] { imageUrl, MenuImageUrls.Thumbnail(imageUrl)! }.Distinct())
        {
            var relativePath = url.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            var fullPath = Path.GetFullPath(Path.Combine(webRoot, relativePath));
            if (!fullPath.StartsWith(uploadsRoot, StringComparison.OrdinalIgnoreCase)) continue;
            try
            {
                System.IO.File.Delete(fullPath);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                _logger.LogWarning(error, "No se pudo limpiar la imagen del menu {ImagePath}", fullPath);
            }
        }
    }
}
