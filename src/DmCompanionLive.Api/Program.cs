using System.Threading.RateLimiting;
using System.Text.Json.Serialization;
using DmCompanionLive.Api.Auth;
using DmCompanionLive.Api.Errors;
using DmCompanionLive.Api.Features.Auth;
using DmCompanionLive.Api.Features.Combat;
using DmCompanionLive.Api.Features.Monsters;
using DmCompanionLive.Api.Features.Sessions;
using DmCompanionLive.Api.Features.Srd;
using DmCompanionLive.Api.Features.Tables;
using DmCompanionLive.Api.Hosting;
using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Infrastructure;
using DmCompanionLive.Infrastructure.Persistence;
using DmCompanionLive.Infrastructure.Srd;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Postgres")
    ?? throw new InvalidOperationException("Missing connection string 'Postgres'.");

builder.Services.AddInfrastructure(connectionString);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    // A null or missing value for a non-nullable member is a 400, never a NullReferenceException (500).
    options.SerializerOptions.RespectNullableAnnotations = true;
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
    // Numbers are numbers: "5" is rejected, and the OpenAPI document says "integer" instead of ["integer","string"].
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
});
builder.Services.AddSingleton<IJoinCodeGenerator, RandomJoinCodeGenerator>();
builder.Services.AddOpenApi(options =>
{
    options.AddSchemaTransformer<RequiredMembersSchemaTransformer>();
    options.AddDocumentTransformer<HubContractDocumentTransformer>();
});
builder.Services.AddDmAuthentication(builder.Environment, builder.Configuration);
builder.Services.AddDmAntiforgery(builder.Environment);
var joinPermits = builder.Configuration.GetValue("RateLimiting:JoinPermitsPerMinute", 10);
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // Per client address. Behind a reverse proxy this needs ForwardedHeaders (Plan 5b).
    options.AddPolicy(JoinSessionEndpoint.RateLimitPolicy, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = joinPermits, Window = TimeSpan.FromMinutes(1) }));
});
builder.Services
    .AddSignalR()
    .AddJsonProtocol(options =>
    {
        // Same shapes as the REST API: enums as names, nulls in non-nullable members rejected.
        options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.PayloadSerializerOptions.RespectNullableAnnotations = true;
    });
builder.Services.AddSingleton<SessionPresence>();
builder.Services.AddSingleton<CombatBroadcaster>();
builder.Services.AddScoped<CombatCommandRunner>();
builder.Services.AddScoped<MonsterSources>();
builder.Services.AddSingleton<IDiceRoller, RandomDiceRoller>();
builder.Services.AddHealthChecks().AddDbContextCheck<AppDbContext>("database");

var app = builder.Build();

// Load the SRD catalogue now: a missing or broken resource must stop the app, not its first search.
app.Services.GetRequiredService<ISrdCatalog>();

if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSpaStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseDmAntiforgery();
app.UseRateLimiter();

app.MapOpenApi();
app.MapScalarApiReference();
app.MapHealthChecks("/health");

var providers = new AuthEndpoints.AuthProvidersResponse(
    Google: AuthSetup.IsGoogleConfigured(app.Configuration),
    Dev: AuthSetup.IsDevLoginEnabled(app.Environment, app.Configuration));
if (providers.Dev)
{
    app.MapDevLogin();
}

app.MapAuth(providers);
app.MapTables();
app.MapSessions();
app.MapJoinSession();
app.MapSrd();
app.MapFavorites();
app.MapMonsterTemplates();
// A guest connection closes when its token expires (and a DM's when the cookie does).
app.MapHub<CombatHub>("/hubs/combat", options => options.CloseOnAuthenticationExpiration = true);
app.MapSpaFallback();

app.Run();

public partial class Program;
