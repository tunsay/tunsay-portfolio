// Accès à l'API IGDB (propriété de Twitch) depuis un script Node.
//
// IGDB refuse les appels depuis un navigateur (CORS) et exige un secret : on
// l'interroge donc uniquement depuis des scripts, jamais depuis le site.
//
// Identifiants (jamais affichés, jamais dans le code du site) :
//   - en local : scripts/igdb.env (ignoré par git, modèle : igdb.env.example)
//   - sur GitHub Actions : variables d'environnement IGDB_CLIENT_ID et
//     IGDB_CLIENT_SECRET, alimentées par les « secrets » du dépôt

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENV_FILE = resolve(dirname(fileURLToPath(import.meta.url)), 'igdb.env')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Lit scripts/igdb.env : lignes CLE=valeur, commentaires # ignorés, guillemets tolérés. */
function readEnvFile() {
  if (!existsSync(ENV_FILE)) return {}
  const env = {}
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#') || !t.includes('=')) continue
    const i = t.indexOf('=')
    env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return env
}

export function loadCredentials() {
  const file = readEnvFile()
  const id = process.env.IGDB_CLIENT_ID || file.IGDB_CLIENT_ID
  const secret = process.env.IGDB_CLIENT_SECRET || file.IGDB_CLIENT_SECRET
  const missing = [!id && 'IGDB_CLIENT_ID', !secret && 'IGDB_CLIENT_SECRET'].filter(Boolean)
  if (missing.length) {
    throw new Error(`Identifiant(s) manquant(s) : ${missing.join(', ')} (renseigner scripts/igdb.env)`)
  }
  return { id, secret }
}

let cached = null

/** Jeton d'application Twitch (« client credentials »), valable environ 60 jours. */
export async function getToken() {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value
  const { id, secret } = loadCredentials()
  const res = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    throw new Error(`Twitch a refusé la demande de jeton (HTTP ${res.status}) : ${data.message ?? 'réponse inattendue'}`)
  }
  cached = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
  return cached.value
}

/** Requête Apicalypse sur un endpoint IGDB (ex. « games »). Limite d'IGDB : 4 requêtes par seconde. */
export async function igdb(endpoint, body, attempt = 0) {
  const { id } = loadCredentials()
  const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: {
      'Client-ID': id,
      Authorization: `Bearer ${await getToken()}`,
      Accept: 'application/json',
      'Content-Type': 'text/plain',
    },
    body,
  })
  if (res.status === 429 && attempt < 3) {
    await sleep(1200)
    return igdb(endpoint, body, attempt + 1)
  }
  if (!res.ok) throw new Error(`IGDB /${endpoint} : HTTP ${res.status} ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

/** URL d'une image IGDB (jaquette, logo, artwork…) : tailles t_cover_big, t_logo_med, t_720p, t_1080p… */
export const imageUrl = (size, imageId, ext = 'jpg') =>
  `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.${ext}`
