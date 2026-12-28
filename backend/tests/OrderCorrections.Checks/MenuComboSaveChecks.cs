using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using Grimorio.API.Controllers;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Billing.Queries;
using Grimorio.Application.Features.Menu.Queries;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Inventory;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.POS;
using Grimorio.Infrastructure.Features.Menu.Commands;
using Grimorio.Infrastructure.Features.Menu.Queries;
using Grimorio.Infrastructure.Features.Billing.Queries;
using Grimorio.Infrastructure.Features.POS.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.SharedKernel.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

internal static class MenuComboSaveChecks
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("CORRECTION_CHECKS_CONNECTION") ?? throw new Exception("Set CORRECTION_CHECKS_CONNECTION.");
        ChecksDatabaseTarget.Validate(new NpgsqlConnectionStringBuilder(connection));
        var options = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).Options;
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddDbContext<GrimorioDbContext>(o => o.UseNpgsql(connection));
        builder.Services.AddMediatR(o => o.RegisterServicesFromAssembly(typeof(UpdateItemMenuHandler).Assembly));
        builder.Services.AddControllers().AddApplicationPart(typeof(MenuController).Assembly);
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("menu-combo-save-isolated-checks-only-not-production-12345"));
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o => o.TokenValidationParameters = new() {
            ValidateIssuerSigningKey = true, IssuerSigningKey = key, ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = true });
        builder.Services.AddAuthorization(o => {
            o.AddPolicy("Menu.Items.View", p => p.RequireAuthenticatedUser());
            o.AddPolicy("Menu.Items.Manage", p => p.RequireClaim(AppConstants.Claims.Permissions, "Menu.Items.Manage"));
        });
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var branch = new Branch { Name = "Combo save checks", Code = "CS" + suffix };
        var category = new MenuCategory { BranchId = branch.Id, Name = "Combos" };
        var tax = new TaxRate { BranchId = branch.Id, Name = "IVA 15%", SriCode = "4", Percentage = 15 };
        var stations = new[] { "Bar", "Parrilla", "Fritos" }.Select(name => new WorkStation { BranchId = branch.Id, Name = name }).ToArray();
        var dishes = new[] { "Limonada de combo", "Hamburguesa de combo", "Porcion 4 alitas", "Papas de combo" }
            .Select((name, i) => new MenuItem { BranchId = branch.Id, Category = category, Name = name, GeneralName = name,
                Station = stations[Math.Min(i, 2)], SaleVisibility = MenuItemSaleVisibility.ComponentsOnly, TaxRate = tax, Price = 0 }).ToArray();
        var sauce = new MenuItemModifierGroup { BranchId = branch.Id, MenuItem = dishes[2], Name = "Sabor", IsRequired = true, MinSelections = 1, MaxSelections = 1 };
        var pineapple = new MenuItemModifierOption { BranchId = branch.Id, ModifierGroup = sauce, Name = "Pina" };
        var usedDish = new MenuItem { BranchId = branch.Id, Category = category, Name = "Plato con pedidos", GeneralName = "Plato con pedidos", Station = stations[1] };
        var order = new Order { BranchId = branch.Id, Number = 1, Status = OrderStatus.Delivered, Type = OrderType.Takeout, Total = 9 };
        var oldLine = new OrderItem { BranchId = branch.Id, Order = order, MenuItem = usedDish, Quantity = 1, UnitPrice = 9, TotalPrice = 9, Status = OrderItemStatus.Ready };
        await using (var db = new GrimorioDbContext(options)) {
            await db.Database.MigrateAsync();
            db.AddRange(branch, category, tax); db.AddRange(stations); db.AddRange(dishes); db.AddRange(sauce, pineapple, usedDish, order, oldLine);
            await db.SaveChangesAsync();
        }
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single()) };
        var token = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(claims: [new Claim("BranchId", branch.Id.ToString()),
            new Claim(AppConstants.Claims.Permissions, "Menu.Items.Manage")], expires: DateTime.UtcNow.AddMinutes(15), signingCredentials: new(key, SecurityAlgorithms.HmacSha256)));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var count = 0;
        void Check(bool condition, string label) { if (!condition) throw new Exception(label); count++; }
        List<UpsertMenuComboComponentDto> Components(int count) => dishes.Take(count).Select((dish, i) => new UpsertMenuComboComponentDto {
            ComponentItemId = dish.Id, Quantity = 1, SelectableModifierGroupIds = i == 2 ? [sauce.Id] : [],
        }).ToList();
        UpdateMenuItemDto Definition(int count = 4) => new() { IsCombo = true, Name = "Combo lunes del mago hambriento", GeneralName = "Combo lunes del mago hambriento",
            MenuCategoryId = category.Id, Price = 9, IsActive = true, AvailableForSale = true, ShowOnWebsite = false,
            SaleVisibility = "PromotionsOnly", StationId = null, TaxRateId = tax.Id, ComboComponents = Components(count) };
        async Task<MenuItemDto> Saved(HttpResponseMessage response) {
            using (response) {
                var body = await response.Content.ReadAsStringAsync();
                Check(response.StatusCode == HttpStatusCode.OK, $"Expected saved combo, got {response.StatusCode}: {body}");
                return (await response.Content.ReadFromJsonAsync<MenuItemDto>())!;
            }
        }
        async Task Error(HttpResponseMessage response, HttpStatusCode status, string fragment) {
            using (response) {
                var body = await response.Content.ReadAsStringAsync();
                Check(response.StatusCode == status, $"Expected {status}, got {response.StatusCode}: {body}");
                Check(response.Content.Headers.ContentType?.MediaType == "application/json" && body.Contains(fragment), "Actionable JSON validation: " + fragment);
                Check(!body.Contains("StackTrace") && !body.Contains("Npgsql") && !body.Contains("SELECT "), "No internal database details disclosed");
            }
        }
        var first = Definition(3);
        var combo = await Saved(await client.PostAsJsonAsync("/api/menu/items", new CreateMenuItemDto {
            IsCombo = true, Name = first.Name, GeneralName = first.GeneralName, MenuCategoryId = category.Id, Price = 9,
            SaleVisibility = "PromotionsOnly", TaxRateId = tax.Id, StationId = null, ComboComponents = first.ComboComponents!,
        }));
        Check(combo.ComboComponents.Count == 3 && combo.StationId == null, "Create three-component combo without a parent station");
        var updated = await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition()));
        Check(updated.ComboComponents.Count == 4 && updated.ComboComponents.Any(c => c.ComponentItemId == dishes[3].Id), "Add fries as fourth component");
        Check(updated.ComboComponents.Single(c => c.ComponentItemId == dishes[2].Id).SelectableModifierGroupIds.SequenceEqual([sauce.Id]), "Keep client-selected sauce");
        Check(updated.ComboComponents.Select(c => c.StationName).Distinct().Count() == 3 && updated.StationId == null && updated.Price == 9, "Component stations remain independent, price unchanged");
        Check((await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition()))).ComboComponents.Count == 4, "Save again without changes");
        await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition(3)));
        Check((await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition()))).ComboComponents.Count == 4, "Remove and re-add a previously deleted component");
        var noSauce = Definition(); noSauce.Name = "Must not persist invalid edit"; noSauce.Price = 99;
        noSauce.ComboComponents![2].SelectableModifierGroupIds = [];
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", noSauce), HttpStatusCode.BadRequest, "Sabor");
        var fixedSauce = Definition(); fixedSauce.ComboComponents![2].SelectableModifierGroupIds = [];
        fixedSauce.ComboComponents[2].ModifierSelections = [new(pineapple.Id)];
        Check((await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", fixedSauce))).ComboComponents
            .Single(c => c.ComponentItemId == dishes[2].Id).ModifierSelections.Count == 1, "Fixed sauce is also valid");
        var both = Definition(); both.ComboComponents![2].ModifierSelections = [new(pineapple.Id)];
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", both), HttpStatusCode.BadRequest, "no ambos");
        var duplicate = Definition(); duplicate.ComboComponents!.Add(duplicate.ComboComponents[0]);
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", duplicate), HttpStatusCode.BadRequest, "componentes distintos");
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition(0)), HttpStatusCode.BadRequest, "Selecciona entre");
        var self = Definition(); self.ComboComponents = [new() { ComponentItemId = combo.Id }];
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", self), HttpStatusCode.BadRequest, "incluirse");
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{Guid.NewGuid()}", Definition()), HttpStatusCode.NotFound, "Item no encontrado");
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{usedDish.Id}", Definition()), HttpStatusCode.BadRequest, "ya tiene pedidos");
        await Error(await client.PostAsJsonAsync("/api/menu/items", new CreateMenuItemDto {
            IsCombo = true, Name = "Invalid create", GeneralName = "Invalid create", MenuCategoryId = category.Id, ComboComponents = [],
        }), HttpStatusCode.BadRequest, "Selecciona entre");
        await using (var db = new GrimorioDbContext(options)) {
            var persisted = await db.MenuItems.SingleAsync(m => m.Id == combo.Id);
            Check(persisted.Name == first.Name && persisted.Price == 9, "Rejected requests do not partially persist name or price");
            Check(await db.MenuComboComponents.CountAsync(c => c.ComboId == combo.Id) == 4, "Rejected requests do not lose components");
            Check(await db.MenuItems.CountAsync(m => m.BranchId == branch.Id && m.Name == "Invalid create") == 0, "Invalid create rolled back");
            Check(await db.Orders.CountAsync(o => o.BranchId == branch.Id) == 1 && (await db.OrderItems.SingleAsync(i => i.Id == oldLine.Id)).TotalPrice == 9, "Existing order unchanged");
            Check(await db.StockMovements.CountAsync(m => m.BranchId == branch.Id) == 0 && await db.OrderPayments.CountAsync(p => p.BranchId == branch.Id) == 0,
                "Catalog edits do not create inventory or payment movements");
            Check(!(await db.MenuItems.SingleAsync(m => m.Id == usedDish.Id)).IsCombo, "Used dish cannot silently become a combo");
            await db.WorkStations.Where(s => s.Id == stations[2].Id).ExecuteUpdateAsync(s => s.SetProperty(s => s.IsActive, false));
        }
        await Error(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", Definition()), HttpStatusCode.BadRequest, "estacion activa");
        var single = Definition(); single.ComboComponents = [new() { ComponentItemId = dishes[0].Id, Quantity = 1 }];
        Check((await Saved(await client.PutAsJsonAsync($"/api/menu/items/{combo.Id}", single))).ComboComponents.Count == 1, "One-component payload is accepted when valid; not itself a server error");
        await Error(await client.DeleteAsync($"/api/menu/items/{usedDish.Id}"), HttpStatusCode.BadRequest, "ya tiene pedidos");
        await Error(await client.DeleteAsync($"/api/menu/items/{dishes[0].Id}"), HttpStatusCode.BadRequest, "forma parte");
        Guid historicalComponentLineId;
        await using (var db = new GrimorioDbContext(options)) {
            var historicalComboOrder = new Order { BranchId = branch.Id, Number = 2, Type = OrderType.Takeout, Status = OrderStatus.Delivered, Total = 9 };
            var historicalComboLine = new OrderItem { BranchId = branch.Id, Order = historicalComboOrder, MenuItemId = combo.Id,
                Quantity = 1, UnitPrice = 9, TotalPrice = 9, Status = OrderItemStatus.Ready };
            historicalComponentLineId = historicalComboLine.Id;
            db.AddRange(historicalComboOrder, historicalComboLine, new OrderItemPreparationTask {
                BranchId = branch.Id, OrderItem = historicalComboLine, ComponentItemId = dishes[3].Id,
                StationId = stations[2].Id, ComponentName = dishes[3].Name, ComboName = first.Name,
                QuantityPerCombo = 1, RecipeSnapshot = "[]", Status = OrderItemStatus.Ready,
            });
            var payment = new OrderPayment { BranchId = branch.Id, OrderId = order.Id, DocumentType = DocumentType.NotaDeVenta, OrderAmount = 9 };
            db.AddRange(payment, new OrderPaymentItem { BranchId = branch.Id, Payment = payment, OrderItemId = oldLine.Id,
                ItemName = usedDish.Name, Quantity = 1, UnitPrice = 9, Total = 9, TaxRatePercentage = 0 });
            await db.SaveChangesAsync();
        }
        var deactivate = new UpdateMenuItemDto { Name = usedDish.Name, GeneralName = usedDish.GeneralName, MenuCategoryId = category.Id,
            Price = 9, IsActive = false, AvailableForSale = false, StationId = stations[1].Id, IsCombo = false,
            ComboComponents = [], SaleVisibility = "MenuAndPromotions" };
        var inactive = await Saved(await client.PutAsJsonAsync($"/api/menu/items/{usedDish.Id}", deactivate));
        Check(!inactive.IsActive && !inactive.AvailableForSale, "Used individual dish can be deactivated without deletion");
        await Error(await client.DeleteAsync($"/api/menu/items/{usedDish.Id}"), HttpStatusCode.BadRequest, "ya tiene pedidos");
        await Error(await client.DeleteAsync($"/api/menu/items/{dishes[3].Id}"), HttpStatusCode.BadRequest, "ya tiene pedidos");
        await using (var db = new GrimorioDbContext(options)) {
            var all = await new GetItemsMenuHandler(db).Handle(new GetMenuItemsQuery { BranchId = branch.Id }, default);
            var active = await new GetItemsMenuHandler(db).Handle(new GetMenuItemsQuery { BranchId = branch.Id, ActiveOnly = true }, default);
            Check(all.Any(m => m.Id == usedDish.Id && !m.IsActive) && active.All(m => m.Id != usedDish.Id), "Inactive catalog remains available without changing active-only query");
            var sales = await new GetSalesHandler(db).Handle(new GetSalesQuery { BranchId = branch.Id }, default);
            Check(sales.Count == 1 && sales.Single().OrderAmount == 9 && sales.Single().Items.Single().ItemName == usedDish.Name, "Sales history retains inactive item and original amount");
            var report = await new GetSalesProfitabilityHandler(db).Handle(new GetSalesProfitabilityQuery { BranchId = branch.Id }, default);
            Check(report.Items.Single().MenuItemId == usedDish.Id && report.GrossSales == 9 && report.NetSales == 9 && report.TotalItems == 1,
                "Sales profitability retains inactive dish and historical quantities");
            await db.OrderItems.Where(i => i.Id == oldLine.Id).ExecuteUpdateAsync(s => s.SetProperty(i => i.IsDeleted, true));
            await db.OrderItemPreparationTasks.Where(t => t.OrderItemId == historicalComponentLineId).ExecuteUpdateAsync(s => s.SetProperty(t => t.IsDeleted, true));
        }
        await Error(await client.DeleteAsync($"/api/menu/items/{usedDish.Id}"), HttpStatusCode.BadRequest, "ya tiene pedidos");
        await Error(await client.DeleteAsync($"/api/menu/items/{dishes[3].Id}"), HttpStatusCode.BadRequest, "ya tiene pedidos");
        var unused = await Saved(await client.PostAsJsonAsync("/api/menu/items", new CreateMenuItemDto {
            Name = "Unused dish", GeneralName = "Unused dish", MenuCategoryId = category.Id, StationId = stations[0].Id, Price = 9,
        }));
        using (var deletion = await client.DeleteAsync($"/api/menu/items/{unused.Id}"))
            Check(deletion.StatusCode == HttpStatusCode.NoContent, "Unused item can still be removed");
        await Error(await client.DeleteAsync($"/api/menu/items/{Guid.NewGuid()}"), HttpStatusCode.NotFound, "Item no encontrado");

        async Task WaitForCatalogLock(Task request, GrimorioDbContext blocker)
        {
            await using var monitor = new NpgsqlConnection(connection);
            await monitor.OpenAsync();
            await using var command = new NpgsqlCommand("""
                SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
                AND usename = current_user AND @blocker = ANY(pg_blocking_pids(pid))
                AND wait_event_type = 'Lock' AND query LIKE '%7301%')
                """, monitor);
            command.Parameters.AddWithValue("blocker", ((NpgsqlConnection)blocker.Database.GetDbConnection()).ProcessID);
            for (var attempt = 0; attempt < 150; attempt++) {
                if (await command.ExecuteScalarAsync() is true) return;
                if (request.IsCompleted) throw new Exception("Catalog request completed before lock synchronization.");
                await Task.Delay(100);
            }
            throw new Exception("Catalog lock synchronization timed out.");
        }
        var concurrentDish = new MenuItem { BranchId = branch.Id, MenuCategoryId = category.Id, Name = "Concurrent dish",
            GeneralName = "Concurrent dish", StationId = stations[0].Id, Price = 9 };
        var deletedBeforeOrder = new MenuItem { BranchId = branch.Id, MenuCategoryId = category.Id, Name = "Deleted before order",
            GeneralName = "Deleted before order", StationId = stations[0].Id, Price = 9 };
        await using (var db = new GrimorioDbContext(options)) {
            var register = new CashRegister { BranchId = branch.Id, Name = "Concurrency checks", Code = suffix };
            db.AddRange(concurrentDish, deletedBeforeOrder, register, new CashSession {
                BranchId = branch.Id, CashRegister = register, OpenedBy = Guid.NewGuid(), OpenedByName = "Checks",
            });
            await db.SaveChangesAsync();
        }
        await using (var blocker = new GrimorioDbContext(options)) {
            await using var tx = await blocker.Database.BeginTransactionAsync();
            await blocker.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({branch.Id.ToString()}), 7301)");
            var deletion = client.DeleteAsync($"/api/menu/items/{concurrentDish.Id}");
            await WaitForCatalogLock(deletion, blocker);
            blocker.OrderItems.Add(new OrderItem { BranchId = branch.Id, OrderId = order.Id, MenuItemId = concurrentDish.Id,
                Quantity = 1, UnitPrice = 9, TotalPrice = 9, Status = OrderItemStatus.Pending });
            await blocker.SaveChangesAsync(); await tx.CommitAsync();
            await Error(await deletion, HttpStatusCode.BadRequest, "ya tiene pedidos");
        }
        await using (var blocker = new GrimorioDbContext(options)) {
            await using var tx = await blocker.Database.BeginTransactionAsync();
            await blocker.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({branch.Id.ToString()}), 7301)");
            await using var orderDb = new GrimorioDbContext(options);
            var creation = new CreateOrderCommandHandler(orderDb).Handle(new CreateOrderCommand {
                BranchId = branch.Id, Type = "Takeout", Items = [new() { MenuItemId = deletedBeforeOrder.Id, Quantity = 1 }],
            }, default);
            await WaitForCatalogLock(creation, blocker);
            await blocker.MenuItems.Where(m => m.Id == deletedBeforeOrder.Id).ExecuteUpdateAsync(s => s.SetProperty(m => m.IsDeleted, true));
            await tx.CommitAsync();
            try { await creation; throw new Exception("Expected concurrent deletion guard"); }
            catch (InvalidOperationException ex) when (ex.Message.Contains("ya no esta disponible")) { count++; }
        }
        await using (var db = new GrimorioDbContext(options))
            Check(!await db.OrderItems.AnyAsync(i => i.MenuItemId == deletedBeforeOrder.Id), "No order references a concurrently deleted item");
        await app.StopAsync();
        Console.WriteLine($"{count} combo save HTTP checks passed; isolated database only, existing orders and inventory unchanged.");
    }
}
