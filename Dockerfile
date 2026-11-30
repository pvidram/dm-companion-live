# syntax=docker/dockerfile:1

# 1. Web app: Vite writes the build into the API's wwwroot.
FROM node:24 AS web
WORKDIR /repo/web
RUN corepack enable
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

# 2. API: restore first for layer caching, then publish with the web app inside.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /repo
COPY global.json Directory.Build.props ./
COPY src/DmCompanionLive.Domain/DmCompanionLive.Domain.csproj src/DmCompanionLive.Domain/
COPY src/DmCompanionLive.Infrastructure/DmCompanionLive.Infrastructure.csproj src/DmCompanionLive.Infrastructure/
COPY src/DmCompanionLive.Api/DmCompanionLive.Api.csproj src/DmCompanionLive.Api/
RUN dotnet restore src/DmCompanionLive.Api/DmCompanionLive.Api.csproj
COPY src/ src/
COPY --from=web /repo/src/DmCompanionLive.Api/wwwroot src/DmCompanionLive.Api/wwwroot
RUN dotnet publish src/DmCompanionLive.Api/DmCompanionLive.Api.csproj -c Release --no-restore -o /app

# 3. Runtime: chiseled-extra (no shell, non-root). The "extra" flavour ships ICU: plain chiseled runs in
# globalization-invariant mode, where string.Normalize does nothing and accent-insensitive SRD search breaks.
# Health is checked by the orchestrator, not a HEALTHCHECK.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra AS final
WORKDIR /app
COPY --from=build /app ./
COPY LICENSE NOTICE.md /app/licenses/
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "DmCompanionLive.Api.dll"]
