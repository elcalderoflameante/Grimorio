using System.Text.Json;
using AutoMapper;
using Grimorio.Application.Features.Employees.Queries;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Employees.Queries;
using Grimorio.Infrastructure.Mappings;
using Grimorio.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

if (args.Length != 1) throw new Exception("Pass the absolute path of the ignored checks connection JSON.");
using var json = JsonDocument.Parse(await File.ReadAllTextAsync(args[0])); var c = json.RootElement;
var connection = new NpgsqlConnectionStringBuilder { Host = c.GetProperty("host").GetString(), Port = c.GetProperty("port").GetInt32(),
    Database = c.GetProperty("database").GetString(), Username = c.GetProperty("username").GetString(), Password = c.GetProperty("password").GetString() };
if (connection.Host != "127.0.0.1" || connection.Port != 5432 || connection.Database != "grimorio_checks" || connection.Username != "grimorio_checks")
    throw new Exception("Only isolated localhost grimorio_checks is allowed.");
await using var db = new GrimorioDbContext(new DbContextOptionsBuilder<GrimorioDbContext>().UseNpgsql(connection.ConnectionString).Options);
await db.Database.MigrateAsync();
await using var tx = await db.Database.BeginTransactionAsync();
var mapper = new MapperConfiguration(config => config.AddProfile<MappingProfile>(), NullLoggerFactory.Instance).CreateMapper();
var branch = new Branch { Name = "Directory checks", Code = Guid.NewGuid().ToString("N")[..10] }; branch.BranchId = branch.Id;
var other = new Branch { Name = "Foreign directory", Code = Guid.NewGuid().ToString("N")[..10] }; other.BranchId = other.Id;
var position = new Position { Name = "Mesero", BranchId = branch.Id, BranchIdParent = branch.Id };
var foreignPosition = new Position { Name = "Mesero", BranchId = other.Id, BranchIdParent = other.Id };
db.AddRange(branch, other, position, foreignPosition);
var employees = Enumerable.Range(0, 16).Select(i => new Employee {
    BranchId = branch.Id, FirstName = $"Colab{i:D2}", LastName = "Checks", Email = $"colab{i}@checks.invalid",
    IdentificationNumber = $"171234{i:D4}", PositionId = position.Id, IsActive = i < 12, IsDeleted = i == 15,
    HireDate = DateTime.UtcNow.AddDays(-30), BaseSalary = 500,
}).ToList();
db.AddRange(employees);
db.Add(new Employee { BranchId = other.Id, FirstName = "Foreign", LastName = "Checks", Email = "foreign@checks.invalid",
    IdentificationNumber = "1700000000", PositionId = foreignPosition.Id, HireDate = DateTime.UtcNow, BaseSalary = 500 });
await db.SaveChangesAsync(); db.ChangeTracker.Clear();
var handler = new GetEmployeePageHandler(db, mapper); var count = 0;
void Check(bool value, string name) { if (!value) throw new Exception(name); count++; Console.WriteLine("PASS " + name); }
Task<EmployeePageDto> Page(int page = 1, int size = 10, bool active = true, string? search = null) => handler.Handle(new(branch.Id, page, size, active, search), default);
var first = await Page(); var second = await Page(2);
Check(first.Items.Count == 10 && first.TotalCount == 12 && first.PageNumber == 1, "Real total is not the first page length");
Check(second.Items.Count == 2 && second.TotalCount == 12 && second.PageNumber == 2, "Second page is reachable");
Check(!first.Items.Select(e => e.Id).Intersect(second.Items.Select(e => e.Id)).Any(), "Stable non-overlapping pages");
Check((await Page(999)).PageNumber == 2, "Out of range page clamps after a deletion or filter change");
Check((await Page(size: 20, active: false)).TotalCount == 15, "Inactive included; soft deleted always excluded");
Check((await Page(search: " COLAB11 checks ")).Items.Single().Id == employees[11].Id, "Full-name case-insensitive search reaches beyond page one");
Check((await Page(search: "COLAB10@CHECKS.INVALID")).Items.Single().Id == employees[10].Id, "Email search");
Check((await Page(search: employees[11].IdentificationNumber)).Items.Single().Id == employees[11].Id, "Identification search");
Check((await Page(search: "Colab13")).TotalCount == 0 && (await Page(active: false, search: "Colab13")).TotalCount == 1, "Search respects active filter");
Check((await Page(search: "foreign")).TotalCount == 0, "Branch isolation");
Check((await Page(search: "%")).TotalCount == 0 && (await Page(search: "' OR 1=1 --")).TotalCount == 0, "Literal search is parameterized");
var empty = await Page(7, search: "no matches"); Check(empty.Items.Count == 0 && empty.TotalCount == 0 && empty.PageNumber == 1, "Empty result has valid page one");
Check(first.Items.All(e => e.PositionName == "Mesero"), "Existing employee DTO mapping retained");
var legacy = await new GetEmployeesQueryHandler(db, mapper).Handle(new() { BranchId = branch.Id, PageSize = 10 }, default);
Check(legacy.Count == 10 && legacy.All(e => e.IsActive), "Legacy app query remains a list with active defaults");
foreach (var invalid in new[] { new GetEmployeePageQuery(branch.Id, 0), new(branch.Id, PageSize: 201), new(Guid.Empty), new(branch.Id, Search: new string('x', 151)) }) {
    try { await handler.Handle(invalid, default); throw new Exception("Invalid request accepted"); }
    catch (InvalidOperationException) { Check(true, "Invalid pagination/search rejected"); }
}
await tx.RollbackAsync();
Console.WriteLine($"{count} employee directory checks passed; fixture transaction rolled back. No production data.");
