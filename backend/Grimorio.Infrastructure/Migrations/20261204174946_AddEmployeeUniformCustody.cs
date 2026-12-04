using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grimorio.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddEmployeeUniformCustody : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "EmployeeUniformDeliveries",
                schema: "organization",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    EmployeeId = table.Column<Guid>(type: "uuid", nullable: false),
                    RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeliveryDate = table.Column<DateOnly>(type: "date", nullable: false),
                    EmployeeName = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    EmployeeIdentification = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    DeliveredBy = table.Column<Guid>(type: "uuid", nullable: false),
                    DeliveredByName = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Notes = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    CancelledAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CancelledBy = table.Column<Guid>(type: "uuid", nullable: true),
                    CancelledByName = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    CancellationReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    BranchId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UpdatedBy = table.Column<Guid>(type: "uuid", nullable: true),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    DeletedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    DeletedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeUniformDeliveries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_EmployeeUniformDeliveries_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalSchema: "organization",
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeUniformItems",
                schema: "organization",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    DeliveryId = table.Column<Guid>(type: "uuid", nullable: false),
                    LineNumber = table.Column<int>(type: "integer", nullable: false),
                    Garment = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    Size = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: true),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    UsageState = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Condition = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    RequiresReturn = table.Column<bool>(type: "boolean", nullable: false),
                    Notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    BranchId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UpdatedBy = table.Column<Guid>(type: "uuid", nullable: true),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    DeletedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    DeletedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeUniformItems", x => x.Id);
                    table.CheckConstraint("CK_UniformItem_Quantity", "\"Quantity\" > 0");
                    table.ForeignKey(
                        name: "FK_EmployeeUniformItems_EmployeeUniformDeliveries_DeliveryId",
                        column: x => x.DeliveryId,
                        principalSchema: "organization",
                        principalTable: "EmployeeUniformDeliveries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeUniformReturns",
                schema: "organization",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "gen_random_uuid()"),
                    ItemId = table.Column<Guid>(type: "uuid", nullable: false),
                    RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                    ReturnDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    UsageState = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Condition = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    ReceivedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    ReceivedByName = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    BranchId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    UpdatedBy = table.Column<Guid>(type: "uuid", nullable: true),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    DeletedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    DeletedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeUniformReturns", x => x.Id);
                    table.CheckConstraint("CK_UniformReturn_Quantity", "\"Quantity\" > 0");
                    table.ForeignKey(
                        name: "FK_EmployeeUniformReturns_EmployeeUniformItems_ItemId",
                        column: x => x.ItemId,
                        principalSchema: "organization",
                        principalTable: "EmployeeUniformItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_BranchId",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_BranchId_EmployeeId_DeliveryDate",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                columns: new[] { "BranchId", "EmployeeId", "DeliveryDate" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_BranchId_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                columns: new[] { "BranchId", "IsDeleted" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_BranchId_RequestId",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                columns: new[] { "BranchId", "RequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_EmployeeId",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                column: "EmployeeId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformDeliveries_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformDeliveries",
                column: "IsDeleted");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformItems_BranchId",
                schema: "organization",
                table: "EmployeeUniformItems",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformItems_BranchId_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformItems",
                columns: new[] { "BranchId", "IsDeleted" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformItems_DeliveryId_LineNumber",
                schema: "organization",
                table: "EmployeeUniformItems",
                columns: new[] { "DeliveryId", "LineNumber" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformItems_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformItems",
                column: "IsDeleted");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformReturns_BranchId",
                schema: "organization",
                table: "EmployeeUniformReturns",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformReturns_BranchId_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformReturns",
                columns: new[] { "BranchId", "IsDeleted" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformReturns_BranchId_RequestId",
                schema: "organization",
                table: "EmployeeUniformReturns",
                columns: new[] { "BranchId", "RequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformReturns_IsDeleted",
                schema: "organization",
                table: "EmployeeUniformReturns",
                column: "IsDeleted");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeUniformReturns_ItemId",
                schema: "organization",
                table: "EmployeeUniformReturns",
                column: "ItemId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "EmployeeUniformReturns",
                schema: "organization");

            migrationBuilder.DropTable(
                name: "EmployeeUniformItems",
                schema: "organization");

            migrationBuilder.DropTable(
                name: "EmployeeUniformDeliveries",
                schema: "organization");
        }
    }
}
