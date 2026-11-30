using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Infrastructure.Persistence;

namespace DmCompanionLive.Api.Features.Sessions;

/// <summary>A table's live session: not ended and not expired (the SQL form of <see cref="CombatSession.IsExpiredAt"/>).</summary>
public static class ActiveSessions
{
    public static IQueryable<CombatSession> Of(AppDbContext db, Guid tableId, DateTimeOffset now)
    {
        var cutoff = (now - CombatSession.InactivityLimit).ToUniversalTime();
        return db.Sessions
            .Where(s => s.TableId == tableId && s.Status != SessionStatus.Ended && s.LastActivityAt >= cutoff)
            .OrderByDescending(s => s.LastActivityAt);
    }
}
