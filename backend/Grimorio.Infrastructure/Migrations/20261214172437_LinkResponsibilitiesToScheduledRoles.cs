using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grimorio.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LinkResponsibilitiesToScheduledRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ResponsibilityActivities_BranchId_TaskId_WorkDate_Available~",
                schema: "operations",
                table: "ResponsibilityActivities");

            migrationBuilder.AddColumn<int>(
                name: "RoleSlot",
                schema: "scheduling",
                table: "ShiftAssignments",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RoleSlot",
                schema: "operations",
                table: "ResponsibilityPositions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WorkRoleId",
                schema: "operations",
                table: "ResponsibilityPositions",
                type: "uuid",
                nullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "AssignmentId",
                schema: "operations",
                table: "ResponsibilityActivities",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.CreateIndex(
                name: "IX_ResponsibilityActivities_BranchId_TaskId_WorkDate_Available~",
                schema: "operations",
                table: "ResponsibilityActivities",
                columns: new[] { "BranchId", "TaskId", "WorkDate", "AvailableAtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM operations."ResponsibilityActivities" WHERE "AssignmentId" IS NULL) THEN
                        RAISE EXCEPTION 'Cannot roll back linked responsibilities without preserving generated activities first.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropIndex(
                name: "IX_ResponsibilityActivities_BranchId_TaskId_WorkDate_Available~",
                schema: "operations",
                table: "ResponsibilityActivities");

            migrationBuilder.DropColumn(
                name: "RoleSlot",
                schema: "scheduling",
                table: "ShiftAssignments");

            migrationBuilder.DropColumn(
                name: "RoleSlot",
                schema: "operations",
                table: "ResponsibilityPositions");

            migrationBuilder.DropColumn(
                name: "WorkRoleId",
                schema: "operations",
                table: "ResponsibilityPositions");

            migrationBuilder.AlterColumn<Guid>(
                name: "AssignmentId",
                schema: "operations",
                table: "ResponsibilityActivities",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ResponsibilityActivities_BranchId_TaskId_WorkDate_Available~",
                schema: "operations",
                table: "ResponsibilityActivities",
                columns: new[] { "BranchId", "TaskId", "WorkDate", "AvailableAtUtc" },
                unique: true);
        }
    }
}
