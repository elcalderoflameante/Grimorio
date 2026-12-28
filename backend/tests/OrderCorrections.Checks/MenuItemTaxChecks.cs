using Grimorio.Application.DTOs;
using Grimorio.Application.Features.POS.Commands;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Menu.Queries;
using Grimorio.Infrastructure.Features.POS.Commands;
using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

internal static class MenuItemTaxChecks
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("CORRECTION_CHECKS_CONNECTION")
            ?? throw new InvalidOperationException("Set CORRECTION_CHECKS_CONNECTION.");
        ChecksDatabaseTarget.Validate(new NpgsqlConnectionStringBuilder(connection));
        var options = new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection).Options;
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var branch = new Branch { Name = "Menu tax checks", Code = "MT" + suffix };
        var user = new User { BranchId = branch.Id, FirstName = "Tax", LastName = "Checks", Email = $"tax{suffix}@checks.invalid", PasswordHash = "checks" };
        var register = new CashRegister { BranchId = branch.Id, Name = "Tax checks", Code = suffix };
        var session = new CashSession { BranchId = branch.Id, CashRegister = register, OpenedBy = user.Id, OpenedByName = "Tax Checks" };
        var category = new MenuCategory { BranchId = branch.Id, Name = "Alitas" };
        var taxed = new TaxRate { BranchId = branch.Id, Name = "IVA 15%", Percentage = 15, SriCode = "4" };
        var zero = new TaxRate { BranchId = branch.Id, Name = "IVA 0%", Percentage = 0, SriCode = "0" };
        var exempt = new TaxRate { BranchId = branch.Id, Name = "Exento", Percentage = 0, SriCode = "7" };
        var reduced = new TaxRate { BranchId = branch.Id, Name = "IVA 8%", Percentage = 8, SriCode = "8" };
        var rates = new TaxRate?[] { taxed, zero, exempt, reduced, null };
        var items = rates.Select((tax, index) => new MenuItem { BranchId = branch.Id, Category = category,
            Name = $"Combo 6 alitas {index}", Price = 6, TaxRate = tax }).ToArray();
        var groups = items.Select(item => new MenuItemModifierGroup { BranchId = branch.Id, MenuItem = item,
            Name = "Salsa", IsRequired = true, MinSelections = 1, MaxSelections = 1 }).ToArray();
        var choices = groups.Select(group => new MenuItemModifierOption { BranchId = branch.Id, ModifierGroup = group,
            Name = "Pina", PriceDelta = 0 }).ToArray();
        await using (var db = new GrimorioDbContext(options))
        {
            await db.Database.MigrateAsync();
            db.AddRange(branch, user, register, session, category, taxed, zero, exempt, reduced);
            db.AddRange(items); db.AddRange(groups); db.AddRange(choices);
            await db.SaveChangesAsync();
        }
        var count = 0;
        void Check(bool condition, string label) { if (!condition) throw new Exception(label); count++; }
        for (var index = 0; index < items.Length; index++)
        {
            MenuItemDto lightweight;
            await using (var db = new GrimorioDbContext(options))
            {
                var list = await new GetItemsMenuHandler(db).Handle(new() { BranchId = branch.Id, Lightweight = true }, default);
                lightweight = list.Single(item => item.Id == items[index].Id);
            }
            // A fresh context is essential: tracked tax rows can mask a missing Include in the detail query.
            await using (var db = new GrimorioDbContext(options))
            {
                var detail = await new GetItemMenuDetalleHandler(db).Handle(new() { BranchId = branch.Id, Id = items[index].Id }, default);
                Check(detail != null && detail.HasModifiers && detail.ModifierGroups.Count == 1, "Modifier detail remains available");
                Check(detail!.TaxRateId == lightweight.TaxRateId, "Detail keeps tax association");
                Check(detail.TaxRatePercentage == lightweight.TaxRatePercentage, $"Detail must keep tax percentage for {items[index].Name}");
                Check(detail.TaxRateSriCode == lightweight.TaxRateSriCode, "Detail keeps SRI tax classification");
                Check(detail.TaxRateName == lightweight.TaxRateName, "Detail keeps tax name");
                Check(detail.TaxRatePercentage == rates[index]?.Percentage && detail.TaxRateSriCode == rates[index]?.SriCode, "Detail reflects configured rate, not an invented default");
            }
        }
        await using (var db = new GrimorioDbContext(options))
        {
            Check(await new GetItemMenuDetalleHandler(db).Handle(new() { BranchId = Guid.NewGuid(), Id = items[0].Id }, default) == null,
                "Other branches cannot read item tax detail");
        }
        await using (var db = new GrimorioDbContext(options))
        {
            var saved = await new CreateOrderCommandHandler(db).Handle(new CreateOrderCommand {
                BranchId = branch.Id, Type = "Takeout", Items = [new CreateOrderItemDto {
                    MenuItemId = items[0].Id, Quantity = 1,
                    ModifierSelections = [new CreateModifierSelectionDto { ModifierOptionId = choices[0].Id, Quantity = 1 }],
                }],
            }, default);
            Check(saved.Total == 6, "Saving keeps tax-inclusive price");
            Check(saved.TaxableBase15 == 5.22m && saved.Iva15 == 0.78m && saved.TaxAmount == 0.78m,
                "Saved $6 order already uses configured 15%: base 5.22, tax 0.78");
            Check(saved.TaxableBaseExempt == 0 && saved.TaxableBase0 == 0, "Taxed order is not persisted as exempt or zero-rated");
            Check(saved.Items.Single().TaxRateId == taxed.Id && saved.Items.Single().ModifierSelections.Count == 1,
                "Saved order retains configured tax and chosen sauce");
        }
        Console.WriteLine($"{count} menu item tax checks passed; isolated database only, no existing invoices changed.");
    }
}
