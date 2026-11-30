using System.Text.Json.Nodes;
using DmCompanionLive.Api.Features.Combat;
using DmCompanionLive.Domain;
using DmCompanionLive.Domain.Combat;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Adds the types that only travel over the combat hub to the OpenAPI document, so the web client
/// generates them together with the REST types. SignalR has no description format of its own: the hub
/// methods are typed by hand in the client against these components.
/// </summary>
internal sealed class HubContractDocumentTransformer : IOpenApiDocumentTransformer
{
    public const string ErrorCodeSchema = "CombatErrorCode";

    /// <summary>Every hub type is registered by name, nested ones too, so no <c>$ref</c> can dangle.</summary>
    private static readonly Type[] HubTypes =
    [
        typeof(SnapshotResult),
        typeof(CommandResult),
        typeof(LogEntryDto),
        typeof(PlayerView),
        typeof(PlayerCombatantView),
        typeof(HpBand),
        typeof(AddMonsterInput),
        typeof(MonsterSourceInput),
        typeof(CustomMonsterInput),
    ];

    /// <summary>The error codes a hub call can answer: the domain's plus the hub's own.</summary>
    public static IReadOnlyList<string> ErrorCodes { get; } =
        [.. Enum.GetNames<DomainErrorCode>().Concat([CombatErrors.SessionNotFound, CombatErrors.NotJoined]).Distinct()];

    public async Task TransformAsync(
        OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Components ??= new OpenApiComponents();
        foreach (var type in HubTypes)
        {
            var schema = await context.GetOrCreateSchemaAsync(type, null, cancellationToken);
            document.AddComponent(type.Name, schema);
        }

        document.AddComponent(ErrorCodeSchema, new OpenApiSchema
        {
            Type = JsonSchemaType.String,
            Enum = [.. ErrorCodes.Select(code => (JsonNode)JsonValue.Create(code)!)],
        });
    }
}
