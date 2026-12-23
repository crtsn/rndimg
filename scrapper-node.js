#!/usr/bin/env node

const { writeFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { loadEnvFile } = require("node:process");

const API_HOST = "https://discord.com/api/v10";
const ANIMATED_STICKER_FORMATS = new Set([2, 3, 4]);

function usage() {
    console.log(`Usage:
  node scrapper-node.js --guild <guild-id> [--output <file>]
  node scrapper-node.js --list-guilds [--output <file>]
  node scrapper-node.js --all-guilds [--output <file>]

Options:
  --guild, -g   Discord guild/server ID
  --list-guilds List accessible guild names, IDs, and icon URLs as JSON
  --all-guilds  Export every accessible guild and its emoji list
  --output, -o  Output JSON file (default: guild-<guild-id>.json)
  --help, -h    Show this help

Authorization is read from TOKEN in the .env file.
The output contains names, IDs, and animation status only. No images are downloaded.`);
}

function parseArgs(argv) {
    const options = {};

    for (let i = 0; i < argv.length; i++) {
        const argument = argv[i];

        if (argument === "--help" || argument === "-h") {
            options.help = true;
            continue;
        }
        if (argument === "--list-guilds") {
            options.listGuilds = true;
            continue;
        }
        if (argument === "--all-guilds") {
            options.allGuilds = true;
            continue;
        }

        const names = {
            "--guild": "guild",
            "-g": "guild",
            "--output": "output",
            "-o": "output"
        };
        const name = names[argument];
        if (!name) {
            throw new Error(`Unknown argument: ${argument}`);
        }

        const value = argv[++i];
        if (!value || value.startsWith("-")) {
            throw new Error(`Missing value for ${argument}`);
        }
        options[name] = value;
    }

    return options;
}

function sortByName(items) {
    return items.sort((a, b) => a.name.localeCompare(b.name, undefined, {
        sensitivity: "base"
    }));
}

async function apiRequest(endpoint, token) {
    const response = await fetch(`${API_HOST}${endpoint}`, {
        headers: {
            Authorization: token
        }
    });

    if (!response.ok) {
        const details = await response.text();
        throw new Error(
            `Discord API returned ${response.status} ${response.statusText}` +
            (details ? `: ${details}` : "")
        );
    }

    return response.json();
}

async function fetchGuild(guildId, token) {
    return apiRequest(`/guilds/${encodeURIComponent(guildId)}`, token);
}

function guildIconUrl(guild) {
    if (!guild.icon) return null;
    const format = guild.icon.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${format}?size=128`;
}

async function fetchGuilds(token) {
    const guilds = await apiRequest("/users/@me/guilds", token);
    return sortByName(guilds.map((guild) => ({
        name: guild.name,
        id: guild.id,
        icon: guildIconUrl(guild)
    })));
}

function metadataFromGuild(guild) {
    return {
        guild: {
            name: guild.name,
            id: guild.id,
            icon: guildIconUrl(guild)
        },
        emojis: sortByName((guild.emojis || []).map((emoji) => ({
            name: emoji.name,
            id: emoji.id,
            animated: Boolean(emoji.animated)
        }))),
        stickers: sortByName((guild.stickers || []).map((sticker) => ({
            name: sticker.name,
            id: sticker.id,
            animated: ANIMATED_STICKER_FORMATS.has(sticker.format_type)
        })))
    };
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
        usage();
        return;
    }

    const modes = [options.guild, options.listGuilds, options.allGuilds].filter(Boolean);
    if (modes.length > 1) {
        throw new Error("Use only one of --guild, --list-guilds, or --all-guilds");
    }
    if (modes.length === 0) {
        throw new Error("Provide --guild <guild-id>, --list-guilds, or --all-guilds");
    }

    loadEnvFile(resolve(".env"));
    const token = process.env.TOKEN;
    if (!token) {
        throw new Error("TOKEN is missing from .env");
    }

    if (options.listGuilds) {
        const guilds = await fetchGuilds(token);
        const json = `${JSON.stringify(guilds, null, 2)}\n`;

        if (options.output) {
            const outputPath = resolve(options.output);
            await writeFile(outputPath, json, "utf8");
            console.log(`Wrote ${guilds.length} guilds to ${outputPath}`);
        } else {
            process.stdout.write(json);
        }
        return;
    }

    if (options.allGuilds) {
        const summaries = await fetchGuilds(token);
        const guilds = [];

        for (const summary of summaries) {
            const metadata = metadataFromGuild(await fetchGuild(summary.id, token));
            guilds.push({
                ...metadata.guild,
                emojis: metadata.emojis
            });
            console.log(`Fetched ${metadata.emojis.length} emojis from ${metadata.guild.name}`);
        }

        const outputPath = resolve(options.output || "guilds.json");
        await writeFile(outputPath, `${JSON.stringify(guilds, null, 2)}\n`, "utf8");
        console.log(`Wrote ${guilds.length} guilds to ${outputPath}`);
        return;
    }

    const guild = await fetchGuild(options.guild, token);
    const metadata = metadataFromGuild(guild);
    const outputPath = resolve(options.output || `guild-${options.guild}.json`);

    await writeFile(outputPath, `${JSON.stringify(metadata, null, 2)}\n`, "utf8");
    console.log(
        `Wrote ${metadata.emojis.length} emojis and ${metadata.stickers.length} stickers to ${outputPath}`
    );
}

main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
});
