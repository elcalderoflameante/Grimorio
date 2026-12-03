using Grimorio.Application.DTOs;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace Grimorio.API.Services.VirtualWaiter;

// One bounded process-local store. No client-supplied history, customer details or paid retries.
public sealed class VirtualWaiterConversation(
    IVirtualWaiterProvider provider, IOptionsMonitor<VirtualWaiterOptions> options,
    IWebHostEnvironment environment, TimeProvider clock)
{
    private readonly object _gate = new();
    private readonly Dictionary<(Guid Table, Guid Session), Session> _sessions = [];
    private readonly Dictionary<Guid, int> _tableRequests = [];
    private DateTime _quotaDay;
    private int _dailyRequests;
    private int _inFlight;
    private static readonly string[] RequestLabels =
        ["", "Servilletas", "Sal", "Salsa de tomate", "Mayonesa", "Aji", "Contenedor", "Pedir cuenta", "Llamar mesero"];

    public bool IsAvailable => environment.IsDevelopment() && options.CurrentValue.Enabled
        && options.CurrentValue.AllowPaidRequests && !string.IsNullOrWhiteSpace(options.CurrentValue.ApiKey)
        && !string.IsNullOrWhiteSpace(options.CurrentValue.Model);

    public async Task<VirtualWaiterReply> ReplyAsync(VirtualWaiterTurn turn,
        VirtualWaiterContext context, CancellationToken cancellationToken)
    {
        if (!IsAvailable || !context.Enabled)
            throw new VirtualWaiterException(503, "La conversacion con IA no esta habilitada. Puedes usar el menu habitual.");
        if (context.TableId == Guid.Empty || turn.SessionId == Guid.Empty || turn.TurnId == Guid.Empty
            || string.IsNullOrWhiteSpace(turn.Message) || turn.Message.Length > 400)
            throw new VirtualWaiterException(400, "Revisa el mensaje y la sesion de la mesa.");

        var settings = options.CurrentValue;
        var now = clock.GetUtcNow();
        Session session;
        VirtualWaiterHistory[] history;
        VirtualWaiterContext currentContext;
        lock (_gate)
        {
            foreach (var expiredKey in _sessions.Where(entry => !entry.Value.Busy && now - entry.Value.LastActivity > TimeSpan.FromMinutes(20))
                         .Select(entry => entry.Key).ToArray()) _sessions.Remove(expiredKey);
            var key = (context.TableId, turn.SessionId);
            if (!_sessions.TryGetValue(key, out session!))
            {
                if (_sessions.Count >= 128) throw Limit("Brasa esta atendiendo otras mesas. Intenta en unos momentos.");
                session = new Session { LastActivity = now };
                _sessions.Add(key, session);
            }
            if (session.Busy) throw new VirtualWaiterException(409, "Espera la respuesta anterior antes de continuar.");
            if (session.LastTurnId == turn.TurnId && session.LastReply != null)
            {
                if (session.LastMessage != turn.Message)
                    throw new VirtualWaiterException(409, "Este mensaje ya tiene otra solicitud asociada.");
                return ValidateReply(session.LastReply, context);
            }
            if (session.Turns >= Math.Clamp(settings.SessionTurnLimit, 1, 30))
                throw Limit("Esta conversacion llego a su limite de prueba. Puedes seguir desde el menu o llamar al mesero.");
            if (_quotaDay != now.UtcDateTime.Date)
            {
                _quotaDay = now.UtcDateTime.Date;
                _dailyRequests = 0;
                _tableRequests.Clear();
            }
            if (_dailyRequests >= Math.Clamp(settings.DailyRequestLimit, 1, 500)
                || _tableRequests.GetValueOrDefault(context.TableId) >= Math.Clamp(settings.DailyTableRequestLimit, 1, 100))
                throw Limit("Se alcanzo el limite diario de pruebas de Brasa. El menu y el equipo siguen disponibles.");
            if (_inFlight >= 3) throw Limit("Brasa esta atendiendo otras mesas. Intenta en unos momentos.");
            _dailyRequests++;
            _tableRequests[context.TableId] = _tableRequests.GetValueOrDefault(context.TableId) + 1;
            _inFlight++;
            session.Busy = true;
            session.Turns++;
            session.LastActivity = now;
            history = session.History.TakeLast(8).ToArray();
            currentContext = context with { PendingSelection = CloneLines(session.PendingSelection) };
        }

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(settings.TimeoutSeconds, 2, 30)));
            var reply = ValidateReply(await provider.ReplyAsync(turn.Message.Trim(), currentContext, history, timeout.Token), context);
            lock (_gate)
            {
                session.History.Add(new("user", turn.Message.Trim()));
                session.History.Add(new("assistant", JsonSerializer.Serialize(reply)));
                if (session.History.Count > 8) session.History.RemoveRange(0, session.History.Count - 8);
                if (reply.Kind is "selection" or "clarification") session.PendingSelection = CloneLines(reply.Lines);
                if (!context.OrderingEnabled || context.HasActiveOrder) session.PendingSelection = [];
                session.LastReply = reply;
                session.LastTurnId = turn.TurnId;
                session.LastMessage = turn.Message;
            }
            return reply;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new VirtualWaiterException(504, "Brasa tardo en responder. Puedes continuar desde el menu.");
        }
        finally
        {
            lock (_gate)
            {
                session.Busy = false;
                session.LastActivity = clock.GetUtcNow();
                _inFlight--;
            }
        }
    }

    public static bool IsPublicItem(PublicMenuItemDto item)
        => item.IsAvailable && item.SaleVisibility == "MenuAndPromotions";

    public static VirtualWaiterReply ValidateReply(VirtualWaiterReply reply, VirtualWaiterContext context)
    {
        if (reply == null || string.IsNullOrWhiteSpace(reply.Text) || reply.Text.Length > 1000
            || reply.Kind is not ("message" or "items" or "selection" or "clarification" or "request" or "menu" or "order"))
            throw new VirtualWaiterException(502, "Brasa no pudo preparar una respuesta valida. Usa el menu o intenta nuevamente.");
        if (reply.Kind is "items" or "selection" or "clarification")
        {
            if (!context.OrderingEnabled || context.HasActiveOrder)
                return new() { Kind = "request", RequestType = 8, Label = RequestLabels[8],
                    Text = "Para agregar algo a tu mesa, revisemoslo con un mesero." };
            if (reply.Kind == "items" && (reply.Quantity is < 1 or > 20 || reply.ItemIds == null || reply.ItemIds.Count is < 1 or > 6
                || reply.ItemIds.Any(id => !context.Menu.Any(item => item.Id == id && IsPublicItem(item))))
                )
                throw new VirtualWaiterException(502, "La seleccion ya no esta disponible. Revisa el menu actualizado.");
        }
        var lines = new List<VirtualWaiterSelectionLine>();
        if (reply.Kind is "selection" or "clarification")
        {
            if (reply.Lines == null || reply.Lines.Count > 8 || (reply.Kind == "selection" && reply.Lines.Count == 0))
                throw InvalidSelection();
            var total = 0;
            foreach (var line in reply.Lines)
            {
                if (line == null || line.Quantity is < 1 or > 20 || line.ModifierOptionIds == null
                    || line.ModifierOptionIds.Count > 12 || line.ModifierOptionIds.Distinct().Count() != line.ModifierOptionIds.Count
                    || line.Notes == null || line.Notes.Length > 240)
                    throw InvalidSelection();
                total += line.Quantity;
                var item = context.Menu.FirstOrDefault(item => item.Id == line.MenuItemId && IsPublicItem(item));
                if (total > 40 || item == null || line.ModifierOptionIds.Any(id =>
                    !item.ModifierGroups.Any(group => group.Options.Any(option => option.Id == id && option.IsAvailable))))
                    throw InvalidSelection();
                // Partial proposals are allowed, but cannot become a ready selection until all required choices exist.
                if (item.ModifierGroups.Any(group => group.Options.Count(option => line.ModifierOptionIds.Contains(option.Id)) > group.MaxSelections))
                    throw InvalidSelection();
                lines.Add(new() { MenuItemId = line.MenuItemId, Quantity = line.Quantity,
                    ModifierOptionIds = [.. line.ModifierOptionIds], Notes = line.Notes.Trim() });
            }
        }
        if (reply.Kind == "request" && reply.RequestType is not (>= 1 and <= 8))
            throw new VirtualWaiterException(502, "No se pudo preparar esa solicitud. Puedes llamar al mesero.");
        if (reply.Kind is "selection" or "clarification")
        {
            foreach (var line in lines)
            {
                var item = context.Menu.First(item => item.Id == line.MenuItemId);
                var missing = item.ModifierGroups.FirstOrDefault(group =>
                    group.Options.Count(option => line.ModifierOptionIds.Contains(option.Id))
                    < Math.Max(group.MinSelections, group.IsRequired ? 1 : 0));
                if (missing == null) continue;
                var available = missing.Options.Where(option => option.IsAvailable).ToArray();
                var minimum = Math.Max(missing.MinSelections, missing.IsRequired ? 1 : 0);
                if (available.Length < minimum || minimum > missing.MaxSelections)
                    return new() { Kind = "request", RequestType = 8, Label = RequestLabels[8],
                        Text = "Hay una opcion de ese plato que necesita revisar el mesero. Le consultamos?" };
                if (reply.Kind == "clarification") continue;
                return new() { Kind = "clarification", Lines = lines,
                    Text = Followup(missing, available) };
            }
        }
        return new VirtualWaiterReply
        {
            Kind = reply.Kind, Text = reply.Text,
            ItemIds = reply.Kind == "items" ? reply.ItemIds.Distinct().ToList() : [],
            Quantity = reply.Kind == "items" ? reply.Quantity : 1,
            RequestType = reply.Kind == "request" ? reply.RequestType : null,
            Label = reply.Kind == "request" ? RequestLabels[reply.RequestType!.Value] : null,
            Lines = lines,
        };
    }

    private static VirtualWaiterException InvalidSelection()
        => new(502, "No pude validar todos los platos o sus opciones. Revisa el menu o pide una propuesta mas pequena.");

    private static VirtualWaiterException Limit(string text) => new(429, text);
    private static string Followup(PublicMenuItemModifierGroupDto group, PublicMenuItemModifierOptionDto[] available)
    {
        var name = group.Name.Trim();
        if (name.Contains("termin", StringComparison.OrdinalIgnoreCase) || name.Contains("t\u00e9rmin", StringComparison.OrdinalIgnoreCase)
            || name.Contains("cocci", StringComparison.OrdinalIgnoreCase))
            return "Claro. \u00bfEn qu\u00e9 t\u00e9rmino lo prefieres?";
        var labels = available.Take(3).Select(option => option.Name[..Math.Min(option.Name.Length, 40)]).ToArray();
        var choices = labels.Length == 1 ? labels[0] : string.Join(", ", labels[..^1]) + " o " + labels[^1];
        if (available.Length > 3) return $"\u00bfQu\u00e9 prefieres en {name[..Math.Min(name.Length, 40)]}?";
        if (name.Contains("acompa", StringComparison.OrdinalIgnoreCase)) return $"Excelente. \u00bfCon {choices}?";
        if (name.Contains("sabor", StringComparison.OrdinalIgnoreCase)) return $"\u00bfQu\u00e9 sabor prefieres: {choices}?";
        return $"\u00bfQu\u00e9 prefieres en {name[..Math.Min(name.Length, 40)]}: {choices}?";
    }
    private static List<VirtualWaiterSelectionLine> CloneLines(IEnumerable<VirtualWaiterSelectionLine> lines)
        => lines.Select(line => new VirtualWaiterSelectionLine { MenuItemId = line.MenuItemId, Quantity = line.Quantity,
            ModifierOptionIds = [.. line.ModifierOptionIds], Notes = line.Notes }).ToList();
    private sealed class Session
    {
        public bool Busy;
        public int Turns;
        public DateTimeOffset LastActivity;
        public Guid LastTurnId;
        public string? LastMessage;
        public VirtualWaiterReply? LastReply;
        public List<VirtualWaiterHistory> History { get; } = [];
        public List<VirtualWaiterSelectionLine> PendingSelection { get; set; } = [];
    }
}
