using System.Net;
using DmCompanionLive.Api.Hosting;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class SpaHostingTests(PostgresFixture postgres) : IAsyncLifetime
{
    private readonly string _root = Directory.CreateTempSubdirectory("dmcl-spa-").FullName;
    private readonly List<WebApplicationFactory<Program>> _factories = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var factory in _factories)
        {
            await factory.DisposeAsync();
        }

        Directory.Delete(_root, recursive: true);
    }

    private HttpClient Client(bool withShell = true)
    {
        if (withShell)
        {
            File.WriteAllText(Path.Combine(_root, "index.html"), "<!doctype html><title>spa shell</title>");
            Directory.CreateDirectory(Path.Combine(_root, "assets"));
            File.WriteAllText(Path.Combine(_root, "assets", "app.js"), "console.log('app');");
        }

        var factory = postgres.Factory.WithWebHostBuilder(builder => builder.UseSetting(SpaHosting.RootPathKey, _root));
        _factories.Add(factory);
        return factory.CreateHttpsClient();
    }

    [Fact]
    public async Task Client_routes_get_the_spa_shell_without_caching()
    {
        var response = await Client().GetAsync("/tables/1234");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.Should().Be("text/html");
        response.Headers.CacheControl!.NoCache.Should().BeTrue();
        (await response.Content.ReadAsStringAsync()).Should().Contain("spa shell");
    }

    [Fact]
    public async Task Built_assets_are_served_and_missing_ones_are_404()
    {
        var client = Client();

        (await client.GetStringAsync("/assets/app.js")).Should().Contain("console.log");
        (await client.GetAsync("/assets/missing.js")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("/api/nope")]
    [InlineData("/hubs/nope")]
    [InlineData("/dev/nope")]
    [InlineData("/openapi/nope")]
    [InlineData("/signin-google")]
    public async Task Server_routes_never_fall_back_to_the_shell(string path)
    {
        var response = await Client().GetAsync(path);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.Should().NotBe("text/html");
    }

    [Fact]
    public async Task Only_reads_get_the_shell()
    {
        var response = await Client().PostAsync("/tables", null);

        response.StatusCode.Should().BeOneOf(HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed);
        response.Content.Headers.ContentType?.MediaType.Should().NotBe("text/html");
    }

    [Fact]
    public async Task Without_a_built_shell_client_routes_are_404()
    {
        (await Client(withShell: false).GetAsync("/tables")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
