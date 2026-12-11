using MediatR;
using AutoMapper;
using Microsoft.EntityFrameworkCore;
using Grimorio.Application.DTOs;
using Grimorio.Application.Features.Branches.Commands;
using Grimorio.Infrastructure.Persistence;
using Grimorio.Infrastructure.Services;

namespace Grimorio.Infrastructure.Features.Branches.Commands;

/// <summary>
/// Handler para UpdateBranchCommand.
/// </summary>
public class UpdateBranchCommandHandler : IRequestHandler<UpdateBranchCommand, BranchDto>
{
    private readonly GrimorioDbContext _dbContext;
    private readonly IMapper _mapper;

    public UpdateBranchCommandHandler(GrimorioDbContext dbContext, IMapper mapper)
    {
        _dbContext = dbContext;
        _mapper = mapper;
    }

    public async Task<BranchDto> Handle(UpdateBranchCommand request, CancellationToken cancellationToken)
    {
        var branch = await _dbContext.Branches
            .FirstOrDefaultAsync(b => b.Id == request.BranchId && !b.IsDeleted, cancellationToken);

        if (branch == null)
            throw new InvalidOperationException("La sucursal no existe.");

        if (!BranchTimeZone.IsValid(request.TimeZoneId))
            throw new ArgumentException("La zona horaria seleccionada no es valida.");

        branch.Name = request.Name;
        branch.Code = request.Code;
        branch.IdentificationNumber = request.IdentificationNumber;
        branch.Address = request.Address;
        branch.Phone = request.Phone;
        branch.Email = request.Email;
        branch.TimeZoneId = string.IsNullOrWhiteSpace(request.TimeZoneId)
            ? BranchTimeZone.DefaultTimeZoneId
            : request.TimeZoneId.Trim();
        branch.LogoUrl = string.IsNullOrWhiteSpace(request.LogoUrl) ? null : request.LogoUrl.Trim();
        branch.PublicMenuEnabled = request.PublicMenuEnabled;
        branch.PublicOrderingEnabled = request.PublicOrderingEnabled;
        if (request.DeliveryRates is { } rates)
        {
            if (rates.Count > 20 || rates.Any(rate => rate is null || rate.MaxKm <= 0 || rate.MaxKm > 100
                    || rate.Fee < 0 || rate.Fee > 1000 || decimal.Round(rate.Fee, 2) != rate.Fee)
                || rates.Select(rate => rate.MaxKm).Distinct().Count() != rates.Count)
                throw new InvalidOperationException("Revisa las distancias y los precios de domicilio. Cada distancia debe ser distinta.");
            branch.DeliveryRates = rates.OrderBy(rate => rate.MaxKm).ToList();
        }
        if (request.WebOrderingEnabled.HasValue) branch.WebOrderingEnabled = request.WebOrderingEnabled.Value;
        branch.IsActive = request.IsActive;
        branch.Latitude = request.Latitude;
        branch.Longitude = request.Longitude;
        branch.UpdatedAt = DateTime.UtcNow;
        branch.UpdatedBy = Guid.Empty; // En producción, usar UserId del token

        _dbContext.Branches.Update(branch);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return _mapper.Map<BranchDto>(branch);
    }
}
