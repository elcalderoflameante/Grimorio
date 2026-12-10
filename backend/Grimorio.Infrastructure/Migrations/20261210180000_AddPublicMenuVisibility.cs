using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Grimorio.Infrastructure.Migrations;

[DbContext(typeof(GrimorioDbContext))]
[Migration("20261210180000_AddPublicMenuVisibility")]
public sealed class AddPublicMenuVisibility : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<bool>("ShowOnWebsite", "MenuItems", "boolean", schema: "menu",
            nullable: false, defaultValue: false);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("ShowOnWebsite", "MenuItems", "menu");
}
