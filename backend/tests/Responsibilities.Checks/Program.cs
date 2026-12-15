using System.Text.Json;
using Grimorio.Application.Abstractions;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Scheduling.Commands;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Operations;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Domain.Entities.Scheduling;
using Grimorio.Infrastructure.Features.Operations;
using Grimorio.Infrastructure.Features.Scheduling.Commands;
using Grimorio.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

var count = 0;
void Check(bool value, string message) { if (!value) throw new Exception(message); count++; }
async Task Rejected(Func<Task> action, string label) { try { await action(); } catch (InvalidOperationException) { count++; return; } throw new Exception($"Expected rejection: {label}"); }
var anchor = new DateOnly(2026, 10, 19); // Monday
var rule = new ResponsibilityTask { AnchorDate = anchor, Frequency = ResponsibilityFrequency.Weekly, DaysOfWeekMask = 1 };
Check(ResponsibilitySchedule.IsDue(rule, anchor) && !ResponsibilitySchedule.IsDue(rule, anchor.AddDays(1)) && ResponsibilitySchedule.IsDue(rule, anchor.AddDays(7)), "Weekly days");
rule.Frequency = ResponsibilityFrequency.Fortnightly; rule.DaysOfWeekMask = 127;
Check(!ResponsibilitySchedule.IsDue(rule, anchor.AddDays(7)) && ResponsibilitySchedule.IsDue(rule, anchor.AddDays(14)), "Fortnightly anchor");
Check(!ResponsibilitySchedule.IsDue(rule, anchor.AddDays(-14)), "No obligations before the anchor");
rule.Frequency = ResponsibilityFrequency.Monthly; rule.AnchorDate = new(2026, 1, 31);
Check(ResponsibilitySchedule.IsDue(rule, new(2026, 2, 28)) && ResponsibilitySchedule.IsDue(rule, new(2026, 3, 31)) && !ResponsibilitySchedule.IsDue(rule, new(2026, 3, 28)), "End of month without drifting");
rule.Frequency = ResponsibilityFrequency.EveryNDays; rule.EveryNDays = 3; rule.AnchorDate = anchor;
Check(ResponsibilitySchedule.IsDue(rule, anchor.AddDays(3)) && !ResponsibilitySchedule.IsDue(rule, anchor.AddDays(4)), "Custom interval");
rule.Stage = ResponsibilityStage.DuringShift; rule.IntervalMinutes = 60;
var start = new DateTime(2026, 10, 21, 22, 0, 0); var end = start.AddHours(4);
Check(ResponsibilitySchedule.Times(rule, start, end).Count() == 4 && ResponsibilitySchedule.Times(rule, start, end).Last().Day == 22, "Overnight recurring checks");
rule.Stage = ResponsibilityStage.Closing; rule.WindowMinutes = 30;
var closingAt = ResponsibilitySchedule.Times(rule, start, end).Single();
var closingDue = ResponsibilitySchedule.DueAt(rule, closingAt, end);
Check(closingAt == end && closingDue == end.AddMinutes(30), "Closing starts at shift end and keeps its full duration");
Check(ResponsibilitySchedule.RegistrationOpens(closingAt) == end.AddMinutes(-15) &&
    ResponsibilitySchedule.RegistrationCloses(closingDue) == end.AddHours(1), "Closing registration tolerance crosses into the next day");
rule.Stage = ResponsibilityStage.DuringShift;
Check(ResponsibilitySchedule.DueAt(rule, end.AddMinutes(-5), end) == end, "During-shift tasks keep their original nominal deadline");
Check(BranchTimeZone.ToUtc(new DateTime(2026, 10, 21, 10, 0, 0), "America/Guayaquil").Hour == 15, "Branch timezone");

if (!args.Contains("--database")) { Console.WriteLine($"{count} scheduling checks passed. Use --database only with the isolated test container."); return; }
var actor = new CheckUser { UserId = Guid.NewGuid() };
await using var db = ChecksDbContextFactory.Create(actor);
await db.Database.MigrateAsync(); // Dedicated test database only; never deletes or connects to production.
var branchId = Guid.NewGuid();
var branch = new Branch { Id = branchId, BranchId = branchId, Name = "Responsibility checks", Code = Guid.NewGuid().ToString("N")[..8], TimeZoneId = "America/Guayaquil" };
var position = new Position { BranchId = branchId, BranchIdParent = branchId, Name = "Mesero" };
var employee = new Employee { BranchId = branchId, PositionId = position.Id, FirstName = "Ana", LastName = "Checks", Email = $"{Guid.NewGuid()}@example.invalid", IdentificationNumber = Guid.NewGuid().ToString("N")[..10] };
var second = new Employee { BranchId = branchId, PositionId = position.Id, FirstName = "Maria", LastName = "Checks", Email = $"{Guid.NewGuid()}@example.invalid", IdentificationNumber = Guid.NewGuid().ToString("N")[..10] };
var firstUser = new User { Id = actor.UserId, BranchId = branchId, EmployeeId = employee.Id, FirstName = "Ana", LastName = "Checks", Email = employee.Email, PasswordHash = "test-only" };
var secondUser = new User { BranchId = branchId, EmployeeId = second.Id, FirstName = "Maria", LastName = "Checks", Email = second.Email, PasswordHash = "test-only" };
var workArea = new WorkArea { BranchId = branchId, Name = "Mesas" };
var role = new WorkRole { WorkAreaId = workArea.Id, Name = "Mesera" };
var localDate = BranchTimeZone.DateFromUtc(DateTime.UtcNow, branch.TimeZoneId);
var shift = new ShiftAssignment { BranchId = branchId, EmployeeId = employee.Id, Date = localDate.ToDateTime(TimeOnly.MinValue), StartTime = TimeSpan.Zero, EndTime = new TimeSpan(23, 59, 0), WorkAreaId = workArea.Id, WorkRoleId = role.Id };
var secondShift = new ShiftAssignment { BranchId = branchId, EmployeeId = second.Id, Date = shift.Date, StartTime = shift.StartTime, EndTime = shift.EndTime, WorkAreaId = workArea.Id, WorkRoleId = role.Id };
db.AddRange(branch, position, employee, second, firstUser, secondUser, workArea, role, shift, secondShift); await db.SaveChangesAsync();
var service = new ResponsibilityService(db, actor);
var area = await service.SaveNamed(branchId, "areas", new() { Name = "Bano" }, default);
var slot = await service.SaveNamed(branchId, "positions", new() { Name = "Mesera 1" }, default);
var assignment = await service.SaveAssignment(branchId, new() { PositionId = slot.Id, EmployeeId = employee.Id, FromDate = localDate, ToDate = localDate.AddDays(6), ShiftStartTime = TimeSpan.Zero }, default);
await Rejected(() => service.SaveAssignment(branchId, new() { PositionId = slot.Id, EmployeeId = second.Id, FromDate = localDate, ToDate = localDate.AddDays(6), ShiftStartTime = TimeSpan.Zero }, default), "Two owners for one position");
await Rejected(() => service.SaveTask(Guid.NewGuid(), new() { AreaId = area.Id, PositionId = slot.Id, Name = "Cross branch", AnchorDate = localDate }, default), "Cross branch references");
Check((await service.Catalog(branchId, default)).WorkRoles.Any(x => x.Id == role.Id && x.AreaName == workArea.Name), "Legacy roles are listed by their work area branch");
var otherBranch = Guid.NewGuid();
Check((await service.Catalog(otherBranch, default)).WorkRoles.All(x => x.Id != role.Id), "Other branches cannot list this role");
await Rejected(() => service.SaveNamed(otherBranch, "positions", new() { Name = "Mesera", WorkRoleId = role.Id }, default), "Other branches cannot link this role");
var newRole = await new CreateWorkRoleCommandHandler(db).Handle(new() { Name = "Apoyo", WorkAreaId = workArea.Id }, default);
Check(await db.WorkRoles.AnyAsync(x => x.Id == newRole.Id && x.BranchId == branchId), "New roles inherit their work area branch");
var definition = await service.SaveTask(branchId, new() { AreaId = area.Id, PositionId = slot.Id, Name = "Revisar bano", AnchorDate = localDate, PhotoMode = "BeforeAndAfter", Checklist = [new() { Key = "soap", Label = "Jabon", Options = ["Suficiente", "Agotado"], AttentionOptions = ["Agotado"] }] }, default);
await service.Generate(branchId, default); await service.Generate(branchId, default);
Check(await db.ResponsibilityActivities.CountAsync(x => x.BranchId == branchId) == 1, "Repeated generation must not duplicate work");
var activity = await db.ResponsibilityActivities.SingleAsync(x => x.BranchId == branchId);
// Keep the fixed shift schedule for generation assertions, but exercise evidence inside its window.
var originalSchedule = (activity.AvailableAtUtc, activity.DueAtUtc);
activity.AvailableAtUtc = DateTime.UtcNow.AddMinutes(-5);
activity.DueAtUtc = DateTime.UtcNow.AddMinutes(25);
await db.SaveChangesAsync();
definition.Name = "Nombre nuevo"; await service.SaveTask(branchId, definition, default);
Check(activity.TaskName == "Revisar bano", "Template edits preserve the activity snapshot");
actor.UserId = secondUser.Id;
await Rejected(() => service.Complete(branchId, activity.Id, new() { IdempotencyKey = Guid.NewGuid() }, default), "Other employee cannot complete");
actor.UserId = firstUser.Id;
await Rejected(() => service.Capture(branchId, activity.Id, "After", default), "Before photo required first");
var cancelled = await service.Capture(branchId, activity.Id, "Before", default);
await service.CancelCapture(branchId, cancelled.Id, default);
await Rejected(() => service.StoreEvidence(branchId, cancelled.Id, cancelled.IssuedAtUtc, "test.webp", "hash", 1, default), "Cancelled camera ticket");
var before = await service.Capture(branchId, activity.Id, "Before", default);
await service.StoreEvidence(branchId, before.Id, before.IssuedAtUtc, "before.webp", "test-hash", 1, default);
await Rejected(() => service.StoreEvidence(branchId, before.Id, before.IssuedAtUtc, "again.webp", "test-hash", 1, default), "Single-use ticket");
var after = await service.Capture(branchId, activity.Id, "After", default);
await service.StoreEvidence(branchId, after.Id, after.IssuedAtUtc, "after.webp", "test-hash", 1, default);
Check(await service.EvidencePath(branchId, after.Id, false, default) == "after.webp", "Owner can view evidence");
actor.UserId = secondUser.Id;
Check(await service.EvidencePath(branchId, after.Id, false, default) == null, "Other employee cannot view private evidence");
actor.UserId = firstUser.Id;
await Rejected(() => service.Complete(branchId, activity.Id, new() { IdempotencyKey = Guid.NewGuid(), Answers = [new("soap", "Agotado")] }, default), "Missing issue status");
var completion = new CompleteResponsibilityDto { IdempotencyKey = Guid.NewGuid(), HasIssue = true, Notes = "No hay reposicion disponible", Answers = [new("soap", "Agotado")] };
var completed = await service.Complete(branchId, activity.Id, completion, default);
var replay = await service.Complete(branchId, activity.Id, completion, default);
Check(completed.Status == "CompletedWithIssue" && replay.CompletedAtUtc == completed.CompletedAtUtc, "Completion retries preserve the original record");
await Rejected(() => service.Transfer(branchId, activity.Id, new(second.Id, "Ausencia"), default), "Completed history cannot be reassigned");
(activity.AvailableAtUtc, activity.DueAtUtc) = originalSchedule;
await db.SaveChangesAsync();
definition.Id = Guid.Empty; definition.Name = "Revisar salon"; definition.PhotoMode = "None"; definition.Checklist = [];
await service.SaveTask(branchId, definition, default); await service.Generate(branchId, default);
var pending = await db.ResponsibilityActivities.SingleAsync(x => x.BranchId == branchId && x.Status == ResponsibilityStatus.Pending);
assignment.EmployeeId = second.Id; await service.SaveAssignment(branchId, assignment, default); await service.Generate(branchId, default);
Check(await db.ResponsibilityActivities.CountAsync(x => x.BranchId == branchId) == 2 && pending.EmployeeId == employee.Id, "Rotation edits do not create a second owner or rewrite prior work");
await service.Transfer(branchId, pending.Id, new(second.Id, "Reemplazo por ausencia"), default);
Check(pending.EmployeeId == second.Id && await db.ResponsibilityTransfers.CountAsync(x => x.ActivityId == pending.Id) == 1, "Explicit transfer keeps one owner and audit history");

var barRole = new WorkRole { BranchId = branchId, WorkAreaId = workArea.Id, Name = "Bar" };
var third = new Employee { BranchId = branchId, PositionId = position.Id, FirstName = "Beatriz", LastName = "Checks", Email = $"{Guid.NewGuid()}@example.invalid", IdentificationNumber = Guid.NewGuid().ToString("N")[..10] };
var thirdShift = new ShiftAssignment { BranchId = branchId, EmployeeId = third.Id, Date = shift.Date, StartTime = TimeSpan.FromHours(1), EndTime = shift.EndTime, WorkAreaId = workArea.Id, WorkRoleId = role.Id };
shift.WorkRoleId = barRole.Id; shift.RoleSlot = 1;
secondShift.StartTime = thirdShift.StartTime; secondShift.RoleSlot = 1;
db.AddRange(barRole, third, thirdShift,
    new ShiftTemplate { BranchId = branchId, DayOfWeek = shift.Date.DayOfWeek, WorkAreaId = workArea.Id,
        WorkRoleId = role.Id, StartTime = thirdShift.StartTime, EndTime = thirdShift.EndTime, RequiredCount = 2 });
await db.SaveChangesAsync();

var bar = await service.SaveNamed(branchId, "positions", new() { Name = "Bar", WorkRoleId = barRole.Id }, default);
var allTables = await service.SaveNamed(branchId, "positions", new() { Name = "Todas las mesas", WorkRoleId = role.Id }, default);
var tableOne = await service.SaveNamed(branchId, "positions", new() { Name = "Casillero uno", WorkRoleId = role.Id, RoleSlot = 1 }, default);
var barTask = await service.SaveTask(branchId, new() { PositionId = bar.Id, AreaId = area.Id, Name = "Abrir bar", AnchorDate = localDate }, default);
var sharedTask = await service.SaveTask(branchId, new() { PositionId = allTables.Id, AreaId = area.Id, Name = "Preparar mesas", AnchorDate = localDate }, default);
var numberedTask = await service.SaveTask(branchId, new() { PositionId = tableOne.Id, AreaId = area.Id, Name = "Revisar apertura", AnchorDate = localDate }, default);
await service.Generate(branchId, default); await service.Generate(branchId, default);
var linked = await db.ResponsibilityActivities.Where(x => x.BranchId == branchId && x.AssignmentId == null).ToListAsync();
Check(linked.Count == 4, "Linked tasks generate once per applicable confirmed shift without any rotations");
Check(linked.Single(x => x.TaskId == barTask.Id).EmployeeId == employee.Id, "Tasks follow the assigned bar role");
Check(linked.Where(x => x.TaskId == sharedTask.Id).Select(x => x.EmployeeId).ToHashSet().SetEquals([second.Id, third.Id]), "Shared tasks go to both workers even with the same start time");
var numbered = linked.Single(x => x.TaskId == numberedTask.Id);
Check(numbered.EmployeeId == second.Id && numbered.AvailableAtUtc == BranchTimeZone.ToUtc(shift.Date.Add(secondShift.StartTime), branch.TimeZoneId), "Numbered tasks use the saved slot and real start time");
await service.Transfer(branchId, numbered.Id, new(third.Id, "Cobertura de turno", IncludeShiftPending: true), default);
Check(linked.Where(x => x.ShiftAssignmentId == secondShift.Id).All(x => x.EmployeeId == third.Id), "Batch transfer moves pending tasks from the same shift");
Check(activity.EmployeeId == employee.Id && activity.Status == ResponsibilityStatus.CompletedWithIssue, "Batch transfer preserves completed work");
var tableTwo = await service.SaveNamed(branchId, "positions", new() { Name = "Casillero dos", WorkRoleId = role.Id, RoleSlot = 2 }, default);
var slotTwoTask = await service.SaveTask(branchId, new() { PositionId = tableTwo.Id, AreaId = area.Id, Name = "Preparar segundo casillero", AnchorDate = localDate }, default);
var sheet = await service.Day(branchId, localDate, false, default);
Check(sheet.Activities.Single(x => x.TaskName == slotTwoTask.Name).EmployeeId == third.Id &&
    sheet.Warnings.All(w => w.PositionId != tableTwo.Id), "An unnumbered saved shift fills the same available slot in responsibilities and warnings");
var validCopy = await db.ResponsibilityActivities.SingleAsync(x => x.TaskId == slotTwoTask.Id);
var obsolete = new ResponsibilityActivity {
    BranchId = branchId, TaskId = slotTwoTask.Id, ShiftAssignmentId = secondShift.Id,
    EmployeeId = second.Id, EmployeeName = second.FirstName, TaskName = validCopy.TaskName,
    WorkDate = localDate, AvailableAtUtc = validCopy.AvailableAtUtc, DueAtUtc = validCopy.DueAtUtc,
    ShiftEndsAtUtc = validCopy.ShiftEndsAtUtc,
};
db.Add(obsolete);
await db.SaveChangesAsync();
var preview = (await service.PreviewPending(branchId, localDate, default)).Single();
Check(preview.RetireId == obsolete.Id && preview.KeepId == validCopy.Id, "Preview identifies only the obsolete copy");
var refresh = new RefreshResponsibilityPendingDto(localDate, [new(preview.RetireId, preview.KeepId)]);
await Rejected(() => service.RefreshPending(branchId, refresh with { Date = localDate.AddDays(-1) }, default), "Previous days cannot be refreshed");
var proof = new ResponsibilityEvidence {
    BranchId = branchId, ActivityId = obsolete.Id, EmployeeId = obsolete.EmployeeId,
    Phase = "After", ExpiresAtUtc = DateTime.UtcNow.AddMinutes(10),
};
db.Add(proof);
await db.SaveChangesAsync();
await Rejected(() => service.RefreshPending(branchId, refresh, default), "A capture issued after preview prevents retirement");
proof.IsCancelled = true;
await db.SaveChangesAsync();
Check(await service.RefreshPending(branchId, refresh, default) == 1, "Only the confirmed duplicate is retired");
await service.Generate(branchId, default);
Check(await db.ResponsibilityActivities.CountAsync(x => x.TaskId == slotTwoTask.Id) == 1 &&
    await db.ResponsibilityActivities.IgnoreQueryFilters().AnyAsync(x => x.Id == obsolete.Id && x.IsDeleted && x.DeletedBy == actor.UserId),
    "Retirement preserves audit history and leaves the valid activity");

var monthChange = new DateTime(localDate.Year, localDate.Month, 1).AddMonths(2);
var lastDay = monthChange.AddDays(-1);
var special = new SpecialDate { BranchId = branchId, Date = DateTime.SpecifyKind(monthChange, DateTimeKind.Utc), Name = "Horario especial" };
db.AddRange(new ShiftTemplate { BranchId = branchId, DayOfWeek = lastDay.DayOfWeek, WorkAreaId = workArea.Id, WorkRoleId = role.Id, StartTime = TimeSpan.FromHours(8), EndTime = TimeSpan.FromHours(16), RequiredCount = 2 },
    special, new SpecialDateTemplate { BranchId = branchId, SpecialDateId = special.Id, WorkAreaId = workArea.Id, WorkRoleId = barRole.Id, StartTime = TimeSpan.FromHours(9), EndTime = TimeSpan.FromHours(17) });
db.AddRange(new EmployeeWorkRole { BranchId = branchId, EmployeeId = second.Id, WorkRoleId = role.Id },
    new EmployeeWorkRole { BranchId = branchId, EmployeeId = third.Id, WorkRoleId = role.Id });
await db.SaveChangesAsync();
var replace = new ReplaceWeeklyShiftAssignmentsCommandHandler(db);
var week = new ReplaceWeeklyShiftAssignmentsCommand { BranchId = branchId, StartDate = lastDay, EndDate = monthChange, Assignments = [
    new() { EmployeeId = second.Id, Date = lastDay, StartTime = TimeSpan.FromHours(8), EndTime = TimeSpan.FromHours(16), WorkAreaId = workArea.Id, WorkRoleId = role.Id, RoleSlot = 2 },
    new() { EmployeeId = third.Id, Date = lastDay, StartTime = TimeSpan.FromHours(8), EndTime = TimeSpan.FromHours(16), WorkAreaId = workArea.Id, WorkRoleId = role.Id, RoleSlot = 1 },
    new() { EmployeeId = second.Id, Date = monthChange, StartTime = TimeSpan.FromHours(9), EndTime = TimeSpan.FromHours(17), WorkAreaId = workArea.Id, WorkRoleId = barRole.Id, RoleSlot = 1 },
] };
await Rejected(() => replace.Handle(week, default), "A rotation to a different role requires that qualification");
db.Add(new EmployeeWorkRole { BranchId = branchId, EmployeeId = second.Id, WorkRoleId = barRole.Id });
await db.SaveChangesAsync();
var saved = await replace.Handle(week, default);
Check(saved.Select(x => x.RoleSlot).SequenceEqual([2, 1, 1]) && saved.Last().WorkRoleId == barRole.Id, "One confirmation saves both months and honors the special date");
Check((await replace.Handle(week, default)).Select(x => x.Id).SequenceEqual(saved.Select(x => x.Id)), "Reconfirming preserves unchanged shift IDs");
week.Assignments[1].RoleSlot = 2;
await Rejected(() => replace.Handle(week, default), "Two employees cannot occupy the same slot");
Check(await db.ShiftAssignments.CountAsync(x => x.BranchId == branchId && x.Date >= lastDay) == 3, "Invalid slot preserves prior shifts");

var closingTask = await service.SaveTask(branchId, new() {
    PositionId = bar.Id, AreaId = area.Id, Name = "Cerrar bar", AnchorDate = localDate,
    Stage = "Closing", PhotoMode = "None", WindowMinutes = 30,
}, default);
await service.Generate(branchId, default);
var closing = await db.ResponsibilityActivities.SingleAsync(x => x.TaskId == closingTask.Id);
var closingDto = await service.MyActivity(branchId, closing.Id, default);
Check(closingDto.AvailableAtUtc == closing.ShiftEndsAtUtc &&
    closingDto.RegistrationOpensAtUtc == closing.ShiftEndsAtUtc.AddMinutes(-15) &&
    closingDto.RegistrationClosesAtUtc == closing.ShiftEndsAtUtc.AddHours(1), "The activity API exposes the complete closing registration window");
var now = DateTime.UtcNow;
var registration = new CompleteResponsibilityDto { IdempotencyKey = Guid.NewGuid() };
closing.AvailableAtUtc = now.AddMinutes(20); closing.DueAtUtc = now.AddMinutes(50);
await db.SaveChangesAsync();
await Rejected(() => service.Complete(branchId, closing.Id, registration, default), "Cannot register before the early window");
closing.AvailableAtUtc = now.AddHours(-2); closing.DueAtUtc = now.AddMinutes(-35);
await db.SaveChangesAsync();
await Rejected(() => service.Complete(branchId, closing.Id, registration, default), "Cannot register after the grace period");
closing.AvailableAtUtc = now.AddMinutes(-40); closing.DueAtUtc = now.AddMinutes(-10);
await db.SaveChangesAsync();
Check((await service.Complete(branchId, closing.Id, registration, default)).Status == "Completed", "Registration is accepted during the grace period");
Console.WriteLine($"{count} scheduling and isolated PostgreSQL checks passed.");

sealed class CheckUser : ICurrentUserContext { public Guid UserId { get; set; } }
