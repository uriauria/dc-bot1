const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
} = require("discord.js");
const fs = require("fs");

// ── Config ────────────────────────────────────────────────────────────────────
const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const DATA_FILE = "./data.json"; // persists owe balances

// ── Persistent data helpers ───────────────────────────────────────────────────
function loadData() {
  if (!fs.existsSync(DATA_FILE)) return { owe: {} };
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}
function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// ── Slash command definitions ─────────────────────────────────────────────────
const commands = [
  new SlashCommandBuilder()
    .setName("qd")
    .setDescription("Start a giveaway that fires at a random time (repeats N times)")
    .addIntegerOption((o) =>
      o
        .setName("amountmoney")
        .setDescription("Prize money per giveaway ($)")
        .setRequired(true)
        .setMinValue(1)
    )
    .addIntegerOption((o) =>
      o
        .setName("times")
        .setDescription("How many giveaways to run")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(20)
    ),

  new SlashCommandBuilder()
    .setName("owe")
    .setDescription("Check how much you are owed, or let admins remove an amount")
    .addStringOption((o) =>
      o
        .setName("action")
        .setDescription("leave blank to check balance; use 'remove' to deduct (admin only)")
        .setRequired(false)
        .addChoices({ name: "remove", value: "remove" })
    )
    .addUserOption((o) =>
      o
        .setName("user")
        .setDescription("(Admin) Which user to deduct from")
        .setRequired(false)
    )
    .addIntegerOption((o) =>
      o
        .setName("amount")
        .setDescription("(Admin) Amount to remove from owe balance")
        .setRequired(false)
        .setMinValue(1)
    ),
].map((c) => c.toJSON());

// ── Register commands ─────────────────────────────────────────────────────────
async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  console.log("🔄  Registering slash commands...");
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log("✅  Slash commands registered globally.");
}

// ── Bot client ────────────────────────────────────────────────────────────────
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once("ready", () => {
  console.log(`🤖  Logged in as ${client.user.tag}`);
});

// ── Active giveaways tracker ──────────────────────────────────────────────────
// Map<channelId, { remaining, amount, timeouts }>
const activeGiveaways = new Map();

// ── Giveaway logic ────────────────────────────────────────────────────────────
/**
 * Schedules one giveaway round.  After it fires, if more rounds remain it
 * schedules the next one recursively.
 */
function scheduleGiveaway(channel, amount, roundsLeft, totalRounds) {
  // Random delay: 30 seconds – 10 minutes
  const delayMs = Math.floor(Math.random() * (60 * 60 * 1000 - 10 * 60 * 1000) + 10 * 60 * 1000);
  const delayDisplay = Math.round(delayMs / 60_000);

  const currentRound = totalRounds - roundsLeft + 1;

  const announceDuration = 30; // seconds users have to react after it fires
  const reactionEmoji = "🎉";

  // Announce upcoming giveaway
  const upcomingEmbed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`⏳  Giveaway #${currentRound} of ${totalRounds} incoming!`)
    .setDescription(
      `A **$${amount}** giveaway will drop in about **${delayDisplay} min**.\nStay alert!`
    )
    .setFooter({ text: "Giveaway Bot • random drop" })
    .setTimestamp();

  channel.send({ embeds: [upcomingEmbed] });

  const timeout = setTimeout(async () => {
    // Fire giveaway
    const giveawayEmbed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle(`🎊  GIVEAWAY DROP  — $${amount}`)
      .setDescription(
        `React with ${reactionEmoji} in the next **${announceDuration} seconds** to enter!\n\n` +
          `Round **${currentRound}** of **${totalRounds}**`
      )
      .setFooter({ text: "First valid reactor wins!" })
      .setTimestamp();

    const msg = await channel.send({ embeds: [giveawayEmbed] });
    await msg.react(reactionEmoji);

    // Collect reactions for announceDuration seconds
    const filter = (reaction, user) =>
      reaction.emoji.name === reactionEmoji && !user.bot;

    try {
      const collected = await msg.awaitReactions({
        filter,
        max: 1,
        time: announceDuration * 1000,
        errors: ["time"],
      });

      const winner = collected.first().users.cache.find((u) => !u.bot);

      if (winner) {
        // Add to owe balance
        const data = loadData();
        if (!data.owe[winner.id]) data.owe[winner.id] = 0;
        data.owe[winner.id] += amount;
        saveData(data);

        const winEmbed = new EmbedBuilder()
          .setColor(0x6366f1)
          .setTitle(`🏆  We have a winner!`)
          .setDescription(
            `Congrats <@${winner.id}>! You won **$${amount}**!\n` +
              `Your total owed balance is now **$${data.owe[winner.id]}**.\n\n` +
              `An admin will pay you out and use \`/owe remove\` to clear the balance.`
          )
          .setTimestamp();

        channel.send({ embeds: [winEmbed] });
      }
    } catch {
      // No one reacted in time
      const noWinEmbed = new EmbedBuilder()
        .setColor(0xef4444)
        .setTitle(`😢  No winner for round ${currentRound}`)
        .setDescription("No one reacted in time. The prize is forfeited for this round.")
        .setTimestamp();
      channel.send({ embeds: [noWinEmbed] });
    }

    // Schedule next round if any remain
    if (roundsLeft - 1 > 0) {
      scheduleGiveaway(channel, amount, roundsLeft - 1, totalRounds);
    } else {
      const doneEmbed = new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle("✅  All giveaway rounds complete!")
        .setDescription(`All **${totalRounds}** rounds of **$${amount}** giveaways have finished.`)
        .setTimestamp();
      channel.send({ embeds: [doneEmbed] });
      activeGiveaways.delete(channel.id);
    }
  }, delayMs);

  // Track so we could cancel in future if needed
  if (!activeGiveaways.has(channel.id)) {
    activeGiveaways.set(channel.id, []);
  }
  activeGiveaways.get(channel.id).push(timeout);
}

// ── Interaction handler ───────────────────────────────────────────────────────
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  // ── /qd ──────────────────────────────────────────────────────────────────
  if (interaction.commandName === "qd") {
    const amount = interaction.options.getInteger("amountmoney");
    const times = interaction.options.getInteger("times");

    const startEmbed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle("🎰  Giveaway Series Started!")
      .addFields(
        { name: "💵 Prize per round", value: `$${amount}`, inline: true },
        { name: "🔁 Total rounds", value: `${times}`, inline: true },
        {
          name: "⏱️ Timing",
          value: "Each round fires after a random delay (30s – 10min)",
          inline: false,
        },
        {
          name: "📋 How to win",
          value: `React with 🎉 when the drop message appears!\nWinnings are tracked via \`/owe\`.`,
          inline: false,
        }
      )
      .setFooter({ text: `Started by ${interaction.user.tag}` })
      .setTimestamp();

    await interaction.reply({ embeds: [startEmbed] });
    scheduleGiveaway(interaction.channel, amount, times, times);
  }

  // ── /owe ──────────────────────────────────────────────────────────────────
  if (interaction.commandName === "owe") {
    const action = interaction.options.getString("action");
    const data = loadData();

    // Admin remove
    if (action === "remove") {
      const isAdmin =
        interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
        interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);

      if (!isAdmin) {
        return interaction.reply({
          content: "❌ Only admins can remove owe balances.",
          ephemeral: true,
        });
      }

      const targetUser = interaction.options.getUser("user");
      const removeAmount = interaction.options.getInteger("amount");

      if (!targetUser || !removeAmount) {
        return interaction.reply({
          content: "❌ Please provide both `user` and `amount` when using `remove`.",
          ephemeral: true,
        });
      }

      const currentBalance = data.owe[targetUser.id] || 0;
      if (currentBalance === 0) {
        return interaction.reply({
          content: `ℹ️ <@${targetUser.id}> has no outstanding balance.`,
          ephemeral: true,
        });
      }

      const deducted = Math.min(removeAmount, currentBalance);
      data.owe[targetUser.id] = currentBalance - deducted;
      if (data.owe[targetUser.id] === 0) delete data.owe[targetUser.id];
      saveData(data);

      const removeEmbed = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle("💸  Balance Updated")
        .setDescription(
          `Removed **$${deducted}** from <@${targetUser.id}>'s balance.\n` +
            `Remaining owe: **$${data.owe[targetUser.id] || 0}**`
        )
        .setFooter({ text: `Actioned by ${interaction.user.tag}` })
        .setTimestamp();

      return interaction.reply({ embeds: [removeEmbed] });
    }

    // Check own balance
    const balance = data.owe[interaction.user.id] || 0;
    const balanceEmbed = new EmbedBuilder()
      .setColor(balance > 0 ? 0x6366f1 : 0x64748b)
      .setTitle("💰  Your Owe Balance")
      .setDescription(
        balance > 0
          ? `You are owed **$${balance}**.\nAn admin will pay you out soon!`
          : `You have no outstanding balance. Go win a giveaway! 🎉`
      )
      .setFooter({ text: `Requested by ${interaction.user.tag}` })
      .setTimestamp();

    return interaction.reply({ embeds: [balanceEmbed], ephemeral: true });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
(async () => {
  await registerCommands();
  await client.login(TOKEN);
})();
