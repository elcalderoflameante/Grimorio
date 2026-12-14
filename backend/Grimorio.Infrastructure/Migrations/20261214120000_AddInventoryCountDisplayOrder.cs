using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Grimorio.Infrastructure.Migrations;

[DbContext(typeof(GrimorioDbContext))]
[Migration("20261214120000_AddInventoryCountDisplayOrder")]
public sealed class AddInventoryCountDisplayOrder : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>("SortOrder", "InventoryCountRules", "integer", schema: "inv", nullable: false, defaultValue: 0);
        migrationBuilder.AddColumn<int>("SortOrder", "StaffInventoryCountLines", "integer", schema: "inv", nullable: false, defaultValue: 0);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn("SortOrder", "InventoryCountRules", "inv");
        migrationBuilder.DropColumn("SortOrder", "StaffInventoryCountLines", "inv");
    }
}
