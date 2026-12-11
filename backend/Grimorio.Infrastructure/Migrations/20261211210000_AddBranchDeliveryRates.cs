using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Grimorio.Infrastructure.Migrations;

[DbContext(typeof(GrimorioDbContext))]
[Migration("20261211210000_AddBranchDeliveryRates")]
public sealed class AddBranchDeliveryRates : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.AddColumn<string>("DeliveryRatesJson", "Branches", "text",
            schema: "organization", nullable: false, defaultValue: "[]");

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn("DeliveryRatesJson", "Branches", "organization");
}
