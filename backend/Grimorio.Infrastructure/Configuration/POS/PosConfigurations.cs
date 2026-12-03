using Grimorio.Domain.Entities.POS;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grimorio.Infrastructure.Configuration.POS;

public class EstacionTrabajoConfiguration : IEntityTypeConfiguration<WorkStation>
{
    public void Configure(EntityTypeBuilder<WorkStation> builder)
    {
        builder.ToTable("WorkStations", "pos");

        builder.Property(x => x.Name)
            .IsRequired()
            .HasMaxLength(120);

        builder.Property(x => x.Type)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();

        builder.HasIndex(x => new { x.BranchId, x.Name })
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false");
    }
}

public class OrdenConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("Orders", "pos");

        builder.Property(x => x.Type)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.Status)
            .HasConversion<string>()
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.CustomerName).HasMaxLength(200);
        builder.Property(x => x.DeliveryAddress).HasMaxLength(400);
        builder.Property(x => x.Notes).HasMaxLength(500);
        builder.Property(x => x.Subtotal).HasColumnType("numeric(18,2)");
        builder.Property(x => x.DeliveryFee).HasPrecision(18, 2);
        builder.Property(x => x.DeliveryTaxPercentage).HasPrecision(8, 2);
        builder.Property(x => x.DeliveryTaxSriCode).HasMaxLength(10);
        builder.Property(x => x.DiscountTotal).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TaxableBase15).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TaxableBase0).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TaxableBaseExempt).HasColumnType("numeric(18,2)");
        builder.Property(x => x.Iva15).HasColumnType("numeric(18,2)");
        builder.Property(x => x.Ice).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TaxAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.Total).HasColumnType("numeric(18,2)");

        builder.HasOne(x => x.Table)
            .WithMany(x => x.Orders)
            .HasForeignKey(x => x.TableId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.BranchId, x.Status })
            .HasFilter("\"IsDeleted\" = false");

        builder.HasIndex(x => new { x.BranchId, x.PaidAt, x.Status, x.CreatedAt })
            .HasFilter("\"IsDeleted\" = false");

        builder.HasIndex(x => new { x.BranchId, x.Number });

        builder.HasIndex(x => new { x.BranchId, x.PublicSubmissionId })
            .IsUnique()
            .HasFilter("\"PublicSubmissionId\" IS NOT NULL AND \"IsDeleted\" = false");
    }
}

public class OrdenItemConfiguration : IEntityTypeConfiguration<OrderItem>
{
    public void Configure(EntityTypeBuilder<OrderItem> builder)
    {
        builder.ToTable("OrderItems", "pos");
        builder.Navigation(x => x.PreparationTasks).AutoInclude();
        builder.HasOne(x => x.Correction).WithOne(c => c.OriginalItem)
            .HasForeignKey<OrderItemCorrection>(c => c.OriginalItemId).OnDelete(DeleteBehavior.Restrict);
        builder.Navigation(x => x.Correction).AutoInclude();

        builder.Property(x => x.Status)
            .HasConversion<string>()
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.Notes).HasMaxLength(300);
        builder.Property(x => x.PromotionName).HasMaxLength(160);
        builder.Property(x => x.PromotionCashDiscountAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.PromotionCardDiscountAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.IsTakeout).HasDefaultValue(false);
        builder.Property(x => x.UnitPrice).HasColumnType("numeric(18,2)");
        builder.Property(x => x.DiscountPct).HasColumnType("numeric(5,2)");
        builder.Property(x => x.DiscountAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TaxAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.TotalPrice).HasColumnType("numeric(18,2)");

        builder.HasOne(x => x.Order)
            .WithMany(x => x.Items)
            .HasForeignKey(x => x.OrderId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.Station)
            .WithMany(x => x.Items)
            .HasForeignKey(x => x.StationId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(x => x.Promotion)
            .WithMany(x => x.OrderItems)
            .HasForeignKey(x => x.PromotionId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(x => x.TaxRate)
            .WithMany()
            .HasForeignKey(x => x.TaxRateId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasIndex(x => new { x.BranchId, x.OrderId });
        builder.HasIndex(x => new { x.BranchId, x.OrderId, x.UpdateIdempotencyKey })
            .HasFilter("\"UpdateIdempotencyKey\" IS NOT NULL AND \"IsDeleted\" = false");
        builder.HasIndex(x => new { x.StationId, x.Status })
            .HasFilter("\"IsDeleted\" = false");
    }
}

public class PromotionConfiguration : IEntityTypeConfiguration<Promotion>
{
    public void Configure(EntityTypeBuilder<Promotion> builder)
    {
        builder.ToTable("Promotions", "pos");

        builder.Property(x => x.Name)
            .IsRequired()
            .HasMaxLength(160);
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Type)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();
        builder.Property(x => x.DiscountPercent).HasColumnType("numeric(5,2)");
        builder.Property(x => x.DiscountAmount).HasColumnType("numeric(18,2)");
        builder.Property(x => x.FixedPrice).HasColumnType("numeric(18,2)");
        builder.Property(x => x.PaymentPolicy)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();
        builder.Property(x => x.CardPrice).HasColumnType("numeric(18,2)");
        builder.Property(x => x.CardDiscountPercent).HasColumnType("numeric(5,2)");
        builder.Property(x => x.Priority).HasDefaultValue(0);

        builder.HasIndex(x => new { x.BranchId, x.IsActive, x.Priority })
            .HasFilter("\"IsDeleted\" = false");

        builder.HasIndex(x => new { x.BranchId, x.Name })
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false");
    }
}

public class PromotionMenuItemConfiguration : IEntityTypeConfiguration<PromotionMenuItem>
{
    public void Configure(EntityTypeBuilder<PromotionMenuItem> builder)
    {
        builder.ToTable("PromotionMenuItems", "pos");

        builder.HasOne(x => x.Promotion)
            .WithMany(x => x.MenuItems)
            .HasForeignKey(x => x.PromotionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.MenuItem)
            .WithMany()
            .HasForeignKey(x => x.MenuItemId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.BranchId, x.PromotionId, x.MenuItemId })
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false");
    }
}

public class PromotionMenuCategoryConfiguration : IEntityTypeConfiguration<PromotionMenuCategory>
{
    public void Configure(EntityTypeBuilder<PromotionMenuCategory> builder)
    {
        builder.ToTable("PromotionMenuCategories", "pos");

        builder.HasOne(x => x.Promotion)
            .WithMany(x => x.MenuCategories)
            .HasForeignKey(x => x.PromotionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.MenuCategory)
            .WithMany()
            .HasForeignKey(x => x.MenuCategoryId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.BranchId, x.PromotionId, x.MenuCategoryId })
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false");
    }
}


public class RestaurantTableConfiguration : IEntityTypeConfiguration<RestaurantTable>
{
    public void Configure(EntityTypeBuilder<RestaurantTable> builder)
    {
        builder.ToTable("RestaurantTables", "pos");

        builder.Property(x => x.Code)
            .IsRequired()
            .HasMaxLength(40);

        builder.Property(x => x.Area)
            .HasMaxLength(120);

        builder.Property(x => x.PublicToken)
            .IsRequired()
            .HasMaxLength(80);

        builder.HasIndex(x => new { x.BranchId, x.Code, x.Area })
            .HasDatabaseName("IX_RestaurantTables_BranchId_Code_Area")
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false AND \"Area\" IS NOT NULL");

        builder.HasIndex(x => new { x.BranchId, x.Code })
            .HasDatabaseName("IX_RestaurantTables_BranchId_Code_NoArea")
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false AND \"Area\" IS NULL");

        builder.HasIndex(x => x.PublicToken)
            .IsUnique()
            .HasFilter("\"IsDeleted\" = false");

        builder.Property(x => x.PosX).HasDefaultValue(0);
        builder.Property(x => x.PosY).HasDefaultValue(0);
    }
}

public class OrderItemModifierSelectionConfiguration : IEntityTypeConfiguration<OrderItemModifierSelection>
{
    public void Configure(EntityTypeBuilder<OrderItemModifierSelection> builder)
    {
        builder.ToTable("OrderItemModifierSelections", "pos");
        builder.Property(x => x.AdditionalIngredientsJson).HasColumnType("jsonb").HasDefaultValue("[]").IsRequired();

        builder.Property(x => x.GroupName).IsRequired().HasMaxLength(120);
        builder.Property(x => x.OptionName).IsRequired().HasMaxLength(120);
        builder.Property(x => x.UnitPriceDelta).HasColumnType("numeric(18,2)");
        builder.Property(x => x.InventoryQuantity).HasColumnType("numeric(18,4)");

        builder.HasOne(x => x.OrderItem)
            .WithMany(x => x.ModifierSelections)
            .HasForeignKey(x => x.OrderItemId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.ModifierGroup)
            .WithMany()
            .HasForeignKey(x => x.ModifierGroupId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.ModifierOption)
            .WithMany()
            .HasForeignKey(x => x.ModifierOptionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.Article)
            .WithMany()
            .HasForeignKey(x => x.ArticleId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.Unit)
            .WithMany()
            .HasForeignKey(x => x.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => x.OrderItemId);
        builder.HasIndex(x => new { x.BranchId, x.ModifierGroupId });
    }
}

public class TableServiceRequestConfiguration : IEntityTypeConfiguration<TableServiceRequest>
{
    public void Configure(EntityTypeBuilder<TableServiceRequest> builder)
    {
        builder.ToTable("TableServiceRequests", "pos");

        builder.Property(x => x.Type)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();

        builder.Property(x => x.Status)
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();

        builder.Property(x => x.CustomMessage)
            .HasMaxLength(400);

        builder.Property(x => x.TakenByName)
            .HasMaxLength(180);

        builder.Property(x => x.ClientFingerprint)
            .HasMaxLength(120);

        builder.Property(x => x.SourceIp)
            .HasMaxLength(120);

        builder.HasOne(x => x.RestaurantTable)
            .WithMany(x => x.ServiceRequests)
            .HasForeignKey(x => x.RestaurantTableId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.BranchId, x.RestaurantTableId, x.RequestedAt })
            .HasFilter("\"IsDeleted\" = false");

        builder.HasIndex(x => new { x.BranchId, x.Status, x.RequestedAt })
            .HasFilter("\"IsDeleted\" = false");
    }
}
