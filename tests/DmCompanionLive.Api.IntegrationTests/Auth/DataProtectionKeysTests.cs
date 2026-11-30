using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using DmCompanionLive.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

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
    public void Data_protection_uses_the_database_repository_and_a_fixed_application_name()
    {
        var services = postgres.Factory.Services;
        services.GetRequiredService<IOptions<DataProtectionOptions>>().Value.ApplicationDiscriminator
            .Should().Be("dm-companion-live");
        services.GetRequiredService<IOptions<KeyManagementOptions>>().Value.XmlRepository
            .Should().BeOfType<EntityFrameworkCoreXmlRepository<AppDbContext>>();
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
