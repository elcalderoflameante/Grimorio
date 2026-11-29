using MediatR;
using Microsoft.EntityFrameworkCore;
using AutoMapper;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Employees.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Users;
using Grimorio.Infrastructure.Security;
using Grimorio.Infrastructure.Features.Employees;

namespace Grimorio.Infrastructure.Features.Employees.Commands;

public class CreateEmployeeCommandHandler : IRequestHandler<CreateEmployeeCommand, EmployeeDto>
{
    private readonly IPasswordHashingService _hashing;
    private readonly GrimorioDbContext _dbContext;
    private readonly IMapper _mapper;

    public CreateEmployeeCommandHandler(GrimorioDbContext dbContext, IMapper mapper, IPasswordHashingService hashing)
    {
        _dbContext = dbContext;
        _mapper = mapper;
        _hashing = hashing;
    }

    public async Task<EmployeeDto> Handle(CreateEmployeeCommand request, CancellationToken cancellationToken)
    {
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(cancellationToken);
        await EmployeeUserAccess.LockAsync(_dbContext, request.BranchId, cancellationToken);
        // Validar que la posición existe y pertenece a la rama
        var position = await _dbContext.Positions
            .FirstOrDefaultAsync(p => p.Id == request.PositionId && p.BranchIdParent == request.BranchId, cancellationToken);

        if (position == null)
            throw new InvalidOperationException("La posición no existe o no pertenece a esta rama.");

        // Validar que no existe empleado con la misma cédula en la rama
        var existingEmployee = await _dbContext.Employees
            .FirstOrDefaultAsync(e => e.IdentificationNumber == request.IdentificationNumber && e.BranchId == request.BranchId, cancellationToken);

        if (existingEmployee != null)
            throw new InvalidOperationException("Ya existe un empleado con este número de identificación en esta rama.");

        var employee = new Employee
        {
            BranchId = request.BranchId,
            FirstName = request.FirstName,
            LastName = request.LastName,
            Email = request.Email,
            Phone = request.Phone,
            IdentificationNumber = request.IdentificationNumber,
            PositionId = request.PositionId,
            HireDate = request.HireDate,
            ContractType = request.ContractType,
            WeeklyMinHours = request.WeeklyMinHours,
            WeeklyMaxHours = request.WeeklyMaxHours,
            BaseSalary = request.BaseSalary,
            BankAccount = request.BankAccount,
            DecimoThirdMonthly = request.DecimoThirdMonthly,
            DecimoFourthMonthly = request.DecimoFourthMonthly,
            ReserveFundMonthly = request.ReserveFundMonthly,
            FreeDaysPerMonth = request.FreeDaysPerMonth,
            IsActive = true,
            Photo = request.Photo,
            DateOfBirth = request.DateOfBirth,
            CivilStatus = request.CivilStatus,
            Sex = request.Sex,
            Nationality = request.Nationality,
            EmergencyContactPerson = request.EmergencyContactPerson,
            EmergencyContactRelationship = request.EmergencyContactRelationship,
            EmergencyContactPhone = request.EmergencyContactPhone,
        };

        await _dbContext.Employees.AddAsync(employee, cancellationToken);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await EmployeeUserAccess.ApplyAsync(_dbContext, employee, request.Access, _hashing, Guid.Empty, cancellationToken);
        await _dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // Recargar para obtener la posición
        employee = await _dbContext.Employees
            .Include(e => e.Position)
            .FirstAsync(e => e.Id == employee.Id, cancellationToken);

        var dto = _mapper.Map<EmployeeDto>(employee);
        dto.PositionName = employee.Position?.Name ?? string.Empty;
        return dto;
    }
}

public class UpdateEmployeeCommandHandler : IRequestHandler<UpdateEmployeeCommand, EmployeeDto>
{
    private readonly IPasswordHashingService _hashing;
    private readonly GrimorioDbContext _dbContext;
    private readonly IMapper _mapper;

    public UpdateEmployeeCommandHandler(GrimorioDbContext dbContext, IMapper mapper, IPasswordHashingService hashing)
    {
        _dbContext = dbContext;
        _mapper = mapper;
        _hashing = hashing;
    }

    public async Task<EmployeeDto> Handle(UpdateEmployeeCommand request, CancellationToken cancellationToken)
    {
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(cancellationToken);
        await EmployeeUserAccess.LockAsync(_dbContext, request.BranchId, cancellationToken);
        await UserEmployeeLink.LockEmployeeAsync(_dbContext, request.BranchId, request.EmployeeId, cancellationToken);
        var employee = await _dbContext.Employees
            .Include(e => e.UserAccount)
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId && e.BranchId == request.BranchId && !e.IsDeleted, cancellationToken);

        if (employee == null)
            throw new InvalidOperationException("Empleado no encontrado.");

        if (request.TerminationDate.HasValue)
        {
            var zone = await _dbContext.Branches.Where(b => b.Id == request.BranchId).Select(b => b.TimeZoneId).SingleAsync(cancellationToken);
            var today = Grimorio.Infrastructure.Services.BranchTimeZone.DateFromUtc(DateTime.UtcNow, zone);
            if (DateOnly.FromDateTime(request.TerminationDate.Value) > today)
                throw new InvalidOperationException("La salida se registra al hacerse efectiva; no puede tener una fecha futura.");
            if (request.TerminationDate.Value.Date < employee.HireDate.Date)
                throw new InvalidOperationException("La fecha de salida no puede ser anterior al ingreso.");
        }

        // Validar posición
        var position = await _dbContext.Positions
            .FirstOrDefaultAsync(p => p.Id == request.PositionId && p.BranchIdParent == request.BranchId, cancellationToken);

        if (position == null)
            throw new InvalidOperationException("La posición no existe o no pertenece a esta rama.");

        employee.FirstName = request.FirstName;
        employee.LastName = request.LastName;
        employee.Email = request.Email;
        employee.Phone = request.Phone;
        employee.IdentificationNumber = request.IdentificationNumber;
        employee.PositionId = request.PositionId;
        employee.FreeDaysPerMonth = request.FreeDaysPerMonth;
        employee.TerminationDate = request.TerminationDate;
        employee.IsActive = request.IsActive && !request.TerminationDate.HasValue;
        if (!employee.IsActive && employee.UserAccount != null)
            await EmployeeUserAccess.DisableAsync(_dbContext, employee.UserAccount, request.ActorId, cancellationToken);
        await EmployeeUserAccess.ApplyAsync(_dbContext, employee, request.Access, _hashing, request.ActorId, cancellationToken);
        employee.ContractType = request.ContractType;
        employee.WeeklyMinHours = request.WeeklyMinHours;
        employee.WeeklyMaxHours = request.WeeklyMaxHours;
        employee.BaseSalary = request.BaseSalary;
        employee.BankAccount = request.BankAccount;
        employee.DecimoThirdMonthly = request.DecimoThirdMonthly;
        employee.DecimoFourthMonthly = request.DecimoFourthMonthly;
        employee.ReserveFundMonthly = request.ReserveFundMonthly;
        employee.Photo = request.Photo;
        employee.DateOfBirth = request.DateOfBirth;
        employee.CivilStatus = request.CivilStatus;
        employee.Sex = request.Sex;
        employee.Nationality = request.Nationality;
        employee.EmergencyContactPerson = request.EmergencyContactPerson;
        employee.EmergencyContactRelationship = request.EmergencyContactRelationship;
        employee.EmergencyContactPhone = request.EmergencyContactPhone;
        _dbContext.Employees.Update(employee);
        await _dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // Recargar para obtener la posición actualizada
        employee = await _dbContext.Employees
            .Include(e => e.Position)
            .FirstAsync(e => e.Id == employee.Id, cancellationToken);

        var dto = _mapper.Map<EmployeeDto>(employee);
        dto.PositionName = employee.Position?.Name ?? string.Empty;
        return dto;
    }
}

public class DeleteEmployeeCommandHandler : IRequestHandler<DeleteEmployeeCommand, bool>
{
    private readonly GrimorioDbContext _dbContext;

    public DeleteEmployeeCommandHandler(GrimorioDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<bool> Handle(DeleteEmployeeCommand request, CancellationToken cancellationToken)
    {
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(cancellationToken);
        await EmployeeUserAccess.LockAsync(_dbContext, request.BranchId, cancellationToken);
        await UserEmployeeLink.LockEmployeeAsync(_dbContext, request.BranchId, request.EmployeeId, cancellationToken);
        var employee = await _dbContext.Employees
            .Include(e => e.UserAccount)
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId && e.BranchId == request.BranchId && !e.IsDeleted, cancellationToken);

        if (employee == null)
            throw new InvalidOperationException("Empleado no encontrado.");

        employee.IsDeleted = true;
        employee.IsActive = false;
        if (employee.UserAccount != null)
            await EmployeeUserAccess.DisableAsync(_dbContext, employee.UserAccount, request.ActorId, cancellationToken);

        _dbContext.Employees.Update(employee);
        await _dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
