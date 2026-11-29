using System.Net.Mail;
using Grimorio.Application.DTOs;
using Grimorio.Domain.Entities.Auth;
using Grimorio.Domain.Entities.Organization;
using Grimorio.Infrastructure.Features.Users;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Security;
using Grimorio.SharedKernel.Constants;
using Microsoft.EntityFrameworkCore;

namespace Grimorio.Infrastructure.Features.Employees;

public static class EmployeeUserAccess
{
    public static Task LockAsync(GrimorioDbContext db, Guid branch, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({$"employee-access:{branch}"}))", ct);

    public static async Task RevokeAsync(GrimorioDbContext db, User user, CancellationToken ct)
    {
        user.AuthVersion++;
        await db.UserPushTokens.Where(t => t.UserId == user.Id && t.BranchId == user.BranchId)
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.IsActive, false), ct);
    }

    public static async Task DisableAsync(GrimorioDbContext db, User user, Guid actor, CancellationToken ct)
    {
        if (user.IsActive)
        {
            if (actor != Guid.Empty && actor == user.Id)
                throw new InvalidOperationException("No puedes desactivar tu propio acceso desde Personal.");
            var admin = await db.UserRoles.AnyAsync(ur => ur.UserId == user.Id && ur.Role != null
                && !ur.IsDeleted && ur.Role.IsActive && !ur.Role.IsDeleted && ur.Role.Name == AppConstants.Roles.Admin, ct);
            if (admin && !await db.Users.Where(UserAccessPolicy.ActiveAccount).AnyAsync(u => u.Id != user.Id
                && u.BranchId == user.BranchId && u.UserRoles.Any(ur => !ur.IsDeleted && ur.Role != null
                    && ur.Role.IsActive && !ur.Role.IsDeleted && ur.Role.Name == AppConstants.Roles.Admin), ct))
                throw new InvalidOperationException("No se puede desactivar al ultimo administrador activo de la sucursal.");
        }
        user.IsActive = false;
        await RevokeAsync(db, user, ct);
    }

    public static async Task ApplyAsync(GrimorioDbContext db, Employee employee, EmployeeAccessDto? access,
        IPasswordHashingService hashing, Guid actor, CancellationToken ct)
    {
        if (access == null) return;
        if (access.Action == "Deactivate")
        {
            if (employee.UserAccount == null) throw new InvalidOperationException("El empleado no tiene usuario.");
            await DisableAsync(db, employee.UserAccount, actor, ct);
            return;
        }
        if (!employee.IsActive || employee.IsDeleted || employee.TerminationDate.HasValue)
            throw new InvalidOperationException("Activa al empleado y retira la fecha de salida antes de habilitar su acceso.");
        if (access.Action == "Reactivate")
        {
            var user = employee.UserAccount ?? throw new InvalidOperationException("El empleado no tiene usuario.");
            if (!await db.UserRoles.AnyAsync(ur => ur.UserId == user.Id && ur.BranchId == employee.BranchId
                && !ur.IsDeleted && ur.Role != null && ur.Role.IsActive && !ur.Role.IsDeleted, ct))
                throw new InvalidOperationException("El usuario no tiene roles activos. Revisalos en Usuarios antes de reactivarlo.");
            await RevokeAsync(db, user, ct);
            user.IsActive = true;
            return;
        }
        if (employee.UserAccount != null) throw new InvalidOperationException("El empleado ya tiene un usuario vinculado.");
        if (access.Action == "Link")
        {
            var user = await db.Users.Include(u => u.Employee).SingleOrDefaultAsync(u => u.Id == access.UserId
                && u.BranchId == employee.BranchId && !u.IsDeleted, ct)
                ?? throw new InvalidOperationException("Usuario no encontrado en esta sucursal.");
            if (user.EmployeeId.HasValue) throw new InvalidOperationException("El usuario ya esta vinculado a otro empleado.");
            user.Employee = await UserEmployeeLink.ValidateAsync(db, employee.BranchId, user.Id,
                employee.Id, null, user.IsActive, ct);
            user.EmployeeId = employee.Id;
            employee.UserAccount = user;
            await RevokeAsync(db, user, ct);
            return;
        }
        if (access.Action != "Create") throw new InvalidOperationException("Accion de acceso no valida.");
        var email = (access.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (!MailAddress.TryCreate(email, out var address) || address.Address != email)
            throw new InvalidOperationException("Correo de acceso no valido.");
        if (access.TemporaryPassword == null || access.TemporaryPassword.Length < 8 || access.TemporaryPassword.Length > 128)
            throw new InvalidOperationException("La contrasena temporal debe tener entre 8 y 128 caracteres.");
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({$"user-email:{email}"}))", ct);
        if (await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email.ToLower() == email, ct))
            throw new InvalidOperationException("Ya existe un usuario con ese correo. Vincula la cuenta existente o revisala en Usuarios.");
        var ids = access.RoleIds.Distinct().ToArray();
        var roles = await db.Roles.Where(r => ids.Contains(r.Id) && r.BranchId == employee.BranchId
            && r.IsActive && !r.IsDeleted).ToListAsync(ct);
        if (ids.Length == 0 || roles.Count != ids.Length)
            throw new InvalidOperationException("Selecciona roles activos de esta sucursal.");
        var created = new User { BranchId = employee.BranchId, FirstName = employee.FirstName,
            LastName = employee.LastName, Email = email, PasswordHash = hashing.HashPassword(access.TemporaryPassword),
            EmployeeId = employee.Id, Employee = employee, MustChangePassword = true };
        foreach (var role in roles)
            created.UserRoles.Add(new UserRole { BranchId = employee.BranchId, UserId = created.Id, RoleId = role.Id });
        db.Users.Add(created);
        employee.UserAccount = created;
    }
}
