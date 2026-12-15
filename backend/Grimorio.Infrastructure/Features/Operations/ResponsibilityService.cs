using System.Text.Json;
using System.Globalization;
using Grimorio.Application.Abstractions;
using Grimorio.Application.DTOs;
using Grimorio.Domain.Entities.Operations;
using Grimorio.Domain.Entities.Scheduling;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Operations;

public class ResponsibilityService(GrimorioDbContext db, ICurrentUserContext user)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly CompareInfo SlotNameComparison = CultureInfo.GetCultureInfo("es").CompareInfo;
    private static T Read<T>(string value) => JsonSerializer.Deserialize<T>(value, Json)!;
    private static string Write<T>(T value) => JsonSerializer.Serialize(value, Json);

    private IQueryable<Grimorio.Domain.Entities.Scheduling.WorkRole> SchedulingRoles(Guid branch) =>
        db.WorkRoles.Where(x => !x.IsDeleted && !x.WorkArea!.IsDeleted && x.WorkArea.BranchId == branch);

    private async Task Lock(Guid branch, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({$"responsibilities:{branch}"}))", ct);

    private async Task<Grimorio.Domain.Entities.Organization.Employee> Employee(Guid branch, CancellationToken ct) =>
        await db.Users.Where(u => u.Id == user.UserId && u.BranchId == branch && u.IsActive && !u.IsDeleted)
            .Select(u => u.Employee).FirstOrDefaultAsync(ct) is { IsActive: true } employee && employee.BranchId == branch && !employee.IsDeleted
            ? employee : throw new InvalidOperationException("Tu usuario debe estar vinculado a un empleado activo de esta sucursal.");

    public async Task<ResponsibilityCatalogDto> Catalog(Guid branch, CancellationToken ct)
    {
        var tasks = await db.ResponsibilityTasks.Where(x => x.BranchId == branch).OrderBy(x => x.Name).ToListAsync(ct);
        var assignments = await db.ResponsibilityAssignments.Where(x => x.BranchId == branch).OrderByDescending(x => x.FromDate).Take(500).ToListAsync(ct);
        var users = await db.Users.Where(x => x.BranchId == branch && x.IsActive && x.EmployeeId != null).Select(x => x.EmployeeId!.Value).ToListAsync(ct);
        var employees = await db.Employees.Where(x => x.BranchId == branch && x.IsActive).OrderBy(x => x.FirstName).ToListAsync(ct);
        return new()
        {
            Areas = await db.ResponsibilityAreas.Where(x => x.BranchId == branch).OrderBy(x => x.Name).Select(x => new ResponsibilityNamedDto { Id = x.Id, Name = x.Name, IsActive = x.IsActive }).ToListAsync(ct),
            Positions = await db.ResponsibilityPositions.Where(x => x.BranchId == branch).OrderBy(x => x.Name).Select(x => new ResponsibilityNamedDto { Id = x.Id, Name = x.Name, IsActive = x.IsActive, WorkRoleId = x.WorkRoleId, RoleSlot = x.RoleSlot }).ToListAsync(ct),
            WorkRoles = await SchedulingRoles(branch)
                .OrderBy(x => x.WorkArea!.Name).ThenBy(x => x.Name)
                .Select(x => new ResponsibilityWorkRoleDto(x.Id, x.Name, x.WorkArea!.Name)).ToListAsync(ct),
            Employees = employees.Select(x => new ResponsibilityEmployeeDto(x.Id, $"{x.FirstName} {x.LastName}".Trim(), users.Contains(x.Id))).ToList(),
            Tasks = tasks.Select(MapTask).ToList(), Assignments = assignments.Select(MapAssignment).ToList(),
        };
    }

    public async Task<ResponsibilityNamedDto> SaveNamed(Guid branch, string kind, ResponsibilityNamedDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Name) || dto.Name.Length > 120) throw new InvalidOperationException("Escribe un nombre de hasta 120 caracteres.");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var name = dto.Name.Trim();
        if (kind == "areas")
        {
            if (await db.ResponsibilityAreas.AnyAsync(x => x.BranchId == branch && x.Id != dto.Id && x.Name.ToLower() == name.ToLower(), ct)) throw new InvalidOperationException("Ya existe un area con ese nombre.");
            var area = dto.Id == Guid.Empty ? new ResponsibilityArea { BranchId = branch } : await db.ResponsibilityAreas.SingleOrDefaultAsync(x => x.Id == dto.Id && x.BranchId == branch, ct) ?? throw new InvalidOperationException("Area no encontrada.");
            if (dto.Id == Guid.Empty) db.ResponsibilityAreas.Add(area);
            area.Name = name; area.IsActive = dto.IsActive; dto.Id = area.Id;
        }
        else if (kind == "positions")
        {
            if (dto.RoleSlot is < 1 || (dto.RoleSlot.HasValue && !dto.WorkRoleId.HasValue))
                throw new InvalidOperationException("Selecciona un rol de Horarios y un numero de casillero valido.");
            if (dto.WorkRoleId.HasValue && !await SchedulingRoles(branch).AnyAsync(x => x.Id == dto.WorkRoleId, ct))
                throw new InvalidOperationException("Selecciona un rol de Horarios de esta sucursal.");
            if (await db.ResponsibilityPositions.AnyAsync(x => x.BranchId == branch && x.Id != dto.Id && x.Name.ToLower() == name.ToLower(), ct)) throw new InvalidOperationException("Ya existe un puesto con ese nombre.");
            var position = dto.Id == Guid.Empty ? new ResponsibilityPosition { BranchId = branch } : await db.ResponsibilityPositions.SingleOrDefaultAsync(x => x.Id == dto.Id && x.BranchId == branch, ct) ?? throw new InvalidOperationException("Puesto no encontrado.");
            if (dto.Id == Guid.Empty) db.ResponsibilityPositions.Add(position);
            position.Name = name; position.IsActive = dto.IsActive; dto.Id = position.Id;
            position.WorkRoleId = dto.WorkRoleId; position.RoleSlot = dto.RoleSlot;
        }
        else throw new InvalidOperationException("Catalogo no valido.");
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); dto.Name = name; return dto;
    }

    public async Task<ResponsibilityTaskDto> SaveTask(Guid branch, ResponsibilityTaskDto dto, CancellationToken ct)
    {
        if (!Enum.TryParse<ResponsibilityFrequency>(dto.Frequency, out var frequency) || !Enum.IsDefined(frequency)
            || !Enum.TryParse<ResponsibilityStage>(dto.Stage, out var stage) || !Enum.IsDefined(stage)
            || !Enum.TryParse<ResponsibilityPhotoMode>(dto.PhotoMode, out var photo) || !Enum.IsDefined(photo)) throw new InvalidOperationException("Frecuencia, momento o evidencia no validos.");
        if (string.IsNullOrWhiteSpace(dto.Name) || dto.Name.Length > 160 || dto.Instructions.Length > 2000 || dto.AnchorDate.Year < 2020
            || dto.DaysOfWeekMask is < 1 or > 127 || dto.EveryNDays is < 1 or > 366 || dto.WindowMinutes is < 5 or > 240
            || (dto.IntervalMinutes.HasValue && (stage != ResponsibilityStage.DuringShift || dto.IntervalMinutes is < 15 or > 720))) throw new InvalidOperationException("Revisa los datos y la programacion de la tarea.");
        if (dto.Checklist.Count > 30 || dto.Checklist.Select(x => x.Key).Distinct().Count() != dto.Checklist.Count
            || dto.Checklist.Any(x => string.IsNullOrWhiteSpace(x.Key) || x.Key.Length > 50 || string.IsNullOrWhiteSpace(x.Label) || x.Label.Length > 150
                || x.Options.Count is < 2 or > 10 || x.Options.Distinct().Count() != x.Options.Count || x.Options.Any(o => string.IsNullOrWhiteSpace(o) || o.Length > 100))) throw new InvalidOperationException("Cada control requiere una clave distinta, nombre y entre 2 y 10 opciones.");
        if (!await db.ResponsibilityAreas.AnyAsync(x => x.Id == dto.AreaId && x.BranchId == branch && x.IsActive, ct)
            || !await db.ResponsibilityPositions.AnyAsync(x => x.Id == dto.PositionId && x.BranchId == branch && x.IsActive, ct)) throw new InvalidOperationException("Selecciona un area y puesto activos de esta sucursal.");
        var task = dto.Id == Guid.Empty ? new ResponsibilityTask { BranchId = branch } : await db.ResponsibilityTasks.SingleOrDefaultAsync(x => x.Id == dto.Id && x.BranchId == branch, ct) ?? throw new InvalidOperationException("Tarea no encontrada.");
        if (dto.Checklist.Any(x => x.AttentionOptions.Any(option => !x.Options.Contains(option)))) throw new InvalidOperationException("Las respuestas que requieren novedad deben pertenecer a las opciones del control.");
        if (dto.Id == Guid.Empty) db.ResponsibilityTasks.Add(task);
        task.Name = dto.Name.Trim(); task.Instructions = dto.Instructions.Trim(); task.AreaId = dto.AreaId; task.PositionId = dto.PositionId;
        task.Frequency = frequency; task.Stage = stage; task.PhotoMode = photo; task.AnchorDate = dto.AnchorDate; task.DaysOfWeekMask = dto.DaysOfWeekMask;
        task.EveryNDays = dto.EveryNDays; task.IntervalMinutes = dto.IntervalMinutes; task.WindowMinutes = dto.WindowMinutes; task.ChecklistJson = Write(dto.Checklist); task.IsActive = dto.IsActive;
        await db.SaveChangesAsync(ct); return MapTask(task);
    }

    public async Task<ResponsibilityAssignmentDto> SaveAssignment(Guid branch, ResponsibilityAssignmentDto dto, CancellationToken ct)
    {
        if (dto.FromDate.Year < 2020 || dto.ToDate < dto.FromDate || dto.ToDate.DayNumber - dto.FromDate.DayNumber > 366
            || dto.ShiftStartTime < TimeSpan.Zero || dto.ShiftStartTime >= TimeSpan.FromDays(1)) throw new InvalidOperationException("Revisa las fechas y la hora del turno.");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        if (!await db.ResponsibilityPositions.AnyAsync(x => x.Id == dto.PositionId && x.BranchId == branch && x.IsActive, ct)
            || !await db.Employees.AnyAsync(x => x.Id == dto.EmployeeId && x.BranchId == branch && x.IsActive, ct)) throw new InvalidOperationException("El puesto y empleado deben estar activos en esta sucursal.");
        if (dto.IsActive && await db.ResponsibilityAssignments.AnyAsync(x => x.BranchId == branch && x.Id != dto.Id && x.IsActive
            && x.FromDate <= dto.ToDate && x.ToDate >= dto.FromDate && x.ShiftStartTime == dto.ShiftStartTime
            && (x.PositionId == dto.PositionId || x.EmployeeId == dto.EmployeeId), ct)) throw new InvalidOperationException("Ese puesto o empleado ya tiene una asignacion en ese periodo y turno. Edita la asignacion existente.");
        var assignment = dto.Id == Guid.Empty ? new ResponsibilityAssignment { BranchId = branch } : await db.ResponsibilityAssignments.SingleOrDefaultAsync(x => x.Id == dto.Id && x.BranchId == branch, ct) ?? throw new InvalidOperationException("Asignacion no encontrada.");
        if (dto.Id == Guid.Empty) db.ResponsibilityAssignments.Add(assignment);
        assignment.PositionId = dto.PositionId; assignment.EmployeeId = dto.EmployeeId; assignment.FromDate = dto.FromDate; assignment.ToDate = dto.ToDate; assignment.ShiftStartTime = dto.ShiftStartTime; assignment.IsActive = dto.IsActive;
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return MapAssignment(assignment);
    }

    public async Task Generate(Guid branch, CancellationToken ct)
    {
        var zone = await db.Branches.Where(x => x.Id == branch).Select(x => x.TimeZoneId).SingleAsync(ct);
        var now = DateTime.UtcNow;
        var today = BranchTimeZone.DateFromUtc(now, zone); var yesterday = today.AddDays(-1); var tomorrow = today.AddDays(1);
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var tasks = await db.ResponsibilityTasks.Include(x => x.Area).Include(x => x.Position).Where(x => x.BranchId == branch && x.IsActive && x.Area!.IsActive && x.Position!.IsActive).ToListAsync(ct);
        var assignments = await db.ResponsibilityAssignments.Where(x => x.BranchId == branch && x.IsActive && x.FromDate <= tomorrow && x.ToDate >= yesterday).ToListAsync(ct);
        var dateStart = yesterday.ToDateTime(TimeOnly.MinValue); var dateEnd = tomorrow.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var shifts = await db.ShiftAssignments.Include(x => x.Employee).Where(x => x.BranchId == branch && !x.IsDeleted && x.Date >= dateStart && x.Date < dateEnd && x.Employee!.IsActive).ToListAsync(ct);
        var slots = await ResolveRoleSlots(branch, shifts, ct);
        // Retired activities still reserve their original shift/sequence key.
        var history = await db.ResponsibilityActivities.IgnoreQueryFilters().Where(x => x.BranchId == branch && x.WorkDate >= yesterday && x.WorkDate <= tomorrow)
            .Join(db.ShiftAssignments.IgnoreQueryFilters().Where(s => s.BranchId == branch), a => a.ShiftAssignmentId, s => s.Id,
                (a, s) => new { a.TaskId, a.ShiftAssignmentId, s.EmployeeId, s.WorkRoleId, s.RoleSlot, s.StartTime, a.Sequence, a.WorkDate, a.AvailableAtUtc, a.IsDeleted }).ToListAsync(ct);
        var keys = history.Select(x => (x.TaskId, x.ShiftAssignmentId, x.Sequence)).ToHashSet();
        var existing = history.Where(x => !x.IsDeleted).ToList();
        var times = existing.Select(x => (x.TaskId, x.WorkDate, x.AvailableAtUtc)).ToHashSet();
        var employeeTimes = existing.Select(x => (x.TaskId, x.EmployeeId, x.WorkDate, x.AvailableAtUtc)).ToHashSet();
        var scheduledTimes = existing.Where(x => x.RoleSlot.HasValue)
            .Select(x => (x.TaskId, x.WorkRoleId, x.StartTime, x.RoleSlot, x.WorkDate, x.AvailableAtUtc)).ToHashSet();
        foreach (var shift in shifts)
        {
            var date = DateOnly.FromDateTime(shift.Date);
            var start = shift.Date.Date.Add(shift.StartTime); var end = shift.Date.Date.Add(shift.EndTime); if (end <= start) end = end.AddDays(1);
            var utcEnd = BranchTimeZone.ToUtc(end, zone);
            var assignment = assignments.SingleOrDefault(x => x.EmployeeId == shift.EmployeeId && x.FromDate <= date && x.ToDate >= date && x.ShiftStartTime == shift.StartTime);
            foreach (var task in tasks.Where(x => (x.Position!.WorkRoleId.HasValue
                ? MatchesShift(x.Position, shift, slots)
                : x.PositionId == assignment?.PositionId) && ResponsibilitySchedule.IsDue(x, date)))
            {
                var linked = task.Position!.WorkRoleId.HasValue;
                var sequence = 0;
                foreach (var localTime in ResponsibilitySchedule.Times(task, start, end))
                {
                    var index = sequence++;
                    var utcTime = BranchTimeZone.ToUtc(localTime, zone);
                    var due = BranchTimeZone.ToUtc(ResponsibilitySchedule.DueAt(task, localTime, end), zone);
                    if (date == yesterday && ResponsibilitySchedule.RegistrationCloses(due) < now) continue;
                    if (date == tomorrow && ResponsibilitySchedule.RegistrationOpens(utcTime) > now) continue;
                    if (!keys.Add((task.Id, shift.Id, index))) continue;
                    if (linked)
                    {
                        var employeeTime = (task.Id, shift.EmployeeId, date, utcTime);
                        var roleSlot = slots.GetValueOrDefault(shift.Id);
                        var scheduledTime = (task.Id, shift.WorkRoleId, shift.StartTime, roleSlot, date, utcTime);
                        if (employeeTimes.Contains(employeeTime) ||
                            (roleSlot.HasValue && !scheduledTimes.Add(scheduledTime))) continue;
                        employeeTimes.Add(employeeTime);
                    }
                    else if (!times.Add((task.Id, date, utcTime))) continue;
                    db.ResponsibilityActivities.Add(new()
                    {
                        BranchId = branch, TaskId = task.Id, AssignmentId = linked ? null : assignment!.Id, ShiftAssignmentId = shift.Id, EmployeeId = shift.EmployeeId,
                        EmployeeName = $"{shift.Employee!.FirstName} {shift.Employee.LastName}".Trim(), TaskName = task.Name, AreaName = task.Area!.Name, PositionName = task.Position!.Name,
                        Instructions = task.Instructions, ChecklistJson = task.ChecklistJson, Stage = task.Stage, PhotoMode = task.PhotoMode, WorkDate = date, Sequence = index,
                        AvailableAtUtc = utcTime, DueAtUtc = due, ShiftEndsAtUtc = utcEnd,
                    });
                }
            }
        }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }

    private static bool MatchesShift(ResponsibilityPosition position, ShiftAssignment shift, Dictionary<Guid, int?> slots) =>
        position.WorkRoleId == shift.WorkRoleId && (!position.RoleSlot.HasValue || position.RoleSlot == slots.GetValueOrDefault(shift.Id));

    public async Task<List<ResponsibilityPendingChangeDto>> PreviewPending(Guid branch, DateOnly date, CancellationToken ct) =>
        (await PendingChanges(branch, date, ct)).Select(x => x.Preview).ToList();

    public async Task<int> RefreshPending(Guid branch, RefreshResponsibilityPendingDto request, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(branch, ct);
        var candidates = await PendingChanges(branch, request.Date, ct);
        var expected = request.Changes.ToHashSet();
        var selected = candidates.Where(x => expected.Contains(new(x.Preview.RetireId, x.Preview.KeepId))).ToList();
        if (selected.Count != expected.Count)
            throw new InvalidOperationException("La jornada cambio desde la vista previa. Revisa los pendientes nuevamente.");

        foreach (var item in selected)
        {
            item.Activity.Notes = $"Retirada por asignacion anterior. Se conserva la actividad {item.Preview.KeepId}.";
            item.Activity.IsDeleted = true;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return selected.Count;
    }

    private async Task<List<(ResponsibilityActivity Activity, ResponsibilityPendingChangeDto Preview)>> PendingChanges(
        Guid branch, DateOnly date, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var zone = await db.Branches.Where(x => x.Id == branch).Select(x => x.TimeZoneId).SingleAsync(ct);
        if (date != BranchTimeZone.DateFromUtc(now, zone))
            throw new InvalidOperationException("Solo se pueden actualizar pendientes de la jornada de hoy.");

        var target = date.ToDateTime(TimeOnly.MinValue);
        var shifts = await db.ShiftAssignments.Include(x => x.Employee)
            .Where(x => x.BranchId == branch && x.Date == target && !x.IsDeleted && x.Employee!.IsActive).ToListAsync(ct);
        var slots = await ResolveRoleSlots(branch, shifts, ct);
        var activeShifts = shifts.ToDictionary(x => x.Id);
        var tasks = await db.ResponsibilityTasks.Include(x => x.Position)
            .Where(x => x.BranchId == branch && x.IsActive && x.Area!.IsActive && x.Position!.IsActive &&
                x.Position.WorkRoleId.HasValue && x.Position.RoleSlot.HasValue).ToListAsync(ct);
        var positions = tasks.Where(x => ResponsibilitySchedule.IsDue(x, date)).ToDictionary(x => x.Id, x => x.Position!);
        var taskIds = positions.Keys.ToArray();
        var activities = await db.ResponsibilityActivities.Include(x => x.Evidence)
            .Where(x => x.BranchId == branch && x.WorkDate == date && taskIds.Contains(x.TaskId)).ToListAsync(ct);
        var sourceIds = activities.Select(x => x.ShiftAssignmentId).Distinct().ToArray();
        var sourceGroups = await db.ShiftAssignments.IgnoreQueryFilters()
            .Where(x => x.BranchId == branch && sourceIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => (x.WorkAreaId, x.WorkRoleId, x.StartTime), ct);
        var activityIds = activities.Select(x => x.Id).ToArray();
        var transferred = (await db.ResponsibilityTransfers.Where(x => x.BranchId == branch && activityIds.Contains(x.ActivityId))
            .Select(x => x.ActivityId).ToListAsync(ct)).ToHashSet();

        bool IsCurrent(ResponsibilityActivity activity) =>
            activeShifts.TryGetValue(activity.ShiftAssignmentId, out var shift) &&
            MatchesShift(positions[activity.TaskId], shift, slots) &&
            (activity.EmployeeId == shift.EmployeeId || transferred.Contains(activity.Id));

        var current = activities.Where(IsCurrent)
            .ToLookup(x => (x.TaskId, x.Sequence, x.AvailableAtUtc, sourceGroups[x.ShiftAssignmentId]));
        var result = new List<(ResponsibilityActivity, ResponsibilityPendingChangeDto)>();
        foreach (var activity in activities.Where(x => x.Status == ResponsibilityStatus.Pending &&
            string.IsNullOrWhiteSpace(x.Notes) && !transferred.Contains(x.Id) && !IsCurrent(x) &&
            !x.Evidence.Any(e => e.ReceivedAtUtc.HasValue || (!e.IsCancelled && e.ExpiresAtUtc.AddHours(48) >= now))))
        {
            if (!sourceGroups.TryGetValue(activity.ShiftAssignmentId, out var group)) continue;
            var copies = current[(activity.TaskId, activity.Sequence, activity.AvailableAtUtc, group)].Take(2).ToList();
            if (copies.Count != 1) continue;
            var keep = copies[0];
            result.Add((activity, new(activity.Id, keep.Id, activity.TaskName, activity.EmployeeName, keep.EmployeeName, activity.AvailableAtUtc)));
        }
        return result;
    }

    private record SlotTemplate(Guid WorkAreaId, Guid WorkRoleId, TimeSpan StartTime, TimeSpan EndTime, int RequiredCount);

    private async Task<Dictionary<Guid, int?>> ResolveRoleSlots(Guid branch, List<ShiftAssignment> shifts, CancellationToken ct)
    {
        var slots = shifts.ToDictionary(s => s.Id, s => s.RoleSlot);
        var dates = shifts.Where(s => !s.RoleSlot.HasValue).Select(s => s.Date.Date).Distinct().ToArray();
        if (dates.Length == 0) return slots;

        var days = dates.Select(d => d.DayOfWeek).Distinct().ToArray();
        var normal = await db.ShiftTemplates.Where(t => t.BranchId == branch && !t.IsDeleted && days.Contains(t.DayOfWeek))
            .Select(t => new { t.DayOfWeek, Template = new SlotTemplate(t.WorkAreaId, t.WorkRoleId, t.StartTime, t.EndTime, t.RequiredCount) }).ToListAsync(ct);
        var from = DateTime.SpecifyKind(dates.Min(), DateTimeKind.Utc);
        var until = DateTime.SpecifyKind(dates.Max().AddDays(1), DateTimeKind.Utc);
        var special = await db.SpecialDateTemplates.Where(t => !t.IsDeleted && !t.SpecialDate!.IsDeleted &&
                t.SpecialDate.BranchId == branch && t.SpecialDate.Date >= from && t.SpecialDate.Date < until)
            .Select(t => new { t.SpecialDate!.Date, Template = new SlotTemplate(t.WorkAreaId, t.WorkRoleId, t.StartTime, t.EndTime, t.RequiredCount) }).ToListAsync(ct);

        foreach (var date in dates)
        {
            var templates = special.Where(t => t.Date.Date == date).Select(t => t.Template).ToList();
            if (templates.Count == 0)
                templates = normal.Where(t => t.DayOfWeek == date.DayOfWeek).Select(t => t.Template).ToList();

            foreach (var group in shifts.Where(s => s.Date.Date == date).GroupBy(s => (s.WorkAreaId, s.WorkRoleId, s.StartTime)))
            {
                var legacy = group.Where(s => !s.RoleSlot.HasValue)
                    .OrderBy(s => PersonNameSortKey(s.Employee!), Comparer<string>.Create((a, b) =>
                        SlotNameComparison.Compare(a, b, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace)))
                    .ThenBy(s => s.Id).ToList();
                var reserved = group.Where(s => s.RoleSlot.HasValue).Select(s => s.RoleSlot!.Value).ToHashSet();
                var number = 0;
                foreach (var template in templates.Where(t => (t.WorkAreaId, t.WorkRoleId, t.StartTime) == group.Key).OrderBy(t => t.EndTime))
                {
                    for (var i = 0; i < template.RequiredCount; i++)
                    {
                        if (reserved.Contains(++number)) continue;
                        var index = legacy.FindIndex(s => s.EndTime == template.EndTime);
                        if (index < 0) continue;
                        slots[legacy[index].Id] = number;
                        legacy.RemoveAt(index);
                    }
                }
            }
        }
        return slots;
    }

    private static string PersonNameSortKey(Grimorio.Domain.Entities.Organization.Employee employee)
    {
        var parts = $"{employee.FirstName} {employee.LastName}".Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return parts.Length < 2 ? string.Join(' ', parts) : $"{string.Join(' ', parts.Skip(1))} {parts[0]}";
    }

    public async Task<ResponsibilityDayDto> Day(Guid branch, DateOnly? requestedDate, bool mine, CancellationToken ct)
    {
        await Generate(branch, ct);
        var zone = await db.Branches.Where(x => x.Id == branch).Select(x => x.TimeZoneId).SingleAsync(ct);
        var today = BranchTimeZone.DateFromUtc(DateTime.UtcNow, zone); var date = requestedDate ?? today;
        if (Math.Abs(date.DayNumber - today.DayNumber) > 366) throw new InvalidOperationException("Consulta fechas dentro del ultimo o proximo ano.");
        var query = db.ResponsibilityActivities.Include(x => x.Evidence).Where(x => x.BranchId == branch && x.WorkDate == date);
        if (mine)
        {
            var employee = await Employee(branch, ct);
            var now = DateTime.UtcNow;
            var recentDue = now.AddMinutes(-ResponsibilitySchedule.LateRegistrationMinutes);
            var earlyStart = now.AddMinutes(ResponsibilitySchedule.EarlyRegistrationMinutes);
            query = db.ResponsibilityActivities.Include(x => x.Evidence).Where(x => x.BranchId == branch && x.EmployeeId == employee.Id
                && (x.WorkDate == date || (!requestedDate.HasValue &&
                    ((x.WorkDate == today.AddDays(-1) && (x.DueAtUtc >= recentDue || x.ShiftEndsAtUtc >= now)) ||
                     (x.WorkDate == today.AddDays(1) && x.AvailableAtUtc <= earlyStart)))));
        }
        var activities = await query.OrderBy(x => x.AvailableAtUtc).ToListAsync(ct);
        return new() { WorkDate = date, Activities = activities.Select(a => MapActivity(a, !mine)).ToList(),
            Message = activities.Count == 0 ? "No hay actividades asignadas. Revisa con el encargado tu puesto operativo y horario." : null,
            Warnings = mine ? [] : await Warnings(branch, date, ct) };
    }

    private async Task<List<ResponsibilityScheduleWarningDto>> Warnings(Guid branch, DateOnly date, CancellationToken ct)
    {
        var tasks = await db.ResponsibilityTasks.Include(x => x.Position)
            .Where(x => x.BranchId == branch && x.IsActive && x.Area!.IsActive && x.Position!.IsActive).ToListAsync(ct);
        var positions = tasks.Where(t => ResponsibilitySchedule.IsDue(t, date)).Select(t => t.Position!).DistinctBy(p => p.Id);
        var assignments = await db.ResponsibilityAssignments.Where(x => x.BranchId == branch && x.IsActive && x.FromDate <= date && x.ToDate >= date).ToListAsync(ct);
        var target = date.ToDateTime(TimeOnly.MinValue);
        var shifts = await db.ShiftAssignments.Include(x => x.Employee)
            .Where(x => x.BranchId == branch && x.Date == target && !x.IsDeleted && x.Employee!.IsActive).ToListAsync(ct);
        var slots = await ResolveRoleSlots(branch, shifts, ct);
        var warnings = new List<ResponsibilityScheduleWarningDto>();
        var numberedTasks = tasks.Where(t => t.Position!.WorkRoleId.HasValue && t.Position.RoleSlot.HasValue)
            .ToDictionary(t => t.Id);
        if (numberedTasks.Count > 0)
        {
            var taskIds = numberedTasks.Keys.ToArray();
            var pendingActivities = await db.ResponsibilityActivities
                .Where(a => a.BranchId == branch && a.WorkDate == date && a.Status == ResponsibilityStatus.Pending &&
                    taskIds.Contains(a.TaskId) && !db.ResponsibilityTransfers.Any(t => t.ActivityId == a.Id))
                .Select(a => new { a.TaskId, a.ShiftAssignmentId, a.EmployeeName }).Distinct().ToListAsync(ct);
            var dayShifts = shifts.ToDictionary(s => s.Id);
            foreach (var activity in pendingActivities)
            {
                var task = numberedTasks[activity.TaskId];
                if (dayShifts.TryGetValue(activity.ShiftAssignmentId, out var shift) && !MatchesShift(task.Position!, shift, slots))
                    warnings.Add(new(task.PositionId, task.Position!.Name, date, shift.StartTime,
                        $"{activity.EmployeeName} tiene una actividad generada con la asignacion anterior. Revisa su responsable en la jornada."));
            }
        }
        var scheduledEmployees = shifts.Select(x => x.EmployeeId).ToHashSet();
        var retiredShiftIds = await db.ShiftAssignments.IgnoreQueryFilters()
            .Where(x => x.BranchId == branch && x.Date == target && x.IsDeleted).Select(x => x.Id).ToListAsync(ct);
        if (retiredShiftIds.Count > 0)
        {
            var pending = await db.ResponsibilityActivities
                .Where(x => x.BranchId == branch && x.WorkDate == date && x.Status == ResponsibilityStatus.Pending &&
                    retiredShiftIds.Contains(x.ShiftAssignmentId))
                .Select(x => new { x.PositionName, x.EmployeeId, x.EmployeeName }).Distinct().ToListAsync(ct);
            foreach (var owner in pending.Where(x => !scheduledEmployees.Contains(x.EmployeeId)))
                warnings.Add(new(Guid.Empty, owner.PositionName, date, TimeSpan.Zero,
                    $"{owner.EmployeeName} tiene tareas pendientes de un turno retirado. Revisa el reemplazo en la jornada."));
        }
        foreach (var position in positions)
        {
            if (position.WorkRoleId.HasValue)
            {
                if (!shifts.Any(s => MatchesShift(position, s, slots)))
                    warnings.Add(new(position.Id, position.Name, date, TimeSpan.Zero, "No hay un turno confirmado para este rol o casillero."));
                continue;
            }
            var owners = assignments.Where(x => x.PositionId == position.Id).ToList();
            if (owners.Count == 0) warnings.Add(new(position.Id, position.Name, date, TimeSpan.Zero, "Puesto sin responsable asignada para esta fecha."));
            foreach (var owner in owners.Where(a => !shifts.Any(s => s.EmployeeId == a.EmployeeId && s.StartTime == a.ShiftStartTime)))
                warnings.Add(new(position.Id, position.Name, date, owner.ShiftStartTime, "El empleado no tiene un turno guardado que empiece a esa hora. No se generaron actividades para esa asignacion."));
        }
        return warnings;
    }

    private async Task<ResponsibilityActivity> OwnActivity(Guid branch, Guid id, CancellationToken ct)
    {
        var employee = await Employee(branch, ct);
        return await db.ResponsibilityActivities.Include(x => x.Evidence).SingleOrDefaultAsync(x => x.Id == id && x.BranchId == branch && x.EmployeeId == employee.Id, ct)
            ?? throw new InvalidOperationException("La actividad no esta asignada a tu empleado.");
    }

    public async Task<ResponsibilityActivityDto> MyActivity(Guid branch, Guid id, CancellationToken ct) => MapActivity(await OwnActivity(branch, id, ct), false);

    public async Task CancelCapture(Guid branch, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var employee = await Employee(branch, ct);
        var evidence = await db.ResponsibilityEvidence.SingleOrDefaultAsync(x => x.Id == id && x.BranchId == branch && x.EmployeeId == employee.Id, ct);
        if (evidence != null && !evidence.ReceivedAtUtc.HasValue) { evidence.IsCancelled = true; evidence.ExpiresAtUtc = DateTime.UtcNow; await db.SaveChangesAsync(ct); }
        await tx.CommitAsync(ct);
    }

    public async Task<ResponsibilityCaptureDto> Capture(Guid branch, Guid id, string phase, CancellationToken ct)
    {
        if (phase is not ("Before" or "After")) throw new InvalidOperationException("Momento de captura no valido.");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var activity = await OwnActivity(branch, id, ct);
        var now = DateTime.UtcNow;
        EnsureOpen(activity, now);
        if (activity.PhotoMode == ResponsibilityPhotoMode.None || (phase == "Before" && activity.PhotoMode != ResponsibilityPhotoMode.BeforeAndAfter)) throw new InvalidOperationException("Esta tarea no requiere esa fotografia.");
        if (phase == "After" && activity.PhotoMode == ResponsibilityPhotoMode.BeforeAndAfter && !activity.Evidence.Any(x => x.EmployeeId == activity.EmployeeId && x.Phase == "Before" && x.ReceivedAtUtc.HasValue))
            throw new InvalidOperationException("Registra primero la fotografia de antes.");
        if (phase == "Before" && activity.Evidence.Any(x => x.EmployeeId == activity.EmployeeId && x.Phase == "After" && x.ReceivedAtUtc.HasValue))
            throw new InvalidOperationException("La evidencia de antes debe tomarse antes de la evidencia final.");
        if (activity.Evidence.Count(x => x.EmployeeId == activity.EmployeeId && x.Phase == phase && !x.IsCancelled && (x.ReceivedAtUtc.HasValue || x.ExpiresAtUtc > now)) >= 3) throw new InvalidOperationException("Ya hay tres capturas registradas o pendientes para este momento de la tarea.");
        var expires = now.AddMinutes(30);
        var registrationCloses = ResponsibilitySchedule.RegistrationCloses(activity.DueAtUtc);
        var evidence = new ResponsibilityEvidence { BranchId = branch, ActivityId = id, EmployeeId = activity.EmployeeId, Phase = phase, ExpiresAtUtc = expires < registrationCloses ? expires : registrationCloses };
        db.ResponsibilityEvidence.Add(evidence); await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return new(evidence.Id, evidence.CreatedAt, evidence.ExpiresAtUtc);
    }

    public async Task StoreEvidence(Guid branch, Guid id, DateTime captured, string key, string hash, long size, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var employee = await Employee(branch, ct);
        var evidence = await db.ResponsibilityEvidence.Include(x => x.Activity).SingleOrDefaultAsync(x => x.Id == id && x.BranchId == branch && x.EmployeeId == employee.Id, ct)
            ?? throw new InvalidOperationException("La captura no pertenece a tu empleado.");
        var now = DateTime.UtcNow;
        if (evidence.ReceivedAtUtc.HasValue) throw new InvalidOperationException("Esta captura ya fue recibida. Actualiza la actividad.");
        if (evidence.IsCancelled || evidence.ExpiresAtUtc.AddHours(48) < now || captured.Kind != DateTimeKind.Utc || captured < evidence.CreatedAt || captured > evidence.ExpiresAtUtc || captured > now.AddMinutes(1)) throw new InvalidOperationException("La captura caduco o su hora no es valida. Toma una fotografia nueva.");
        EnsureOpen(evidence.Activity!, captured);
        if (evidence.Activity!.EmployeeId != employee.Id) throw new InvalidOperationException("La actividad fue reasignada.");
        evidence.StorageKey = key; evidence.Sha256 = hash; evidence.SizeBytes = size; evidence.CapturedAtUtc = captured; evidence.ReceivedAtUtc = now;
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }

    public async Task<string?> EvidencePath(Guid branch, Guid id, bool supervise, CancellationToken ct)
    {
        var employeeId = supervise ? (Guid?)null : (await Employee(branch, ct)).Id;
        return await db.ResponsibilityEvidence.Where(x => x.Id == id && x.BranchId == branch && x.ReceivedAtUtc != null
            && (supervise || x.Activity!.EmployeeId == employeeId)).Select(x => x.StorageKey).SingleOrDefaultAsync(ct);
    }

    public async Task<ResponsibilityActivityDto> Complete(Guid branch, Guid id, CompleteResponsibilityDto dto, CancellationToken ct)
    {
        if (dto.IdempotencyKey == Guid.Empty) throw new InvalidOperationException("Falta el identificador del registro.");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var activity = await OwnActivity(branch, id, ct);
        if (activity.CompletionKey == dto.IdempotencyKey) { await tx.CommitAsync(ct); return MapActivity(activity, false); }
        EnsureOpen(activity, DateTime.UtcNow);
        if (dto.Notes?.Length > 2000 || (dto.HasIssue && string.IsNullOrWhiteSpace(dto.Notes))) throw new InvalidOperationException("Describe la novedad encontrada (maximo 2000 caracteres).");
        var checks = Read<List<ResponsibilityCheckDto>>(activity.ChecklistJson);
        if (!dto.HasIssue && checks.Any(c => dto.Answers.Any(a => a.Key == c.Key && c.AttentionOptions.Contains(a.Value))))
            throw new InvalidOperationException("Una respuesta indica un faltante o problema. Registra la actividad con novedad y describe lo encontrado.");
        if (dto.Answers.Count != checks.Count || dto.Answers.Select(x => x.Key).Distinct().Count() != dto.Answers.Count
            || checks.Any(c => !dto.Answers.Any(a => a.Key == c.Key && c.Options.Contains(a.Value)))) throw new InvalidOperationException("Completa todos los controles de la actividad.");
        var evidence = activity.Evidence.Where(x => x.EmployeeId == activity.EmployeeId && x.ReceivedAtUtc.HasValue).ToList();
        if ((activity.PhotoMode != ResponsibilityPhotoMode.None && !evidence.Any(x => x.Phase == "After"))
            || (activity.PhotoMode == ResponsibilityPhotoMode.BeforeAndAfter && !evidence.Any(x => x.Phase == "Before"))) throw new InvalidOperationException("Faltan las fotografias requeridas de antes o despues.");
        activity.AnswersJson = Write(dto.Answers); activity.Notes = dto.Notes?.Trim(); activity.CompletedAtUtc = DateTime.UtcNow; activity.CompletedByUserId = user.UserId; activity.CompletionKey = dto.IdempotencyKey;
        activity.Status = dto.HasIssue ? ResponsibilityStatus.CompletedWithIssue : ResponsibilityStatus.Completed;
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return MapActivity(activity, false);
    }

    public async Task Transfer(Guid branch, Guid id, TransferResponsibilityDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Reason) || dto.Reason.Length > 500) throw new InvalidOperationException("Indica el motivo del reemplazo (maximo 500 caracteres).");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(branch, ct);
        var activity = await db.ResponsibilityActivities.Include(x => x.Evidence).SingleOrDefaultAsync(x => x.Id == id && x.BranchId == branch, ct) ?? throw new InvalidOperationException("Actividad no encontrada.");
        if (activity.Status != ResponsibilityStatus.Pending || activity.EmployeeId == dto.EmployeeId) throw new InvalidOperationException("Solo se pueden reasignar pendientes a otra persona.");
        var employee = await db.Employees.SingleOrDefaultAsync(x => x.Id == dto.EmployeeId && x.BranchId == branch && x.IsActive, ct) ?? throw new InvalidOperationException("Empleado no disponible.");
        var date = activity.WorkDate.ToDateTime(TimeOnly.MinValue);
        if (!await db.ShiftAssignments.AnyAsync(x => x.BranchId == branch && x.EmployeeId == employee.Id && x.Date == date && !x.IsDeleted, ct)) throw new InvalidOperationException("La persona de reemplazo debe tener un turno guardado en esta fecha.");
        var activities = dto.IncludeShiftPending
            ? await db.ResponsibilityActivities.Include(x => x.Evidence)
                .Where(x => x.BranchId == branch && x.ShiftAssignmentId == activity.ShiftAssignmentId &&
                    x.EmployeeId == activity.EmployeeId && x.Status == ResponsibilityStatus.Pending).ToListAsync(ct)
            : [activity];
        foreach (var item in activities)
        {
            db.ResponsibilityTransfers.Add(new() { BranchId = branch, ActivityId = item.Id, FromEmployeeId = item.EmployeeId, ToEmployeeId = employee.Id, Reason = dto.Reason.Trim() });
            foreach (var pending in item.Evidence.Where(x => x.ReceivedAtUtc == null)) { pending.IsCancelled = true; pending.ExpiresAtUtc = DateTime.UtcNow; }
            item.EmployeeId = employee.Id; item.EmployeeName = $"{employee.FirstName} {employee.LastName}".Trim();
        }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }

    private static void EnsureOpen(ResponsibilityActivity activity, DateTime atUtc)
    {
        if (activity.Status != ResponsibilityStatus.Pending) throw new InvalidOperationException("Esta actividad ya fue registrada.");
        if (atUtc < ResponsibilitySchedule.RegistrationOpens(activity.AvailableAtUtc))
            throw new InvalidOperationException("Aun no se abre el registro de esta actividad.");
        if (atUtc > ResponsibilitySchedule.RegistrationCloses(activity.DueAtUtc))
            throw new InvalidOperationException("El plazo de registro de esta actividad ya termino.");
    }

    private static ResponsibilityTaskDto MapTask(ResponsibilityTask t) => new() { Id = t.Id, AreaId = t.AreaId, PositionId = t.PositionId, Name = t.Name, Instructions = t.Instructions,
        Frequency = t.Frequency.ToString(), Stage = t.Stage.ToString(), PhotoMode = t.PhotoMode.ToString(), AnchorDate = t.AnchorDate, DaysOfWeekMask = t.DaysOfWeekMask,
        EveryNDays = t.EveryNDays, IntervalMinutes = t.IntervalMinutes, WindowMinutes = t.WindowMinutes, Checklist = Read<List<ResponsibilityCheckDto>>(t.ChecklistJson), IsActive = t.IsActive };
    private static ResponsibilityAssignmentDto MapAssignment(ResponsibilityAssignment a) => new() { Id = a.Id, PositionId = a.PositionId, EmployeeId = a.EmployeeId, FromDate = a.FromDate, ToDate = a.ToDate, ShiftStartTime = a.ShiftStartTime, IsActive = a.IsActive };
    private static ResponsibilityActivityDto MapActivity(ResponsibilityActivity a, bool includePreviousOwners = true) => new() { Id = a.Id, EmployeeId = a.EmployeeId, EmployeeName = a.EmployeeName, PositionName = a.PositionName, AreaName = a.AreaName,
        TaskName = a.TaskName, Instructions = a.Instructions, Stage = a.Stage.ToString(), PhotoMode = a.PhotoMode.ToString(), Status = a.Status == ResponsibilityStatus.Pending && a.DueAtUtc < DateTime.UtcNow ? "Overdue" : a.Status.ToString(),
        WorkDate = a.WorkDate, AvailableAtUtc = a.AvailableAtUtc, DueAtUtc = a.DueAtUtc, CompletedAtUtc = a.CompletedAtUtc, Notes = a.Notes, Checklist = Read<List<ResponsibilityCheckDto>>(a.ChecklistJson), Answers = Read<List<ResponsibilityAnswerDto>>(a.AnswersJson),
        RegistrationOpensAtUtc = ResponsibilitySchedule.RegistrationOpens(a.AvailableAtUtc), RegistrationClosesAtUtc = ResponsibilitySchedule.RegistrationCloses(a.DueAtUtc),
        Evidence = a.Evidence.Where(e => e.ReceivedAtUtc.HasValue && (includePreviousOwners || e.EmployeeId == a.EmployeeId)).Select(e => new ResponsibilityEvidenceDto(e.Id, e.Phase, e.CapturedAtUtc, e.ReceivedAtUtc)).ToList() };
}
