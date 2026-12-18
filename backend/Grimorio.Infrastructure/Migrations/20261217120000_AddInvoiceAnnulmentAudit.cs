using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grimorio.Infrastructure.Migrations;

[DbContext(typeof(GrimorioDbContext))]
[Migration("20261217120000_AddInvoiceAnnulmentAudit")]
public class AddInvoiceAnnulmentAudit : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(name: "AnnulmentRequestId", schema: "billing", table: "ElectronicDocuments", type: "uuid", nullable: true);
        migrationBuilder.AddColumn<string>(name: "AnnulmentAuditJson", schema: "billing", table: "ElectronicDocuments", type: "text", nullable: true);
        migrationBuilder.CreateIndex(name: "IX_ElectronicDocuments_BranchId_AnnulmentRequestId", schema: "billing", table: "ElectronicDocuments",
            columns: new[] { "BranchId", "AnnulmentRequestId" }, unique: true, filter: "\"AnnulmentRequestId\" IS NOT NULL");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_ElectronicDocuments_BranchId_AnnulmentRequestId", schema: "billing", table: "ElectronicDocuments");
        migrationBuilder.DropColumn(name: "AnnulmentRequestId", schema: "billing", table: "ElectronicDocuments");
        migrationBuilder.DropColumn(name: "AnnulmentAuditJson", schema: "billing", table: "ElectronicDocuments");
    }
}
