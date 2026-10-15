// Cherche chaque jeu du top 10 dans IGDB et liste les entrées candidates, pour
// choisir la bonne (IGDB a une entrée par version : original, port, remaster, compilation…).
//
//   node scripts/igdb-match.mjs

import { igdb } from './igdb-client.mjs'

const TOP = [
  { rank: 1, q: 'Metal Gear Solid 3: Snake Eater', year: 2011 },
  { rank: 2, q: 'Silent Hill 2', year: 2001 },
  { rank: 3, q: 'Final Fantasy IX', year: 2000 },
  { rank: 4, q: "The Legend of Zelda: Majora's Mask", year: 2000 },
  { rank: 5, q: 'Resident Evil 4', year: 2005 },
  { rank: 6, q: 'Castlevania: Symphony of the Night', year: 1997 },
  { rank: 7, q: 'Metroid Prime', year: 2002 },
  { rank: 8, q: 'The Witcher 3: Wild Hunt', year: 2015 },
  { rank: 9, q: 'Elden Ring', year: 2022 },
  { rank: 10, q: 'Mass Effect trilogy', year: null },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const year = (t) => (t ? new Date(t * 1000).getUTCFullYear() : '?')
const who = (list, flag) =>
  (list ?? []).filter((c) => c[flag]).map((c) => c.company?.name).filter(Boolean).join(' / ') || '—'

// Main Game, Bundle, Remake, Remaster, Expanded Game, Port
const TYPES = '(0,3,8,9,10,11)'

for (const t of TOP) {
  const games = await igdb(
    'games',
    `search "${t.q.replace(/"/g, '')}";
     fields name, first_release_date, game_type.type, platforms.abbreviation,
       cover.image_id, involved_companies.developer, involved_companies.publisher,
       involved_companies.company.name, involved_companies.company.logo.image_id;
     where game_type = ${TYPES};
     limit 7;`
  )
  console.log(`\n=== Top ${t.rank} : ${t.q}${t.year ? `  (ta liste : ${t.year})` : ''}`)
  for (const g of games) {
    const dev = (g.involved_companies ?? []).some((c) => c.developer && c.company?.logo?.image_id)
    console.log(
      `  #${g.id} | ${g.name} | ${g.game_type?.type} | ${year(g.first_release_date)} | ` +
        `${(g.platforms ?? []).map((p) => p.abbreviation).join(',') || '—'} | ` +
        `dev: ${who(g.involved_companies, 'developer')} | éd.: ${who(g.involved_companies, 'publisher')} | ` +
        `${g.cover ? 'jaquette' : 'SANS jaquette'}, ${dev ? 'logo dev' : 'sans logo dev'}`
    )
  }
  await sleep(350) // IGDB : 4 requêtes par seconde au maximum
}
