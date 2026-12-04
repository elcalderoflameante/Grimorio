using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Employees;

internal static class Uniforms
{
    internal static IQueryable<EmployeeUniformDelivery> Deliveries(GrimorioDbContext db) => db.EmployeeUniformDeliveries
        .Include(d => d.Items).ThenInclude(i => i.Returns).AsSplitQuery();

    internal static async Task<Employee> EmployeeAsync(GrimorioDbContext db, Guid branch, Guid employee, bool locked, CancellationToken ct)
    {
        if (locked)
            await db.Employees.FromSqlInterpolated($"SELECT * FROM organization.\"Employees\" WHERE \"Id\" = {employee} AND \"BranchId\" = {branch} AND NOT \"IsDeleted\" FOR UPDATE")
                .AsNoTracking().FirstOrDefaultAsync(ct);
        return await db.Employees.SingleOrDefaultAsync(e => e.Id == employee && e.BranchId == branch, ct)
            ?? throw new KeyNotFoundException("Empleado no encontrado.");
    }

    internal static async Task<string> ActorAsync(GrimorioDbContext db, Guid branch, Guid actor, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == actor && u.BranchId == branch && u.IsActive, ct)
            ?? throw new InvalidOperationException("El usuario responsable no esta activo en esta sucursal.");
        return $"{user.FirstName} {user.LastName}".Trim();
    }

    internal static async Task CheckDate(GrimorioDbContext db, Guid branch, DateOnly date, CancellationToken ct)
    {
        var zone = await db.Branches.Where(b => b.Id == branch).Select(b => b.TimeZoneId).SingleAsync(ct);
        if (date < new DateOnly(2000, 1, 1) || date > BranchTimeZone.DateFromUtc(DateTime.UtcNow, zone))
            throw new InvalidOperationException("La fecha no puede ser futura ni anterior al ano 2000.");
    }

    internal static string? Text(string? value, int max, bool required = false)
    {
        var normalized = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        if ((required && normalized == null) || normalized?.Length > max)
            throw new InvalidOperationException($"Revisa los textos requeridos y su longitud maxima ({max}).");
        return normalized;
    }
    internal static T EnumValue<T>(string value) where T : struct, Enum =>
        Enum.TryParse<T>(value, true, out var parsed) && Enum.IsDefined(parsed) ? parsed
            : throw new InvalidOperationException("Estado o condicion de uniforme no valido.");
    internal static void Quantity(int value) {
        if (value is < 1 or > 1000) throw new InvalidOperationException("La cantidad debe estar entre 1 y 1000 unidades.");
    }
    internal static void Request(Guid request) {
        if (request == Guid.Empty) throw new InvalidOperationException("La operacion requiere un identificador para evitar duplicados.");
    }
    internal static async Task Save(GrimorioDbContext db, CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" }) {
            throw new InvalidOperationException("El identificador ya fue utilizado. Actualiza el historial antes de repetir la operacion.");
        }
    }

    internal static EmployeeUniformReturnDto Map(EmployeeUniformReturn r) => new() {
        Id = r.Id, RequestId = r.RequestId, ReturnDate = r.ReturnDate, RegisteredAt = r.CreatedAt,
        Quantity = r.Quantity, UsageState = r.UsageState.ToString(), Condition = r.Condition.ToString(),
        Notes = r.Notes, ReceivedByName = r.ReceivedByName,
    };
    internal static EmployeeUniformDeliveryDto Map(EmployeeUniformDelivery d) => new() {
        Id = d.Id, RequestId = d.RequestId, DeliveryDate = d.DeliveryDate, RegisteredAt = d.CreatedAt,
        EmployeeName = d.EmployeeName, EmployeeIdentification = d.EmployeeIdentification, DeliveredByName = d.DeliveredByName,
        Notes = d.Notes, CancelledAt = d.CancelledAt, CancelledByName = d.CancelledByName, CancellationReason = d.CancellationReason,
        Items = d.Items.Where(i => !i.IsDeleted).OrderBy(i => i.LineNumber).Select(i => new EmployeeUniformItemDto {
            Id = i.Id, Garment = i.Garment, Size = i.Size, Quantity = i.Quantity, UsageState = i.UsageState.ToString(),
            Condition = i.Condition.ToString(), RequiresReturn = i.RequiresReturn, Notes = i.Notes,
            ReturnedQuantity = i.Returns.Where(r => !r.IsDeleted).Sum(r => r.Quantity),
            RemainingQuantity = d.CancelledAt.HasValue ? 0 : i.Quantity - i.Returns.Where(r => !r.IsDeleted).Sum(r => r.Quantity),
            Returns = i.Returns.Where(r => !r.IsDeleted).OrderBy(r => r.ReturnDate).ThenBy(r => r.CreatedAt).Select(Map).ToList(),
        }).ToList(),
    };
}

public class GetEmployeeUniformsHandler(GrimorioDbContext db) : IRequestHandler<GetEmployeeUniformsQuery, EmployeeUniformHistoryDto>
{
    public async Task<EmployeeUniformHistoryDto> Handle(GetEmployeeUniformsQuery req, CancellationToken ct)
    {
        var employee = await Uniforms.EmployeeAsync(db, req.BranchId, req.EmployeeId, false, ct);
        var deliveries = await Uniforms.Deliveries(db).AsNoTracking().Where(d => d.BranchId == req.BranchId && d.EmployeeId == req.EmployeeId)
            .OrderByDescending(d => d.DeliveryDate).ThenByDescending(d => d.CreatedAt).ToListAsync(ct);
        var result = new EmployeeUniformHistoryDto {
            EmployeeId = employee.Id, EmployeeName = $"{employee.FirstName} {employee.LastName}".Trim(), EmployeeIsActive = employee.IsActive,
            BranchName = await db.Branches.Where(b => b.Id == req.BranchId).Select(b => b.Name).SingleAsync(ct),
            Deliveries = deliveries.Select(Uniforms.Map).ToList(),
        };
        var items = result.Deliveries.Where(d => !d.CancelledAt.HasValue).SelectMany(d => d.Items).ToList();
        result.DeliveredQuantity = items.Sum(i => i.Quantity);
        result.ReturnedQuantity = items.Sum(i => i.ReturnedQuantity);
        result.InPossessionQuantity = items.Sum(i => i.RemainingQuantity);
        result.PendingReturnQuantity = items.Where(i => i.RequiresReturn).Sum(i => i.RemainingQuantity);
        return result;
    }
}

public class CreateUniformDeliveryHandler(GrimorioDbContext db) : IRequestHandler<CreateUniformDeliveryCommand, EmployeeUniformDeliveryDto>
{
    public async Task<EmployeeUniformDeliveryDto> Handle(CreateUniformDeliveryCommand req, CancellationToken ct)
    {
        var data = req.Data;
        Uniforms.Request(data.RequestId);
        if (data.Items == null || data.Items.Count is < 1 or > 30 || data.Items.Any(i => i == null))
            throw new InvalidOperationException("Incluye entre 1 y 30 prendas en la entrega.");
        var notes = Uniforms.Text(data.Notes, 1000);
        var lines = data.Items.Select((i, n) => {
            Uniforms.Quantity(i.Quantity);
            return new EmployeeUniformItem {
                BranchId = req.BranchId, LineNumber = n + 1, Garment = Uniforms.Text(i.Garment, 150, true)!,
                Size = Uniforms.Text(i.Size, 30), Quantity = i.Quantity,
                UsageState = Uniforms.EnumValue<UniformUsageState>(i.UsageState), Condition = Uniforms.EnumValue<UniformCondition>(i.Condition),
                RequiresReturn = i.RequiresReturn, Notes = Uniforms.Text(i.Notes, 500),
            };
        }).ToList();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var employee = await Uniforms.EmployeeAsync(db, req.BranchId, req.EmployeeId, true, ct);
        var actor = await Uniforms.ActorAsync(db, req.BranchId, req.ActorId, ct);
        var existing = await Uniforms.Deliveries(db).SingleOrDefaultAsync(d => d.BranchId == req.BranchId && d.RequestId == data.RequestId, ct);
        if (existing != null) {
            var saved = existing.Items.OrderBy(i => i.LineNumber).ToList();
            if (existing.EmployeeId != req.EmployeeId || existing.DeliveryDate != data.DeliveryDate || existing.Notes != notes
                || saved.Count != lines.Count || saved.Where((s, n) => s.Garment != lines[n].Garment || s.Size != lines[n].Size
                    || s.Quantity != lines[n].Quantity || s.UsageState != lines[n].UsageState || s.Condition != lines[n].Condition
                    || s.RequiresReturn != lines[n].RequiresReturn || s.Notes != lines[n].Notes).Any())
                throw new InvalidOperationException("El identificador ya fue utilizado con otros datos de entrega.");
            return Uniforms.Map(existing);
        }
        if (!employee.IsActive) throw new InvalidOperationException("No se pueden entregar uniformes a un empleado inactivo.");
        await Uniforms.CheckDate(db, req.BranchId, data.DeliveryDate, ct);
        var delivery = new EmployeeUniformDelivery {
            BranchId = req.BranchId, EmployeeId = employee.Id, RequestId = data.RequestId, DeliveryDate = data.DeliveryDate,
            EmployeeName = $"{employee.FirstName} {employee.LastName}".Trim(), EmployeeIdentification = employee.IdentificationNumber,
            DeliveredBy = req.ActorId, DeliveredByName = actor, Notes = notes, Items = lines,
        };
        db.EmployeeUniformDeliveries.Add(delivery);
        await Uniforms.Save(db, ct); await tx.CommitAsync(ct);
        return Uniforms.Map(delivery);
    }
}

public class CreateUniformReturnHandler(GrimorioDbContext db) : IRequestHandler<CreateUniformReturnCommand, EmployeeUniformReturnDto>
{
    public async Task<EmployeeUniformReturnDto> Handle(CreateUniformReturnCommand req, CancellationToken ct)
    {
        var data = req.Data;
        Uniforms.Request(data.RequestId); Uniforms.Quantity(data.Quantity);
        var usage = Uniforms.EnumValue<UniformUsageState>(data.UsageState);
        var condition = Uniforms.EnumValue<UniformCondition>(data.Condition);
        var notes = Uniforms.Text(data.Notes, 500);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Uniforms.EmployeeAsync(db, req.BranchId, req.EmployeeId, true, ct);
        var actor = await Uniforms.ActorAsync(db, req.BranchId, req.ActorId, ct);
        var existing = await db.EmployeeUniformReturns.Include(r => r.Item).ThenInclude(i => i!.Delivery)
            .SingleOrDefaultAsync(r => r.BranchId == req.BranchId && r.RequestId == data.RequestId, ct);
        if (existing != null) {
            if (existing.ItemId != req.ItemId || existing.Item?.Delivery?.EmployeeId != req.EmployeeId || existing.ReturnDate != data.ReturnDate
                || existing.Quantity != data.Quantity || existing.UsageState != usage || existing.Condition != condition || existing.Notes != notes)
                throw new InvalidOperationException("El identificador ya fue utilizado con otros datos de devolucion.");
            return Uniforms.Map(existing);
        }
        var item = await db.EmployeeUniformItems.Include(i => i.Delivery).Include(i => i.Returns)
            .SingleOrDefaultAsync(i => i.Id == req.ItemId && i.BranchId == req.BranchId
                && i.Delivery!.EmployeeId == req.EmployeeId && i.Delivery.BranchId == req.BranchId && !i.Delivery.IsDeleted, ct)
            ?? throw new KeyNotFoundException("Prenda no encontrada para este empleado.");
        if (item.Delivery!.CancelledAt.HasValue) throw new InvalidOperationException("La entrega esta anulada.");
        await Uniforms.CheckDate(db, req.BranchId, data.ReturnDate, ct);
        if (data.ReturnDate < item.Delivery.DeliveryDate) throw new InvalidOperationException("La devolucion no puede ser anterior a la entrega.");
        if (data.Quantity > item.Quantity - item.Returns.Sum(r => r.Quantity))
            throw new InvalidOperationException("La cantidad supera las unidades pendientes de devolver.");
        var returned = new EmployeeUniformReturn {
            BranchId = req.BranchId, ItemId = item.Id, RequestId = data.RequestId, ReturnDate = data.ReturnDate,
            Quantity = data.Quantity, UsageState = usage, Condition = condition, Notes = notes, ReceivedBy = req.ActorId, ReceivedByName = actor,
        };
        db.EmployeeUniformReturns.Add(returned);
        await Uniforms.Save(db, ct); await tx.CommitAsync(ct);
        return Uniforms.Map(returned);
    }
}

public class CancelUniformDeliveryHandler(GrimorioDbContext db) : IRequestHandler<CancelUniformDeliveryCommand, EmployeeUniformDeliveryDto>
{
    public async Task<EmployeeUniformDeliveryDto> Handle(CancelUniformDeliveryCommand req, CancellationToken ct)
    {
        var reason = Uniforms.Text(req.Reason, 500, true)!;
        if (reason.Length < 5) throw new InvalidOperationException("Escribe un motivo de anulacion de al menos 5 caracteres.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Uniforms.EmployeeAsync(db, req.BranchId, req.EmployeeId, true, ct);
        var actor = await Uniforms.ActorAsync(db, req.BranchId, req.ActorId, ct);
        var delivery = await Uniforms.Deliveries(db).SingleOrDefaultAsync(d => d.Id == req.DeliveryId
            && d.BranchId == req.BranchId && d.EmployeeId == req.EmployeeId, ct)
            ?? throw new KeyNotFoundException("Entrega no encontrada.");
        if (delivery.CancelledAt.HasValue) return Uniforms.Map(delivery);
        if (delivery.Items.Any(i => i.Returns.Count > 0)) throw new InvalidOperationException("No se puede anular una entrega con devoluciones registradas.");
        delivery.CancelledAt = DateTime.UtcNow; delivery.CancelledBy = req.ActorId;
        delivery.CancelledByName = actor; delivery.CancellationReason = reason;
        await Uniforms.Save(db, ct); await tx.CommitAsync(ct);
        return Uniforms.Map(delivery);
    }
}
