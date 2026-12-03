using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grimorio.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddDeliveryChargesAndCourierExpenses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "DeliveryFee",
                schema: "pos",
                table: "Orders",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "DeliveryTaxPercentage",
                schema: "pos",
                table: "Orders",
                type: "numeric(8,2)",
                precision: 8,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryTaxSriCode",
                schema: "pos",
                table: "Orders",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DeliveryFee",
                schema: "billing",
                table: "OrderPayments",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "DeliveryTaxPercentage",
                schema: "billing",
                table: "OrderPayments",
                type: "numeric(8,2)",
                precision: 8,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryTaxSriCode",
                schema: "billing",
                table: "OrderPayments",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "DeliveryOrderId",
                schema: "finance",
                table: "Expenses",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_DeliveryOrderId",
                schema: "finance",
                table: "Expenses",
                column: "DeliveryOrderId",
                unique: true,
                filter: "\"DeliveryOrderId\" IS NOT NULL AND \"IsDeleted\" = false AND \"Status\" = 'Registered'");

            migrationBuilder.AddForeignKey(
                name: "FK_Expenses_Orders_DeliveryOrderId",
                schema: "finance",
                table: "Expenses",
                column: "DeliveryOrderId",
                principalSchema: "pos",
                principalTable: "Orders",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Expenses_Orders_DeliveryOrderId",
                schema: "finance",
                table: "Expenses");

            migrationBuilder.DropIndex(
                name: "IX_Expenses_DeliveryOrderId",
                schema: "finance",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "DeliveryFee",
                schema: "pos",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DeliveryTaxPercentage",
                schema: "pos",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DeliveryTaxSriCode",
                schema: "pos",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DeliveryFee",
                schema: "billing",
                table: "OrderPayments");

            migrationBuilder.DropColumn(
                name: "DeliveryTaxPercentage",
                schema: "billing",
                table: "OrderPayments");

            migrationBuilder.DropColumn(
                name: "DeliveryTaxSriCode",
                schema: "billing",
                table: "OrderPayments");

            migrationBuilder.DropColumn(
                name: "DeliveryOrderId",
                schema: "finance",
                table: "Expenses");
        }
    }
}
