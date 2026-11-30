using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.Metadata;

namespace DmCompanionLive.Api.Auth;

/// <summary>
/// Antiforgery for the DM's cookie session. Every state-changing <c>/api</c> request made with the DM
/// cookie must carry the request token in <see cref="HeaderName"/>, unless its endpoint opts out with
/// <c>DisableAntiforgery()</c>. The auth cookie's SameSite=Lax (<c>dmcl.auth</c>; the csrf cookie is
/// Strict), JSON-only bodies and no CORS already block cross-site form posts; this is defence in
/// depth against future changes (a form endpoint, a CORS policy).
/// </summary>
public static class DmAntiforgery
{
    public const string HeaderName = "X-CSRF-TOKEN";
    public const string CookieName = "dmcl.csrf";
    public const string ErrorCode = "Antiforgery";

    public static IServiceCollection AddDmAntiforgery(this IServiceCollection services, IHostEnvironment environment) =>
        services.AddAntiforgery(options =>
        {
            options.HeaderName = HeaderName;
            options.Cookie.Name = CookieName;
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;
        });

    /// <summary>Must run after authentication and authorization (it needs the user and the endpoint).</summary>
    public static IApplicationBuilder UseDmAntiforgery(this IApplicationBuilder app) =>
        app.UseMiddleware<DmAntiforgeryMiddleware>();

    private sealed class DmAntiforgeryMiddleware(RequestDelegate next, IAntiforgery antiforgery, IProblemDetailsService problems)
    {
        public async Task InvokeAsync(HttpContext context)
        {
            if (RequiresToken(context))
            {
                try
                {
                    await antiforgery.ValidateRequestAsync(context);
                }
                catch (AntiforgeryValidationException)
                {
                    context.Response.StatusCode = StatusCodes.Status400BadRequest;
                    await problems.WriteAsync(new ProblemDetailsContext
                    {
                        HttpContext = context,
                        ProblemDetails =
                        {
                            Title = ErrorCode,
                            Detail = "The antiforgery token is missing or invalid. Fetch a new one and retry.",
                            Status = StatusCodes.Status400BadRequest,
                            Extensions = { ["code"] = ErrorCode },
                        },
                    });
                    return;
                }
            }

            await next(context);
        }

        private static bool RequiresToken(HttpContext context)
        {
            var method = context.Request.Method;
            return !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method)
                    || HttpMethods.IsOptions(method) || HttpMethods.IsTrace(method))
                && context.Request.Path.StartsWithSegments("/api")
                && context.User.HasClaim(AppClaims.Role, AppClaims.DmRole)
                && context.GetEndpoint()?.Metadata.GetMetadata<IAntiforgeryMetadata>() is not { RequiresValidation: false };
        }
    }
}
