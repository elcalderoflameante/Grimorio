using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Grimorio.Infrastructure.Migrations;

[DbContext(typeof(GrimorioDbContext))]
[Migration("20261211200000_AddWebOrdering")]
public sealed class AddWebOrdering : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<bool>("WebOrderingEnabled", "Branches", "boolean", schema: "organization",
            nullable: false, defaultValue: false);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("WebOrderingEnabled", "Branches", "organization");
}
