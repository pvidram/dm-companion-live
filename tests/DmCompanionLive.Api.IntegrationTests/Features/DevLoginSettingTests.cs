using System.Net;
using System.Net.Http.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class DevLoginSettingTests(PostgresFixture postgres)
{
    [Fact]
    public async Task In_production_dev_sign_in_is_not_mapped_by_default()
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder => builder.UseEnvironment("Production"));

        var response = await factory.CreateHttpsClient().PostAsJsonAsync("/dev/login", new { displayName = "Ana" });

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task In_production_the_setting_enables_dev_sign_in()
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder => builder
            .UseEnvironment("Production")
            .UseSetting("Auth:DevLogin:Enabled", "true"));

        var response = await factory.CreateHttpsClient().PostAsJsonAsync("/dev/login", new { displayName = "Ana" });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
