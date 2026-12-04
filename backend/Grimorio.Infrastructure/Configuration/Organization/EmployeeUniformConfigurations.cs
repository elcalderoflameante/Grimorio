using Grimorio.Domain.Entities.Organization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grimorio.Infrastructure.Configuration.Organization;

public class EmployeeUniformDeliveryConfiguration : BaseEntityConfiguration<EmployeeUniformDelivery>
{
    public override void Configure(EntityTypeBuilder<EmployeeUniformDelivery> b)
    {
        base.Configure(b);
        b.ToTable("EmployeeUniformDeliveries", "organization");
        b.Property(x => x.EmployeeName).HasMaxLength(300).IsRequired();
        b.Property(x => x.EmployeeIdentification).HasMaxLength(30).IsRequired();
        b.Property(x => x.DeliveredByName).HasMaxLength(300).IsRequired();
        b.Property(x => x.CancelledByName).HasMaxLength(300);
        b.Property(x => x.Notes).HasMaxLength(1000);
        b.Property(x => x.CancellationReason).HasMaxLength(500);
        b.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.BranchId, x.RequestId }).IsUnique();
        b.HasIndex(x => new { x.BranchId, x.EmployeeId, x.DeliveryDate });
    }
}

public class EmployeeUniformItemConfiguration : BaseEntityConfiguration<EmployeeUniformItem>
{
    public override void Configure(EntityTypeBuilder<EmployeeUniformItem> b)
    {
        base.Configure(b);
        b.ToTable("EmployeeUniformItems", "organization", t => t.HasCheckConstraint("CK_UniformItem_Quantity", "\"Quantity\" > 0"));
        b.Property(x => x.Garment).HasMaxLength(150).IsRequired();
        b.Property(x => x.Size).HasMaxLength(30);
        b.Property(x => x.UsageState).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Condition).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Notes).HasMaxLength(500);
        b.HasOne(x => x.Delivery).WithMany(x => x.Items).HasForeignKey(x => x.DeliveryId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.DeliveryId, x.LineNumber }).IsUnique();
    }
}

public class EmployeeUniformReturnConfiguration : BaseEntityConfiguration<EmployeeUniformReturn>
{
    public override void Configure(EntityTypeBuilder<EmployeeUniformReturn> b)
    {
        base.Configure(b);
        b.ToTable("EmployeeUniformReturns", "organization", t => t.HasCheckConstraint("CK_UniformReturn_Quantity", "\"Quantity\" > 0"));
        b.Property(x => x.UsageState).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Condition).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Notes).HasMaxLength(500);
        b.Property(x => x.ReceivedByName).HasMaxLength(300).IsRequired();
        b.HasOne(x => x.Item).WithMany(x => x.Returns).HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.BranchId, x.RequestId }).IsUnique();
    }
}
