using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DmCompanionLive.Api.IntegrationTests.Auth;

[Collection(PostgresCollection.Name)]
public sealed class DataProtectionKeysTests(PostgresFixture postgres)
{
    [Fact]
    public async Task Keys_are_stored_in_the_database()
    {
        var tokens = postgres.Factory.Services.GetRequiredService<GuestTokens>();
        tokens.Issue(new GuestTicket(Guid.NewGuid(), Guid.NewGuid(), "Lyra"));

        await using var db = postgres.CreateDbContext();
        (await db.DataProtectionKeys.CountAsync()).Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task A_token_issued_by_one_instance_is_accepted_by_another_on_the_same_database()
    {
        var ticket = new GuestTicket(Guid.NewGuid(), Guid.NewGuid(), "Lyra");
        string token;
        await using (var first = new ApiFactory(postgres.ConnectionString))
        {
            token = first.Services.GetRequiredService<GuestTokens>().Issue(ticket);
        }

        await using var second = new ApiFactory(postgres.ConnectionString);
        second.Services.GetRequiredService<GuestTokens>().Read(token)!.Ticket.Should().Be(ticket);
    }
}
