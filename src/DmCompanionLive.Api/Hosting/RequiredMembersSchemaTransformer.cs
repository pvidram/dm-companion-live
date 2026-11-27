using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Marks every property that cannot be null as required, so the generated TypeScript types say
/// <c>name: string</c> rather than <c>name?: string</c>. Nullable members (<c>string?</c>) stay optional.
/// </summary>
internal sealed class RequiredMembersSchemaTransformer : IOpenApiSchemaTransformer
{
    public Task TransformAsync(OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        if (schema.Properties is not { Count: > 0 } properties)
        {
            return Task.CompletedTask;
        }

        schema.Required ??= new HashSet<string>();
        foreach (var (name, property) in properties)
        {
            if (IsNullable(property) || IsNullableMember(context, name))
            {
                // The serializer already lists constructor parameters without a default as required.
                schema.Required.Remove(name);
            }
            else
            {
                schema.Required.Add(name);
            }
        }

        return Task.CompletedTask;
    }

    // The nullable type marker is applied to the property schema after this transformer sees the parent,
    // so the CLR metadata is the reliable source.
    private static bool IsNullableMember(OpenApiSchemaTransformerContext context, string schemaName) =>
        context.JsonTypeInfo.Properties.FirstOrDefault(p => p.Name == schemaName) is { IsGetNullable: true };

    private static bool IsNullable(IOpenApiSchema property) =>
        property is OpenApiSchema inline
        && ((inline.Type is { } type && type.HasFlag(JsonSchemaType.Null))
            || inline.OneOf?.Any(s => s.Type is { } t && t.HasFlag(JsonSchemaType.Null)) == true
            || inline.AnyOf?.Any(s => s.Type is { } t && t.HasFlag(JsonSchemaType.Null)) == true);
}
