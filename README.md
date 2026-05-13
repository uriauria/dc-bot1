# 🎰 Discord Giveaway Bot

A Discord bot with random-timed giveaways and an owe-balance tracking system.

---

## Commands

### `/qd amountmoney: times:`
Starts a giveaway series in the current channel.

| Option | Description |
|---|---|
| `amountmoney` | Prize per giveaway (e.g. `50` = $50) |
| `times` | How many giveaways to run (1–20) |

- Each round fires after a **random delay (30 seconds – 10 minutes)**
- When a giveaway drops, users react with 🎉 to enter
- First reactor wins and the prize is added to their `/owe` balance

---

### `/owe`
Check your own owe balance (how much you've won and haven't been paid yet).

### `/owe action:remove user:@someone amount:50`  *(Admin only)*
Deducts an amount from a user's owe balance after paying them out.
Requires **Administrator** or **Manage Server** permission.

---

## Setup

### 1. Create a Discord Application & Bot
1. Go to https://discord.com/developers/applications
2. Click **New Application**, name it
3. Go to **Bot** → **Add Bot**
4. Under **Token** → **Reset Token** → copy it
5. Under **Privileged Gateway Intents**, enable:
   - **Message Content Intent** *(needed for reactions)*
6. Go to **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: `Send Messages`, `Embed Links`, `Add Reactions`, `Read Message History`
   - Copy the generated URL and invite the bot to your server

### 2. Get your Client ID
In the Developer Portal → **General Information** → copy **Application ID**

### 3. Install dependencies
```bash
npm install
```

### 4. Set environment variables
Create a `.env` file or export these in your shell:

```
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_application_id_here
```

Or inline when running:
```bash
DISCORD_TOKEN=xxx CLIENT_ID=yyy node index.js
```

### 5. Run the bot
```bash
npm start
```

On first run it registers the slash commands globally (may take up to 1 hour to appear in all servers — use guild commands for instant registration during testing).

---

## Data Storage
Owe balances are stored in `data.json` in the same directory. Back this up if you want to persist balances across restarts.

---

## Customising the random delay
In `index.js`, find this line and adjust the range:
```js
const delayMs = Math.floor(Math.random() * (10 * 60 * 1000 - 30_000) + 30_000);
```
Current range: **10 minutes → 1 hour**

## Customising the reaction window
```js
const announceDuration = 30; // seconds users have to react
```
