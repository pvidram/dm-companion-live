using DmCompanionLive.Domain.Combat;
using static DmCompanionLive.Domain.Tests.Fixtures;

namespace DmCompanionLive.Domain.Tests.Combat;

public class RenameAndReleaseTests
{
    [Fact]
    public void The_dm_renames_a_monster_and_the_log_keeps_both_names()
    {
        var session = NewSession();
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        session.ClearUncommittedEvents();
        var version = session.Version;

        session.RenameCombatant(Dm, orc, "  Orc chief  ", Now);

        session.Combatants.Single().Name.Should().Be("Orc chief");
        session.Version.Should().Be(version + 1);
        var logged = session.UncommittedEvents.Single();
        logged.Type.Should().Be("CombatantRenamed");
        logged.Parameters["name"].Should().Be("Orc chief");
        logged.Parameters["previousName"].Should().Be("Orc");
        logged.VisibleToPlayers.Should().BeTrue();
    }

    [Fact]
    public void Renaming_a_hidden_monster_is_logged_out_of_players_sight()
    {
        var session = NewSession();
        var assassin = session.AddMonster(Dm, new MonsterSeed("Assassin", 30, 15, IsHidden: true), Now);
        session.ClearUncommittedEvents();

        session.RenameCombatant(Dm, assassin, "Shadow", Now);

        session.UncommittedEvents.Single().VisibleToPlayers.Should().BeFalse();
    }

    [Fact]
    public void Player_characters_cannot_be_renamed()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;

        var act = () => session.RenameCombatant(Dm, lyra, "Lyra the Bold", Now);

        act.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
        session.Combatants.Single().Name.Should().Be("Lyra");
    }

    [Fact]
    public void A_blank_or_too_long_name_is_invalid_and_changes_nothing()
    {
        var session = NewSession();
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        var version = session.Version;

        foreach (var name in new[] { null, "   ", new string('x', Names.MaxLength + 1) })
        {
            var act = () => session.RenameCombatant(Dm, orc, name, Now);

            act.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidValue);
        }

        session.Combatants.Single().Name.Should().Be("Orc");
        session.Version.Should().Be(version);
    }

    [Fact]
    public void Another_dm_cannot_rename_or_release()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);
        session.Claim(Guest("Ana"), lyra, Now);

        var rename = () => session.RenameCombatant(OtherDm, orc, "Orc chief", Now);
        var release = () => session.ReleaseClaim(OtherDm, lyra, Now);

        rename.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.NotAllowed);
        release.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.NotAllowed);
    }

    [Fact]
    public void Claiming_records_the_players_name_for_the_dm()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;

        session.Claim(Guest("Ana"), lyra, Now);

        session.Combatants.Single().ClaimedByName.Should().Be("Ana");
        CombatViews.ForDm(session).Combatants.Single().ClaimedByName.Should().Be("Ana");
    }

    [Fact]
    public void The_dm_releases_a_claim_and_another_player_can_claim_the_character()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        session.Claim(Guest("Ana"), lyra, Now);
        session.ClearUncommittedEvents();
        var version = session.Version;

        session.ReleaseClaim(Dm, lyra, Now);

        var character = session.Combatants.Single();
        (character.ClaimedBy, character.ClaimedByName).Should().Be(((Guid?)null, (string?)null));
        session.Version.Should().Be(version + 1);
        var logged = session.UncommittedEvents.Single();
        logged.Type.Should().Be("ClaimReleased");
        logged.Parameters["name"].Should().Be("Lyra");
        logged.Parameters["guestName"].Should().Be("Ana");
        logged.VisibleToPlayers.Should().BeTrue();

        var bea = Guest("Bea");
        session.Claim(bea, lyra, Now);
        (character.ClaimedBy, character.ClaimedByName).Should().Be(((Guid?)bea.GuestId, "Bea"));
    }

    [Fact]
    public void Only_claimed_player_characters_can_be_released()
    {
        var session = NewSession(new PcSeed("Lyra", 20, 15));
        var lyra = session.Combatants.Single().Id;
        var orc = session.AddMonster(Dm, new MonsterSeed("Orc", 15, 13), Now);

        var unclaimed = () => session.ReleaseClaim(Dm, lyra, Now);
        var monster = () => session.ReleaseClaim(Dm, orc, Now);

        unclaimed.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
        monster.Should().Throw<DomainException>().Which.Code.Should().Be(DomainErrorCode.InvalidState);
    }
}
