const { readFile, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');

const TSODING_GUILD_ID = '542264318465671168';
const sourcePath = resolve(__dirname, '../src/guilds.json');
const outputPath = resolve(__dirname, '../src/emoji-list.html');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function getDiscordEmoteUrl(emote) {
  const format = emote.animated ? 'gif' : 'webp';
  return `https://cdn.discordapp.com/emojis/${emote.id}.${format}?size=96&amp;animated=${emote.animated}`;
}

function buildRoutes(guilds) {
  const counts = new Map();
  const routes = new Map();

  for (const guild of guilds) {
    for (const emote of guild.emojis) {
      if (routes.has(emote.id)) continue;
      const key = emote.name.toLowerCase();
      const collisionIndex = counts.get(key) ?? 0;
      counts.set(key, collisionIndex + 1);
      routes.set(emote.id, collisionIndex === 0 ? emote.name : `${emote.name}~${collisionIndex}`);
    }
  }

  return routes;
}

function sortGuilds(a, b) {
  if (a.id === TSODING_GUILD_ID) return -1;
  if (b.id === TSODING_GUILD_ID) return 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

async function main() {
  const guilds = JSON.parse(await readFile(sourcePath, 'utf8'));
  const routes = buildRoutes(guilds);
  const sections = [...guilds].sort(sortGuilds).map(guild => {
    const links = [...guild.emojis]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map(emote => {
        const routeName = routes.get(emote.id) ?? emote.name;
        const alias = routeName === emote.name ? '' : `<span class="alias">route: ${escapeHtml(routeName)}</span>`;
        return `<li><a class="preview" href="/${encodeURIComponent(routeName)}"><img src="${getDiscordEmoteUrl(emote)}" alt="" width="48" height="48" loading="lazy"></a><div><span>${escapeHtml(emote.name)}</span>${alias}<span class="id">${emote.id}</span></div></li>`;
      })
      .join('');
    const icon = guild.icon
      ? `<img class="guild-icon" src="${escapeHtml(guild.icon)}" alt="" width="64" height="64" loading="lazy">`
      : '';
    return `<section><header>${icon}<div><h2>${escapeHtml(guild.name)}</h2><span>${guild.emojis.length} emojis</span></div></header><ul>${links}</ul></section>`;
  }).join('');
  const emojiCount = new Set(guilds.flatMap(guild => guild.emojis.map(emote => emote.id))).size;
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Emoji list</title>
<style>
  body { max-width: 72rem; margin: 2rem auto; padding: 0 1rem; font: 16px/1.5 monospace; }
  section { margin: 3rem 0; }
  header { display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem; }
  h2 { margin: 0; }
  header span { color: #666; }
  .guild-icon { border-radius: 20%; object-fit: cover; }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: .75rem; padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: .75rem; min-width: 0; }
  .preview { display: flex; flex: 0 0 48px; }
  li div { display: flex; min-width: 0; flex-direction: column; overflow-wrap: anywhere; user-select: text; }
  .id { color: #666; font-size: .75rem; }
  .alias { color: #805500; font-size: .75rem; }
  img { object-fit: contain; }
</style>
<h1>Emoji list</h1>
<p>${emojiCount} known emojis from ${guilds.length} servers. Open one by name or ID.</p>
${sections}
</html>`;

  await writeFile(outputPath, html, 'utf8');
  console.log(`Wrote ${emojiCount} emojis from ${guilds.length} guilds to ${outputPath}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
