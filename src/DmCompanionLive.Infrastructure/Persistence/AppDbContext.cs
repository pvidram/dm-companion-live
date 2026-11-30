using DmCompanionLive.Domain.Combat;
using DmCompanionLive.Domain.Monsters;
using DmCompanionLive.Domain.Tables;
using DmCompanionLive.Domain.Users;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace DmCompanionLive.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<DmUser> Users => Set<DmUser>();
    public DbSet<Table> Tables => Set<Table>();
    public DbSet<CombatSession> Sessions => Set<CombatSession>();
    public DbSet<CombatLogEntry> CombatLog => Set<CombatLogEntry>();

    public DbSet<MonsterTemplate> MonsterTemplates => Set<MonsterTemplate>();
    public DbSet<FavoriteMonster> FavoriteMonsters => Set<FavoriteMonster>();

    /// <summary>ASP.NET Core Data Protection keys: cookies and guest tokens survive restarts and scale to zero.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
}
