using System.Net.Http.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class AuthProvidersTests(PostgresFixture postgres)
{
    private sealed record Providers(bool Google, bool Dev);

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Lists_the_sign_in_methods_the_server_supports(bool google, bool dev)
    {
        await using var factory = postgres.Factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production").UseSetting("Auth:DevLogin:Enabled", dev.ToString());
            if (google)
            {
                builder
                    .UseSetting("Authentication:Google:ClientId", "test-client-id")
                    .UseSetting("Authentication:Google:ClientSecret", "test-client-secret");
            }
        });

        var providers = await factory.CreateHttpsClient()
            .GetFromJsonAsync<Providers>("/api/auth/providers", TestJson.Options);

        providers.Should().Be(new Providers(google, dev));
    }

    [Fact]
    public async Task Is_anonymous()
    {
        var response = await postgres.Factory.CreateHttpsClient().GetAsync("/api/auth/providers");

        response.EnsureSuccessStatusCode();
    }
}
