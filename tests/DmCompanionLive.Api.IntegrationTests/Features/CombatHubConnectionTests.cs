using System.Text.Json;
using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.Features.Combat;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using DmCompanionLive.Domain.Combat;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class CombatHubConnectionTests(PostgresFixture postgres)
{
    [Fact]
    public async Task Anonymous_connections_are_rejected()
    {
        var act = () => postgres.Factory.ConnectAsync();

        await act.Should().ThrowAsync<HttpRequestException>();
    }

    [Fact]
    public async Task An_invalid_guest_token_is_rejected()
    {
        var act = () => postgres.Factory.ConnectAsync(guestToken: "not-a-token");

        await act.Should().ThrowAsync<HttpRequestException>();
    }

    [Fact]
    public async Task The_dm_joins_their_session_and_receives_the_full_view()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        await using var hub = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);

        var result = await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode.ToLowerInvariant());

        result.Succeeded.Should().BeTrue();
        result.Player.Should().BeNull();
        result.Dm!.SessionId.Should().Be(session.SessionId);
        result.Dm.Combatants.Should().ContainSingle().Which.MaxHp.Should().Be(20);
    }

    [Fact]
    public async Task A_guest_never_sees_hidden_combatants_or_exact_monster_hp()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        await postgres.ChangeSessionAsync(session.SessionId, s =>
        {
            var owner = new Actor.Dm(s.OwnerId);
            s.AddMonster(owner, new MonsterSeed("Assassin", 30, 15, IsHidden: true), DateTimeOffset.UtcNow);
            s.AddMonster(owner, new MonsterSeed("Goblin", 7, 15), DateTimeOffset.UtcNow);
        });
        var guest = await postgres.Factory.JoinAsync(session.JoinCode, "Ana");
        await using var hub = await postgres.Factory.ConnectAsync(guestToken: guest.GuestToken);

        var raw = await hub.InvokeAsync<JsonElement>("Join", session.JoinCode);

        raw.GetRawText().Should().NotContain("Assassin");
        var result = raw.Deserialize<SnapshotResult>(TestJson.Options)!;
        result.Dm.Should().BeNull();
        result.Player!.Combatants.Select(c => c.Name).Should().BeEquivalentTo("Lyra", "Goblin");
        var goblin = result.Player.Combatants.Single(c => c.Name == "Goblin");
        goblin.CurrentHp.Should().BeNull();
        goblin.MaxHp.Should().BeNull();
        goblin.Band.Should().Be(HpBand.Unhurt);
    }

    [Fact]
    public async Task Another_dm_cannot_join_my_session()
    {
        var owner = await postgres.Factory.CreateDmAsync();
        var intruder = await postgres.Factory.CreateDmAsync();
        var session = await owner.Http.CreateSessionAsync("Lyra");
        await using var hub = await postgres.Factory.ConnectAsync(cookie: intruder.Cookie);

        var result = await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode);

        result.Error.Should().Be(CombatErrors.SessionNotFound);
    }

    [Fact]
    public async Task A_guest_token_only_opens_the_session_it_was_issued_for()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var mine = await dm.Http.CreateSessionAsync("Lyra");
        var other = await dm.Http.CreateSessionAsync("Torvald");
        var guest = await postgres.Factory.JoinAsync(mine.JoinCode, "Ana");
        await using var hub = await postgres.Factory.ConnectAsync(guestToken: guest.GuestToken);

        (await hub.InvokeAsync<SnapshotResult>("Join", other.JoinCode)).Error.Should().Be(CombatErrors.SessionNotFound);
        (await hub.InvokeAsync<SnapshotResult>("Join", mine.JoinCode)).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task A_dm_who_joins_another_session_stops_receiving_the_first_one()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var first = await dm.Http.CreateSessionAsync("Lyra");
        var second = await dm.Http.CreateSessionAsync("Torvald");
        await using var moving = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        await using var staying = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        var received = new Inbox<DmView>(moving, "DmSnapshot");
        var stayingJoined = await staying.InvokeAsync<SnapshotResult>("Join", first.JoinCode);
        (await moving.InvokeAsync<SnapshotResult>("Join", first.JoinCode)).Succeeded.Should().BeTrue();
        var movingJoined = await moving.InvokeAsync<SnapshotResult>("Join", second.JoinCode);

        var onFirst = await staying.InvokeAsync<CommandResult>("RollMonsterInitiative", stayingJoined.Dm!.Version);
        var onSecond = await moving.InvokeAsync<CommandResult>("RollMonsterInitiative", movingJoined.Dm!.Version);

        onFirst.Succeeded.Should().BeTrue();
        onSecond.Succeeded.Should().BeTrue();
        // Messages to one connection arrive in order: a broadcast of the first session would come before this one.
        await received.WaitForAsync(v => v.SessionId == second.SessionId && v.Version == onSecond.Version);
        received.All.Should().OnlyContain(v => v.SessionId == second.SessionId);
    }

    [Fact]
    public async Task A_failed_join_keeps_the_session_already_joined()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        await using var hub = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);
        var joined = await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode);

        (await hub.InvokeAsync<SnapshotResult>("Join", "ZZZZZ2")).Error.Should().Be(CombatErrors.SessionNotFound);

        var snapshot = await hub.InvokeAsync<SnapshotResult>("GetSnapshot");
        snapshot.Dm!.SessionId.Should().Be(joined.Dm!.SessionId);
    }

    [Fact]
    public async Task A_guest_connection_closes_when_its_token_expires()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        // Data Protection checks expiry against the real clock, so the token is issued "in the past",
        // with the app's own keys, to expire ten seconds from now.
        var issuedEarlier = new FakeTimeProvider(DateTimeOffset.UtcNow - GuestTokens.Lifetime + TimeSpan.FromSeconds(10));
        var token = new GuestTokens(postgres.Factory.Services.GetRequiredService<IDataProtectionProvider>(), issuedEarlier)
            .Issue(new GuestTicket(session.SessionId, Guid.NewGuid(), "Ana"));
        // The keep-alive ping ends the current long poll, and the next poll would fail authentication on its
        // own at ~15 s, closing the client. Pushing the ping out leaves CloseOnAuthenticationExpiration as
        // the only thing that can close this connection within the wait.
        await using var factory = postgres.Factory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
            services.Configure<HubOptions>(options =>
            {
                options.KeepAliveInterval = TimeSpan.FromMinutes(2);
                options.ClientTimeoutInterval = TimeSpan.FromMinutes(4);
            })));
        await using var hub = await factory.ConnectAsync(guestToken: token);
        var closed = new TaskCompletionSource();
        hub.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };

        (await hub.InvokeAsync<SnapshotResult>("Join", session.JoinCode)).Succeeded.Should().BeTrue();

        // Within the client's 30 s server timeout, which no ping resets here.
        await closed.Task.WaitAsync(TimeSpan.FromSeconds(20));
        hub.State.Should().Be(HubConnectionState.Disconnected);
    }

    [Fact]
    public async Task Snapshots_require_joining_first()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        await using var hub = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);

        (await hub.InvokeAsync<SnapshotResult>("GetSnapshot")).Error.Should().Be(CombatErrors.NotJoined);
    }

    [Fact]
    public async Task Enums_travel_as_names_over_the_hub()
    {
        var dm = await postgres.Factory.CreateDmAsync();
        var session = await dm.Http.CreateSessionAsync("Lyra");
        await using var hub = await postgres.Factory.ConnectAsync(cookie: dm.Cookie);

        var raw = await hub.InvokeAsync<JsonElement>("Join", session.JoinCode);

        raw.GetProperty("dm").GetProperty("status").GetString().Should().Be("Lobby");
        raw.GetProperty("dm").GetProperty("combatants")[0].GetProperty("kind").GetString().Should().Be("Pc");
    }
}
