using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace DmCompanionLive.Api.IntegrationTests.Infrastructure;

public static class ClientExtensions
{
    public const string AntiforgeryHeader = "X-CSRF-TOKEN";

    private sealed record AntiforgeryToken(string Token);

    /// <summary>HTTPS base address so the Secure auth cookie is sent back.</summary>
    public static HttpClient CreateHttpsClient(this WebApplicationFactory<Program> factory) =>
        factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = true,
            AllowAutoRedirect = false,
        });

    /// <summary>A signed-in DM. With <paramref name="antiforgery"/> it also sends the antiforgery token.</summary>
    public static async Task<HttpClient> CreateDmClientAsync(
        this WebApplicationFactory<Program> factory, string? name = null, bool antiforgery = true)
    {
        var client = factory.CreateHttpsClient();
        var response = await client.PostAsJsonAsync("/dev/login", new { displayName = name ?? $"DM {Guid.NewGuid():N}" });
        response.EnsureSuccessStatusCode();
        if (antiforgery)
        {
            client.DefaultRequestHeaders.Add(AntiforgeryHeader, await client.FetchAntiforgeryTokenAsync());
        }

        return client;
    }

    /// <summary>Gets a request token; the antiforgery cookie lands in the client's cookie container.</summary>
    public static async Task<string> FetchAntiforgeryTokenAsync(this HttpClient client) =>
        (await client.GetFromJsonAsync<AntiforgeryToken>("/api/auth/antiforgery", TestJson.Options))!.Token;

    /// <summary>A DM whose auth cookie is also available as a raw header value for hub connections.</summary>
    public sealed record TestDm(HttpClient Http, string Cookie);

    public static async Task<TestDm> CreateDmAsync(this WebApplicationFactory<Program> factory, string? name = null)
    {
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = false,
            AllowAutoRedirect = false,
        });
        var response = await client.PostAsJsonAsync("/dev/login", new { displayName = name ?? $"DM {Guid.NewGuid():N}" });
        response.EnsureSuccessStatusCode();
        var cookie = CookiePair(response, "dmcl.auth=");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", cookie);

        var tokenResponse = await client.GetAsync("/api/auth/antiforgery");
        tokenResponse.EnsureSuccessStatusCode();
        var token = (await tokenResponse.Content.ReadFromJsonAsync<AntiforgeryToken>(TestJson.Options))!.Token;
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Cookie", $"{cookie}; {CookiePair(tokenResponse, "dmcl.csrf=")}");
        client.DefaultRequestHeaders.Add(AntiforgeryHeader, token);
        return new TestDm(client, cookie);
    }

    private static string CookiePair(HttpResponseMessage response, string prefix) =>
        response.Headers.GetValues("Set-Cookie")
            .Select(header => header.Split(';')[0])
            .Single(pair => pair.StartsWith(prefix, StringComparison.Ordinal));
}
