using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;

namespace DmCompanionLive.Api.IntegrationTests.Features;

[Collection(PostgresCollection.Name)]
public sealed class AntiforgeryTests(PostgresFixture postgres)
{
    public static TheoryData<string, string> DmMutations => new()
    {
        { "POST", "/api/tables" },
        { "PUT", $"/api/tables/{Guid.Empty}" },
        { "DELETE", $"/api/tables/{Guid.Empty}" },
        { "POST", $"/api/tables/{Guid.Empty}/sessions" },
        { "PUT", "/api/monsters/favorites/owlbear" },
        { "POST", "/api/monsters/templates" },
        { "POST", "/api/monsters/templates/from-srd/owlbear" },
        { "POST", "/api/auth/logout" },
    };

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();

    [Theory]
    [MemberData(nameof(DmMutations))]
    public async Task A_dm_mutation_without_the_token_is_rejected_with_a_code(string method, string path)
    {
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = JsonContent.Create(new { name = "Costa de Sal" }),
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeAsync(response)).Should().Be("Antiforgery");
    }

    [Fact]
    public async Task With_the_token_a_mutation_succeeds()
    {
        var client = await postgres.Factory.CreateDmClientAsync();

        var response = await client.PostAsJsonAsync("/api/tables", new { name = "Costa de Sal" });

        response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task A_token_issued_to_another_dm_is_rejected()
    {
        var ana = await postgres.Factory.CreateDmClientAsync();
        var bea = await postgres.Factory.CreateDmClientAsync(antiforgery: false);
        await bea.FetchAntiforgeryTokenAsync();
        bea.DefaultRequestHeaders.Add(
            ClientExtensions.AntiforgeryHeader, ana.DefaultRequestHeaders.GetValues(ClientExtensions.AntiforgeryHeader).Single());

        var response = await bea.PostAsJsonAsync("/api/tables", new { name = "Stolen" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeAsync(response)).Should().Be("Antiforgery");
    }

    [Fact]
    public async Task Reads_dev_login_and_joining_a_combat_need_no_token()
    {
        var dm = await postgres.Factory.CreateDmClientAsync();
        var session = await dm.CreateSessionAsync("Lyra");
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        (await client.GetAsync("/api/tables")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PostAsJsonAsync("/dev/login", new { displayName = "Again" })).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PostAsJsonAsync($"/api/sessions/{session.JoinCode}/join", new { name = "Ana" }))
            .StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Anonymous_callers_still_get_401()
    {
        var client = postgres.Factory.CreateHttpsClient();

        (await client.PostAsJsonAsync("/api/tables", new { name = "X" })).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.GetAsync("/api/auth/antiforgery")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task The_antiforgery_cookie_is_httponly_secure_and_strict()
    {
        var client = await postgres.Factory.CreateDmClientAsync(antiforgery: false);

        var response = await client.GetAsync("/api/auth/antiforgery");

        var cookie = response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("dmcl.csrf=")).ToLowerInvariant();
        cookie.Should().Contain("httponly").And.Contain("secure").And.Contain("samesite=strict");
    }
}
