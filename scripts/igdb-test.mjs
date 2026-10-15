// Test de l'API IGDB : cherche un jeu et affiche ce dont la section « top 10 » a besoin
// (titre, plateforme, année, éditeur, développeur et son logo, jaquette).
//
//   node scripts/igdb-test.mjs "Metal Gear Solid"

import { igdb, imageUrl, loadCredentials } from './igdb-client.mjs'

const query = (process.argv[2] ?? 'Metal Gear Solid').replace(/"/g, '')

// Vérification du fichier d'identifiants, sans jamais afficher les valeurs
const { id, secret } = loadCredentials()
console.log(`Identifiants : Client ID ${id.length} caractères, secret ${secret.length} caractères`)
if (/[\s"']/.test(id + secret)) console.log('  ⚠ espaces ou guillemets dans une valeur : à retirer')

const games = await igdb(
  'games',
  `search "${query}";
   fields name, slug, first_release_date, game_type.type,
     platforms.abbreviation, platforms.name,
     release_dates.y, release_dates.platform.abbreviation,
     cover.image_id, cover.width, cover.height,
     involved_companies.developer, involved_companies.publisher,
     involved_companies.company.name, involved_companies.company.logo.image_id,
     involved_companies.company.logo.width, involved_companies.company.logo.height,
     artworks.image_id, artworks.width, artworks.height;
   limit 6;`
)

const year = (t) => (t ? new Date(t * 1000).getUTCFullYear() : '?')
const names = (list, flag) =>
  (list ?? []).filter((c) => c[flag]).map((c) => c.company?.name).filter(Boolean).join(', ') || '—'

console.log(`\n« ${query} » : ${games.length} résultat(s)\n`)
for (const g of games) {
  console.log(`#${g.id}  ${g.name}  (${g.game_type?.type ?? 'type ?'}, ${year(g.first_release_date)})`)
  console.log(`     plateformes : ${(g.platforms ?? []).map((p) => p.abbreviation ?? p.name).join(', ') || '—'}`)
  console.log(`     développeur : ${names(g.involved_companies, 'developer')}   éditeur : ${names(g.involved_companies, 'publisher')}`)
}

// Contrôle de bout en bout sur le premier résultat qui a une jaquette : les images se chargent-elles ?
const g = games.find((x) => x.cover?.image_id)
if (g) {
  const dev = (g.involved_companies ?? []).find((c) => c.developer && c.company?.logo?.image_id)
  const checks = [
    ['jaquette 1080p', imageUrl('1080p', g.cover.image_id)],
    ...(dev ? [[`logo de ${dev.company.name}`, imageUrl('logo_med', dev.company.logo.image_id, 'png')]] : []),
    ...(g.artworks?.[0] ? [['artwork paysage 1080p', imageUrl('1080p', g.artworks[0].image_id)]] : []),
  ]
  console.log(`\nImages de « ${g.name} » :`)
  for (const [label, url] of checks) {
    const r = await fetch(url, { method: 'HEAD' })
    console.log(`  ${label} : HTTP ${r.status}, ${r.headers.get('content-type')}, ${r.headers.get('content-length') ?? '?'} octets\n    ${url}`)
  }
  console.log(`  dimensions déclarées : jaquette ${g.cover.width}×${g.cover.height}` +
    (dev ? `, logo ${dev.company.logo.width}×${dev.company.logo.height}` : ', pas de logo de développeur') +
    (g.artworks?.[0] ? `, artwork ${g.artworks[0].width}×${g.artworks[0].height}` : ', pas d\'artwork'))
}
