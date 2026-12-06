// Suivi du test fermé Google Play : installations actives par jour, et série de jours consécutifs
// à 12 appareils ou plus (le seuil demandé par Google : 12 testeurs pendant 14 jours).
//
//   node scripts/play-testers.mjs                 → 20 derniers jours, lus dans le bucket Google Cloud Storage de la Play Console
//   node scripts/play-testers.mjs --days 30       → autre durée
//   node scripts/play-testers.mjs --file x.csv    → lit un export déjà téléchargé (UTF-16 ou UTF-8), sans rien appeler
//
// C'est une ESTIMATION : le fichier « installs » compte les appareils avec l'appli installée, tous canaux
// confondus (test fermé, production…), avec 1 à 2 jours de retard. Le compteur de la Play Console fait foi.
//
// Réglages : le bucket (Play Console → Télécharger les rapports → Statistiques → « Copier l'URI Cloud Storage »,
// de la forme gs://pubsite_prod_rev_0123456789) dans PLAY_BUCKET ou après --bucket. La clé du compte de service
// est la même que pour play-listings (voir play-api.mjs) ; ce compte doit avoir, dans Utilisateurs et
// autorisations, la permission « Afficher les informations sur l'application et télécharger les rapports en masse ».
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PACKAGE = 'fr.dinolearn.app';
const THRESHOLD = 12;
const NEEDED_DAYS = 14;

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const days = Number(arg('--days') ?? 20);

/** Texte d'un CSV de la Play Console : UTF-16 (avec BOM) ou UTF-8. */
function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le');
  return buffer.toString('utf8').replace(/^﻿/, '');
}

/** Découpe une ligne CSV (guillemets doubles possibles). */
const cells = (line) => [...line.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => m[2] ?? m[1]);

/** CSV → { 'AAAA-MM-JJ': installations actives }. */
function parse(text) {
  const [head, ...rows] = text.split(/\r?\n/).filter(Boolean);
  const cols = cells(head);
  const dateCol = cols.indexOf('Date');
  const activeCol = cols.indexOf('Active Device Installs');
  if (dateCol < 0 || activeCol < 0) throw new Error(`Colonnes introuvables dans le CSV (reçu : ${cols.join(' | ')})`);
  const out = {};
  for (const row of rows) { const c = cells(row); out[c[dateCol]] = Number(c[activeCol]); }
  return out;
}

async function accessToken() {
  const keyPath = process.env.PLAY_KEY ?? join(homedir(), '.config/dinolearn/play-key.json');
  if (!existsSync(keyPath)) throw new Error(`Clé du compte de service introuvable : ${keyPath}`);
  const key = JSON.parse(readFileSync(keyPath, 'utf8'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/devstorage.read_only',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(body).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${signature}` }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`Connexion refusée : ${JSON.stringify(json)}`);
  return json.access_token;
}

async function download(bucket, month, token) {
  const object = encodeURIComponent(`stats/installs/installs_${PACKAGE}_${month}_overall.csv`);
  const res = await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${object}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return {}; // pas encore de fichier pour ce mois
  if (!res.ok) throw new Error(`Lecture du bucket refusée (${res.status}) : ${(await res.text()).slice(0, 300)}\nVérifier le nom du bucket et la permission « télécharger les rapports en masse » du compte de service.`);
  return parse(decode(Buffer.from(await res.arrayBuffer())));
}

const ymd = (d) => d.toISOString().slice(0, 10);

let data = {};
const file = arg('--file');
if (file) {
  data = parse(decode(readFileSync(file)));
} else {
  const bucket = (arg('--bucket') ?? process.env.PLAY_BUCKET ?? '').replace(/^gs:\/\//, '').replace(/\/$/, '');
  if (!bucket) {
    console.error('Bucket manquant : --bucket gs://pubsite_prod_rev_… ou variable PLAY_BUCKET (Play Console → Télécharger les rapports → Statistiques).');
    process.exit(1);
  }
  const token = await accessToken();
  const months = new Set();
  for (let i = 0; i < days; i++) months.add(ymd(new Date(Date.now() - i * 864e5)).slice(0, 7).replace('-', ''));
  for (const month of months) Object.assign(data, await download(bucket, month, token));
}

// Les derniers jours, du plus ancien au plus récent.
const list = [];
for (let i = days - 1; i >= 0; i--) {
  const day = ymd(new Date(Date.now() - i * 864e5));
  list.push([day, data[day]]);
}

console.log(`Installations actives de ${PACKAGE} (seuil ${THRESHOLD}, ${NEEDED_DAYS} jours de suite) :\n`);
for (const [day, n] of list) {
  const bar = n === undefined ? '' : '█'.repeat(Math.min(n, 40));
  const flag = n === undefined ? 'pas encore de donnée' : n >= THRESHOLD ? '✓' : '✗ sous le seuil';
  console.log(`  ${day}  ${String(n ?? '–').padStart(3)}  ${bar.padEnd(40)} ${flag}`);
}

// Série en cours : jours consécutifs à ≥ 12, en partant du dernier jour qui a une donnée.
const known = list.filter(([, n]) => n !== undefined);
let streak = 0;
for (let i = known.length - 1; i >= 0 && known[i][1] >= THRESHOLD; i--) streak++;
const last = known.at(-1);
console.log(`\nDernière donnée : ${last ? `${last[0]} (${last[1]} appareils)` : 'aucune'}`);
console.log(`Série en cours à ${THRESHOLD}+ : ${streak} jour(s) sur ${NEEDED_DAYS}${streak >= NEEDED_DAYS ? ' → seuil atteint (à confirmer dans la Play Console)' : ` → encore ${NEEDED_DAYS - streak} jour(s)`}`);
if (last && last[1] < THRESHOLD) console.log('Attention : sous 12 appareils actuellement, la série repart de zéro.');
