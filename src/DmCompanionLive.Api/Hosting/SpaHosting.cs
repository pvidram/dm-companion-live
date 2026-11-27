using Microsoft.Extensions.FileProviders;

namespace DmCompanionLive.Api.Hosting;

/// <summary>
/// Serves the built web app (<c>web/</c> builds into <c>wwwroot</c>) and answers client routes with
/// <c>index.html</c>. Server routes never fall back to the shell.
/// </summary>
public static class SpaHosting
{
    /// <summary>Optional folder that replaces <c>wwwroot</c> (used by tests).</summary>
    public const string RootPathKey = "Spa:RootPath";

    private static readonly string[] ServerPrefixes =
        ["/api", "/hubs", "/dev", "/openapi", "/scalar", "/health", "/signin-google"];

    public static WebApplication UseSpaStaticFiles(this WebApplication app)
    {
        app.UseStaticFiles(new StaticFileOptions { FileProvider = Files(app) });
        return app;
    }

    public static WebApplication MapSpaFallback(this WebApplication app)
    {
        var files = Files(app);
        app.MapFallback("{*path:nonfile}", (HttpContext http) =>
        {
            var method = http.Request.Method;
            var index = files.GetFileInfo("index.html");
            if (!(HttpMethods.IsGet(method) || HttpMethods.IsHead(method)) || IsServerPath(http.Request.Path) || !index.Exists)
            {
                return Results.NotFound();
            }

            http.Response.Headers.CacheControl = "no-cache";
            return Results.Stream(index.CreateReadStream(), "text/html; charset=utf-8");
        }).ExcludeFromDescription();
        return app;
    }

    public static bool IsServerPath(PathString path) =>
        ServerPrefixes.Any(prefix => path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));

    private static IFileProvider Files(WebApplication app) =>
        app.Configuration[RootPathKey] is { Length: > 0 } root
            ? new PhysicalFileProvider(Path.GetFullPath(root))
            : app.Environment.WebRootFileProvider;
}
