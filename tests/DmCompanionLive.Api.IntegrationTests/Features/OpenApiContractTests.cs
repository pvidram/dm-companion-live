using System.Text.Json;
using System.Text.Json.Nodes;
using DmCompanionLive.Api.IntegrationTests.Infrastructure;

namespace DmCompanionLive.Api.IntegrationTests.Features;

/// <summary>
/// The web client's types are generated from the committed <c>web/openapi.json</c>. Run with
/// <c>UPDATE_OPENAPI=1</c> to rewrite it from the live document, then <c>pnpm --dir web api:types</c>.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class OpenApiContractTests(PostgresFixture postgres)
{
    private const string UpdateVariable = "UPDATE_OPENAPI";

    [Fact]
    public async Task The_document_matches_the_contract_committed_for_the_web_client()
    {
        var live = await LiveDocumentAsync();
        var path = Path.Combine(RepositoryRoot(), "web", "openapi.json");
        if (Environment.GetEnvironmentVariable(UpdateVariable) == "1")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, live.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
        }

        File.Exists(path).Should().BeTrue($"run the tests once with {UpdateVariable}=1 to create web/openapi.json");
        var committed = JsonNode.Parse(await File.ReadAllTextAsync(path));
        JsonNode.DeepEquals(live, committed).Should().BeTrue(
            $"web/openapi.json is stale: rerun with {UpdateVariable}=1, then `pnpm --dir web api:types`");
    }

    [Fact]
    public async Task Members_are_required_unless_nullable_and_numbers_are_plain_integers()
    {
        var document = await LiveDocumentAsync();

        var table = Resolve(document, Json(document, "/api/tables", "get")["items"]!);
        table["required"]!.AsArray().Select(n => n!.GetValue<string>())
            .Should().BeEquivalentTo("id", "name", "characterCount");
        table["properties"]!["characterCount"]!["type"]!.GetValue<string>().Should().Be("integer");

        var template = Resolve(document, Json(document, "/api/monsters/templates/{id}", "get"));
        template["required"]!.AsArray().Select(n => n!.GetValue<string>())
            .Should().Contain(["id", "name", "maxHp", "ac", "initiativeBonus", "notes"]).And.NotContain("hpFormula");
    }

    private static JsonNode Json(JsonObject document, string path, string method) =>
        document["paths"]![path]![method]!["responses"]!["200"]!["content"]!["application/json"]!["schema"]!;

    private static JsonObject Resolve(JsonObject document, JsonNode schema)
    {
        var reference = schema["$ref"]?.GetValue<string>();
        return reference is null
            ? schema.AsObject()
            : document["components"]!["schemas"]![reference.Split('/')[^1]]!.AsObject();
    }

    private async Task<JsonObject> LiveDocumentAsync()
    {
        var json = await postgres.Factory.CreateHttpsClient().GetStringAsync("/openapi/v1.json");
        var document = JsonNode.Parse(json)!.AsObject();
        document.Remove("servers"); // depends on the host that served the document
        return document;
    }

    private static string RepositoryRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "DmCompanionLive.slnx")))
            {
                return directory.FullName;
            }
        }

        throw new InvalidOperationException("Repository root (DmCompanionLive.slnx) not found.");
    }
}
