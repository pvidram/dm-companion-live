using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.Features.Srd;
using DmCompanionLive.Domain;
using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Infrastructure.Persistence;
using DmCompanionLive.Infrastructure.Srd;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace DmCompanionLive.Api.Features.Combat;

/// <summary>
/// Live combat. A connection first calls <see cref="Join"/> with the room code; from then on it
/// receives its view after every change and can send commands.
/// </summary>
[Authorize(Policy = AuthSetup.CombatPolicy)]
public sealed class CombatHub(
    AppDbContext db,
    SessionPresence presence,
    CombatCommandRunner runner,
    IDiceRoller dice,
    MonsterSources monsterSources) : Hub<ICombatClient>
{
    private const string SessionKey = "sessionId";
    private const int LogTail = 100;

    private Guid? JoinedSessionId =>
        Context.Items.TryGetValue(SessionKey, out var value) && value is Guid id ? id : null;

    /// <summary>Language for SRD monster names, from the connection URL (<c>/hubs/combat?lang=es</c>); English by default.</summary>
    private SrdLanguage Language =>
        Languages.TryParse(Context.GetHttpContext()?.Request.Query["lang"].ToString()) ?? SrdLanguage.En;

    public async Task<SnapshotResult> Join(string code)
    {
        if (CombatIdentity.From(Context.User) is not { } identity || !JoinCode.TryNormalize(code, out var normalized))
        {
            return SnapshotResult.Fail(CombatErrors.SessionNotFound);
        }

        var session = await db.Sessions.AsNoTracking()
            .SingleOrDefaultAsync(s => s.JoinCode == normalized, Context.ConnectionAborted);

        // The same answer for "no such code" and "not yours": nobody learns which codes exist.
        if (session is null || !identity.CanJoin(session))
        {
            return SnapshotResult.Fail(CombatErrors.SessionNotFound);
        }

        if (identity.Actor is Actor.Guest guest)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, CombatGroups.Players(session.Id));
            await Groups.AddToGroupAsync(Context.ConnectionId, CombatGroups.Guest(session.Id, guest.GuestId));
            presence.AddGuest(Context.ConnectionId, session.Id, guest.GuestId);
        }
        else
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, CombatGroups.Dm(session.Id));
        }

        // A DM may switch sessions on one connection: stop the previous one's broadcasts. A guest token
        // opens a single session, so a guest can only re-join the same one.
        if (JoinedSessionId is { } previous && previous != session.Id)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, CombatGroups.Dm(previous));
        }

        Context.Items[SessionKey] = session.Id;
        return await SnapshotAsync(session, identity.Actor);
    }

    /// <summary>The full current view, e.g. after a reconnect or a <c>Conflict</c>.</summary>
    public async Task<SnapshotResult> GetSnapshot()
    {
        if (JoinedSessionId is not { } sessionId || CombatIdentity.From(Context.User) is not { } identity)
        {
            return SnapshotResult.Fail(CombatErrors.NotJoined);
        }

        var session = await db.Sessions.AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == sessionId, Context.ConnectionAborted);
        return session is null
            ? SnapshotResult.Fail(CombatErrors.SessionNotFound)
            : await SnapshotAsync(session, identity.Actor);
    }

    /// <summary>
    /// Adds monsters from an SRD slug, one of the DM's templates or ad-hoc stats. The source is resolved
    /// before the session is loaded; its errors report the caller's <paramref name="expectedVersion"/>.
    /// </summary>
    public async Task<CommandResult> AddMonster(AddMonsterInput? input, int expectedVersion)
    {
        if (JoinedSessionId is null || CombatIdentity.From(Context.User) is not { } identity)
        {
            return CommandResult.Fail(CombatErrors.NotJoined, 0);
        }

        MonsterSeed seed;
        try
        {
            seed = await monsterSources.ResolveAsync(input, identity.Actor, Language, Context.ConnectionAborted);
        }
        catch (DomainException e)
        {
            return CommandResult.Fail(e.Code.ToString(), expectedVersion);
        }

        var request = input!;
        return await Run(expectedVersion, (s, actor, now) =>
            s.AddMonsters(actor, seed, request.Count, request.RollHp ? dice : null, now));
    }

    public Task<CommandResult> RollMonsterInitiative(int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.RollMonsterInitiative(actor, dice, now));

    public Task<CommandResult> Start(int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.Start(actor, now));

    public Task<CommandResult> NextTurn(int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.NextTurn(actor, now));

    public Task<CommandResult> End(int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.End(actor, now));

    public Task<CommandResult> ApplyDamage(Guid combatantId, int amount, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.ApplyDamage(actor, combatantId, amount, now));

    public Task<CommandResult> Heal(Guid combatantId, int amount, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.Heal(actor, combatantId, amount, now));

    public Task<CommandResult> SetTempHp(Guid combatantId, int amount, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.SetTempHp(actor, combatantId, amount, now));

    public Task<CommandResult> SetInitiative(Guid combatantId, int value, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.SetInitiative(actor, combatantId, value, now));

    public Task<CommandResult> SetConditions(Guid combatantId, IReadOnlyList<Condition>? conditions, int expectedVersion) =>
        conditions is null
            ? Task.FromResult(CommandResult.Fail(nameof(DomainErrorCode.InvalidValue), expectedVersion))
            : Run(expectedVersion, (s, actor, now) => s.SetConditions(
                actor, combatantId, conditions.Aggregate(Condition.None, (all, c) => all | c), now));

    public Task<CommandResult> Reveal(Guid combatantId, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.Reveal(actor, combatantId, now));

    public Task<CommandResult> Remove(Guid combatantId, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.Remove(actor, combatantId, now));

    public Task<CommandResult> Claim(Guid combatantId, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.Claim(actor, combatantId, now));

    /// <summary>DM only, monsters only. <paramref name="name"/> is nullable so null answers <c>InvalidValue</c>.</summary>
    public Task<CommandResult> RenameCombatant(Guid combatantId, string? name, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.RenameCombatant(actor, combatantId, name, now));

    /// <summary>DM only, claimed player characters only: the character can be claimed again.</summary>
    public Task<CommandResult> ReleaseClaim(Guid combatantId, int expectedVersion) =>
        Run(expectedVersion, (s, actor, now) => s.ReleaseClaim(actor, combatantId, now));

    private async Task<CommandResult> Run(int expectedVersion, Action<CombatSession, Actor, DateTimeOffset> command)
    {
        if (JoinedSessionId is not { } sessionId || CombatIdentity.From(Context.User) is not { } identity)
        {
            return CommandResult.Fail(CombatErrors.NotJoined, 0);
        }

        return await runner.RunAsync(
            sessionId,
            identity.Actor,
            expectedVersion,
            (session, now) => command(session, identity.Actor, now),
            Context.ConnectionAborted);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        presence.Remove(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }

    private async Task<SnapshotResult> SnapshotAsync(CombatSession session, Actor actor)
    {
        var isDm = actor is Actor.Dm;
        var latest = await db.CombatLog.AsNoTracking()
            .Where(e => e.SessionId == session.Id && (isDm || e.VisibleToPlayers))
            .OrderByDescending(e => e.Version)
            .Take(LogTail)
            .ToListAsync(Context.ConnectionAborted);
        var log = latest.OrderBy(e => e.Version)
            .Select(e => isDm ? LogEntryDto.From(e) : LogEntryDto.From(e).ForPlayers())
            .ToList();

        return actor is Actor.Guest guest
            ? SnapshotResult.ForPlayer(CombatViews.ForPlayer(session, guest.GuestId), log)
            : SnapshotResult.ForDm(CombatViews.ForDm(session), log);
    }
}
