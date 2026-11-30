using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DmCompanionLive.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ClaimedByName : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClaimedByName",
                table: "combatants",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ClaimedByName",
                table: "combatants");
        }
    }
}
