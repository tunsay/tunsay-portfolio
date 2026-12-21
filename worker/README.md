# Cloudflare Worker — Vérification Turnstile pour les coordonnées

Ce Worker évite d'exposer `email` et `phone` dans le bundle JavaScript du portfolio.
Il vérifie le token Cloudflare Turnstile côté serveur avant de renvoyer les coordonnées.

## Déploiement

1. Se connecter à Cloudflare :
   ```bash
   cd worker
   npx wrangler login
   ```
2. Renseigner les secrets (jamais commités) :
   ```bash
   npx wrangler secret put TURNSTILE_SECRET_KEY
   npx wrangler secret put CONTACT_EMAIL
   npx wrangler secret put CONTACT_PHONE
   ```
   *(Le téléphone est optionnel.)*
3. Déployer :
   ```bash
   npx wrangler deploy
   ```
4. Copier l'URL obtenue (ex. `https://tunsay-portfolio-contact.<sous-domaine>.workers.dev`) dans :
   - le secret GitHub Actions `REACT_APP_CONTACT_API_URL`
   - votre `.env.local` pour le développement local

## Test local

```bash
cd worker
npx wrangler dev
```
*(Pensez à ajouter `http://localhost:3000` dans `ALLOWED_ORIGINS` en dev si besoin.)*
