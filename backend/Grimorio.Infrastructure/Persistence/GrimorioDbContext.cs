using Microsoft.EntityFrameworkCore;
using Grimorio.Application.Abstractions;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Billing;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.Scheduling;
using Grimorio.Domain.Entities.Payroll;
using Grimorio.Domain.Entities.Inventory;
using Grimorio.Domain.Entities.Menu;
using Grimorio.Domain.Entities.POS;
using Grimorio.Domain.Entities.Purchases;
using Grimorio.Domain.Entities.Finance;
using Grimorio.Domain.Entities.Marketing;
using Grimorio.Domain.Entities.Operations;

namespace Grimorio.Infrastructure.Persistence;

/// <summary>
/// DbContext principal para Grimorio.
/// Configura todas las entidades del dominio y sus relaciones con PostgreSQL.
/// </summary>
public class GrimorioDbContext : DbContext
{
    private readonly ICurrentUserContext? _currentUserContext;

    public GrimorioDbContext(DbContextOptions<GrimorioDbContext> options, ICurrentUserContext? currentUserContext = null)
        : base(options)
    {
        _currentUserContext = currentUserContext;
    }

    // === Auth & Permissions ===
    public DbSet<User> Users { get; set; } = null!;
    public DbSet<Role> Roles { get; set; } = null!;
    public DbSet<Permission> Permissions { get; set; } = null!;
    public DbSet<RolePermission> RolePermissions { get; set; } = null!;
    public DbSet<PaymentMethodCorrection> PaymentMethodCorrections { get; set; } = null!;
    public DbSet<UserRole> UserRoles { get; set; } = null!;
    public DbSet<UserPushToken> UserPushTokens { get; set; } = null!;

    // === Operations ===
    public DbSet<ResponsibilityArea> ResponsibilityAreas { get; set; } = null!;
    public DbSet<ResponsibilityPosition> ResponsibilityPositions { get; set; } = null!;
    public DbSet<ResponsibilityTask> ResponsibilityTasks { get; set; } = null!;
    public DbSet<ResponsibilityAssignment> ResponsibilityAssignments { get; set; } = null!;
    public DbSet<ResponsibilityActivity> ResponsibilityActivities { get; set; } = null!;
    public DbSet<ResponsibilityEvidence> ResponsibilityEvidence { get; set; } = null!;
    public DbSet<ResponsibilityTransfer> ResponsibilityTransfers { get; set; } = null!;

    // === Organization ===
    public DbSet<Branch> Branches { get; set; } = null!;
    public DbSet<Position> Positions { get; set; } = null!;
    public DbSet<Employee> Employees { get; set; } = null!;
    public DbSet<EmployeeUniformDelivery> EmployeeUniformDeliveries { get; set; } = null!;
    public DbSet<EmployeeUniformItem> EmployeeUniformItems { get; set; } = null!;
    public DbSet<EmployeeUniformReturn> EmployeeUniformReturns { get; set; } = null!;
    public DbSet<EmployeeShift> EmployeeShifts { get; set; } = null!;
    public DbSet<EmployeeClocking> EmployeeClockings { get; set; } = null!;
    public DbSet<EmployeeClockingBreak> EmployeeClockingBreaks { get; set; } = null!;
    public DbSet<AttendanceKioskDevice> AttendanceKioskDevices { get; set; } = null!;
    public DbSet<EmployeeFacialTemplate> EmployeeFacialTemplates { get; set; } = null!;
    public DbSet<AttendanceCorrection> AttendanceCorrections { get; set; } = null!;
    public DbSet<AttendanceKioskOperation> AttendanceKioskOperations { get; set; } = null!;

    // === Scheduling ===
    public DbSet<WorkArea> WorkAreas { get; set; } = null!;
    public DbSet<WorkRole> WorkRoles { get; set; } = null!;
    public DbSet<EmployeeWorkRole> EmployeeWorkRoles { get; set; } = null!;
    public DbSet<ShiftTemplate> ShiftTemplates { get; set; } = null!;
    public DbSet<ShiftAssignment> ShiftAssignments { get; set; } = null!;
    public DbSet<EmployeeAvailability> EmployeeAvailability { get; set; } = null!;
    public DbSet<ScheduleConfiguration> ScheduleConfigurations { get; set; } = null!;
    public DbSet<SpecialDate> SpecialDates { get; set; } = null!;
    public DbSet<SpecialDateTemplate> SpecialDateTemplates { get; set; } = null!;

    // === Payroll ===
    public DbSet<PayrollConfiguration> PayrollConfigurations { get; set; } = null!;
    public DbSet<PayrollAdvance> PayrollAdvances { get; set; } = null!;
    public DbSet<EmployeeConsumption> EmployeeConsumptions { get; set; } = null!;
    public DbSet<PayrollAdjustment> PayrollAdjustments { get; set; } = null!;
    public DbSet<PayrollRoleHeader> PayrollRoleHeaders { get; set; } = null!;
    public DbSet<PayrollRoleDetail> PayrollRoleDetails { get; set; } = null!;

    // === Billing: Tax & SRI ===
    public DbSet<TaxRate> TaxRates { get; set; } = null!;
    public DbSet<BranchTaxConfig> BranchTaxConfigs { get; set; } = null!;
    public DbSet<SriCertificate> SriCertificates { get; set; } = null!;
    public DbSet<ElectronicDocument> ElectronicDocuments { get; set; } = null!;
    public DbSet<SmtpConfig> SmtpConfigs { get; set; } = null!;
    public DbSet<InvoiceTemplate> InvoiceTemplates { get; set; } = null!;

    // === POS ===
    public DbSet<RestaurantTable> RestaurantTables { get; set; } = null!;
    public DbSet<TableServiceRequest> TableServiceRequests { get; set; } = null!;
    public DbSet<WorkStation> WorkStations { get; set; } = null!;
    public DbSet<Order> Orders { get; set; } = null!;
    public DbSet<OrderItem> OrderItems { get; set; } = null!;
    public DbSet<OrderItemCorrection> OrderItemCorrections { get; set; } = null!;
    public DbSet<OrderTableTransfer> OrderTableTransfers { get; set; } = null!;
    public DbSet<OrderItemModifierSelection> OrderItemModifierSelections { get; set; } = null!;
    public DbSet<Promotion> Promotions { get; set; } = null!;
    public DbSet<PromotionMenuItem> PromotionMenuItems { get; set; } = null!;
    public DbSet<PromotionMenuCategory> PromotionMenuCategories { get; set; } = null!;
    public DbSet<Customer> Customers { get; set; } = null!;
    public DbSet<PaymentMethodConfig> PaymentMethodConfigs { get; set; } = null!;
    public DbSet<CardBank> CardBanks { get; set; } = null!;
    public DbSet<CashRegister> CashRegisters { get; set; } = null!;
    public DbSet<CashSession> CashSessions { get; set; } = null!;
    public DbSet<CashSessionSeparation> CashSessionSeparations { get; set; } = null!;
    public DbSet<OrderPayment> OrderPayments { get; set; } = null!;
    public DbSet<OrderPaymentItem> OrderPaymentItems { get; set; } = null!;
    public DbSet<PaymentLine> PaymentLines { get; set; } = null!;

    // === Menú ===
    public DbSet<MenuCategory> MenuCategories { get; set; } = null!;
    public DbSet<MenuItem> MenuItems { get; set; } = null!;
    public DbSet<MenuComboComponent> MenuComboComponents { get; set; } = null!;
    public DbSet<OrderItemPreparationTask> OrderItemPreparationTasks { get; set; } = null!;
    public DbSet<MenuItemModifierGroup> MenuItemModifierGroups { get; set; } = null!;
    public DbSet<MenuItemModifierOption> MenuItemModifierOptions { get; set; } = null!;
    public DbSet<MenuItemPreparation> MenuItemPreparations { get; set; } = null!;
    public DbSet<MenuItemPreparationStep> MenuItemPreparationSteps { get; set; } = null!;
    public DbSet<RecipeIngredient> RecipeIngredients { get; set; } = null!;
    public DbSet<SubRecipe> SubRecipes { get; set; } = null!;
    public DbSet<SubRecipeIngredient> SubRecipeIngredients { get; set; } = null!;

    // === Purchases ===
    public DbSet<Supplier> Suppliers { get; set; } = null!;
    public DbSet<Purchase> Purchases { get; set; } = null!;
    public DbSet<PurchaseItem> PurchaseItems { get; set; } = null!;

    // === Inventario ===
    public DbSet<InventoryCountArea> InventoryCountAreas { get; set; } = null!;
    public DbSet<InventoryCountMember> InventoryCountMembers { get; set; } = null!;
    public DbSet<InventoryCountRule> InventoryCountRules { get; set; } = null!;
    public DbSet<StaffInventoryCount> StaffInventoryCounts { get; set; } = null!;
    public DbSet<StaffInventoryCountLine> StaffInventoryCountLines { get; set; } = null!;
    public DbSet<MeasurementUnit> MeasurementUnits { get; set; } = null!;
    public DbSet<UnitConversion> UnitConversions { get; set; } = null!;
    public DbSet<InventoryCategory> InventoryCategories { get; set; } = null!;
    public DbSet<InventoryArticle> InventoryArticles { get; set; } = null!;
    public DbSet<Warehouse> Warehouses { get; set; } = null!;
    public DbSet<WarehouseStock> WarehouseStock { get; set; } = null!;
    public DbSet<StockMovement> StockMovements { get; set; } = null!;
    public DbSet<StockReservation> StockReservations { get; set; } = null!;
    public DbSet<ProductionRecipe> ProductionRecipes { get; set; } = null!;
    public DbSet<ProductionRecipeIngredient> ProductionRecipeIngredients { get; set; } = null!;
    public DbSet<ProductionRecipePreparationStep> ProductionRecipePreparationSteps { get; set; } = null!;
    public DbSet<ProductionOrder> ProductionOrders { get; set; } = null!;
    public DbSet<ProductionOrderIngredient> ProductionOrderIngredients { get; set; } = null!;
    public DbSet<ProductionOrderMovement> ProductionOrderMovements { get; set; } = null!;

    // === Finance ===
    public DbSet<CostCenter> CostCenters { get; set; } = null!;
    public DbSet<ExpenseCategory> ExpenseCategories { get; set; } = null!;
    public DbSet<Expense> Expenses { get; set; } = null!;
    public DbSet<SaleTip> SaleTips { get; set; } = null!;
    public DbSet<LoyaltyProgram> LoyaltyPrograms { get; set; } = null!;
    public DbSet<LoyaltyMember> LoyaltyMembers { get; set; } = null!;
    public DbSet<LoyaltyPhoneChallenge> LoyaltyPhoneChallenges { get; set; } = null!;
    public DbSet<LoyaltyContribution> LoyaltyContributions { get; set; } = null!;
    public DbSet<LoyaltyVisit> LoyaltyVisits { get; set; } = null!;
    public DbSet<LoyaltyReward> LoyaltyRewards { get; set; } = null!;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Establece la codificación por defecto y otras configuraciones PostgreSQL
        modelBuilder.HasPostgresExtension("uuid-ossp");

        // Aplica todas las configuraciones de entidades
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(GrimorioDbContext).Assembly);
    }

    /// <summary>
    /// Sobrescribe SaveChanges para auditoría automática.
    /// Registra CreatedBy, UpdatedBy, UpdatedAt en todas las entidades.
    /// </summary>
    public override int SaveChanges()
    {
        ApplyAuditingAndSoftDelete();
        return base.SaveChanges();
    }

    /// <summary>
    /// Versión asincrónica de SaveChanges con auditoría.
    /// </summary>
    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        ApplyAuditingAndSoftDelete();
        return await base.SaveChangesAsync(cancellationToken);
    }

    private void ApplyAuditingAndSoftDelete()
    {
        var userId = _currentUserContext?.UserId ?? Guid.Empty;
        var now = DateTime.UtcNow;

        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.Entity is not Grimorio.SharedKernel.BaseEntity baseEntity)
                continue;

            switch (entry.State)
            {
                case EntityState.Added:
                    baseEntity.CreatedAt = now;
                    baseEntity.CreatedBy = userId;
                    break;

                case EntityState.Modified:
                    baseEntity.UpdatedAt = now;
                    baseEntity.UpdatedBy = userId;
                    if (baseEntity.IsDeleted && baseEntity.DeletedAt == null)
                    {
                        baseEntity.DeletedAt = now;
                        baseEntity.DeletedBy = userId;
                    }
                    break;

                case EntityState.Deleted:
                    entry.State = EntityState.Modified;
                    baseEntity.IsDeleted = true;
                    baseEntity.DeletedAt = now;
                    baseEntity.DeletedBy = userId;
                    break;
            }
        }
    }
}
