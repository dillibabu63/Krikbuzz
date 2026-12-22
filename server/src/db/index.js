import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { hashPassword } from '../lib/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

export const SEED_MATCHES = [
  {
    id: 'demo',
    title: 'Mumbai Mavericks vs Bengaluru Blazers',
    short_title: 'MM vs BB · T6 Blitz',
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T6 Blitz',
    max_overs: 6,
    max_wickets: 10,
    team_a: 'Mumbai Mavericks',
    team_a_short: 'MM',
    team_a_color: '#2563eb',
    team_b: 'Bengaluru Blazers',
    team_b_short: 'BB',
    team_b_color: '#dc2626',
    toss_text: 'Mumbai Mavericks won the toss and elected to bat first',
    auto_simulate: 1,
    team_a_players: [
      { name: 'R. Sharma', role: 'BAT' },
      { name: 'I. Kishan', role: 'WK' },
      { name: 'S. Yadav', role: 'BAT' },
      { name: 'T. Varma', role: 'BAT' },
      { name: 'H. Pandya', role: 'AR' },
      { name: 'T. David', role: 'BAT' },
      { name: 'R. Chahar', role: 'BOWL' },
      { name: 'J. Bumrah', role: 'BOWL' },
      { name: 'T. Boult', role: 'BOWL' },
      { name: 'P. Chawla', role: 'BOWL' },
      { name: 'A. Madhwal', role: 'BOWL' },
    ],
    team_b_players: [
      { name: 'V. Kohli', role: 'BAT' },
      { name: 'F. du Plessis', role: 'BAT' },
      { name: 'R. Patidar', role: 'BAT' },
      { name: 'G. Maxwell', role: 'AR' },
      { name: 'C. Green', role: 'AR' },
      { name: 'D. Karthik', role: 'WK' },
      { name: 'K. Sharma', role: 'BOWL' },
      { name: 'M. Siraj', role: 'BOWL' },
      { name: 'Y. Dayal', role: 'BOWL' },
      { name: 'L. Ferguson', role: 'BOWL' },
      { name: 'A. Deep', role: 'BOWL' },
    ],
  },
  {
    id: 'ind-aus',
    title: 'India vs Australia · 3rd T20I',
    short_title: 'IND vs AUS · T20I',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    format: 'T20I',
    max_overs: 20,
    max_wickets: 10,
    team_a: 'India',
    team_a_short: 'IND',
    team_a_color: '#0284c7',
    team_b: 'Australia',
    team_b_short: 'AUS',
    team_b_color: '#eab308',
    toss_text: 'Australia won the toss and elected to bowl first',
    auto_simulate: 0,
    team_a_players: [
      { name: 'Y. Jaiswal', role: 'BAT' },
      { name: 'S. Gill', role: 'BAT' },
      { name: 'S. Yadav', role: 'BAT' },
      { name: 'R. Pant', role: 'WK' },
      { name: 'H. Pandya', role: 'AR' },
      { name: 'R. Singh', role: 'BAT' },
      { name: 'A. Patel', role: 'AR' },
      { name: 'K. Yadav', role: 'BOWL' },
      { name: 'A. Singh', role: 'BOWL' },
      { name: 'J. Bumrah', role: 'BOWL' },
      { name: 'M. Shami', role: 'BOWL' },
    ],
    team_b_players: [
      { name: 'T. Head', role: 'BAT' },
      { name: 'M. Marsh', role: 'AR' },
      { name: 'S. Smith', role: 'BAT' },
      { name: 'G. Maxwell', role: 'AR' },
      { name: 'M. Stoinis', role: 'AR' },
      { name: 'T. David', role: 'BAT' },
      { name: 'J. Inglis', role: 'WK' },
      { name: 'P. Cummins', role: 'BOWL' },
      { name: 'M. Starc', role: 'BOWL' },
      { name: 'A. Zampa', role: 'BOWL' },
      { name: 'J. Hazlewood', role: 'BOWL' },
    ],
  },
];

export function createDatabase(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(schemaSql);
  seedDatabase(db);
  return db;
}

export function seedDatabase(db) {
  const now = new Date().toISOString();

  // Seed admin user (never downgrade an existing admin)
  const existingAdmin = db.prepare('SELECT id, role FROM users WHERE email = ?').get(config.admin.email);
  if (!existingAdmin) {
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, 'admin', ?)`
    ).run(
      crypto.randomUUID(),
      config.admin.email,
      config.admin.name,
      hashPassword(config.admin.password),
      now
    );
  }

  // Seed matches
  const insertMatch = db.prepare(
    `INSERT OR IGNORE INTO matches (
      id, title, short_title, venue, format, max_overs, max_wickets,
      team_a, team_a_short, team_a_color, team_b, team_b_short, team_b_color,
      toss_text, team_a_players, team_b_players, status, current_cycle,
      current_innings, last_seq, auto_simulate, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', 1, 1, 0, ?, ?, ?)`
  );

  for (const m of SEED_MATCHES) {
    insertMatch.run(
      m.id,
      m.title,
      m.short_title,
      m.venue,
      m.format,
      m.max_overs,
      m.max_wickets,
      m.team_a,
      m.team_a_short,
      m.team_a_color,
      m.team_b,
      m.team_b_short,
      m.team_b_color,
      m.toss_text,
      JSON.stringify(m.team_a_players),
      JSON.stringify(m.team_b_players),
      m.auto_simulate,
      now,
      now
    );
  }
}

export function parseMatchRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    shortTitle: row.short_title,
    venue: row.venue,
    format: row.format,
    maxOvers: row.max_overs,
    maxWickets: row.max_wickets,
    teamA: row.team_a,
    teamAShort: row.team_a_short,
    teamAColor: row.team_a_color,
    teamB: row.team_b,
    teamBShort: row.team_b_short,
    teamBColor: row.team_b_color,
    tossText: row.toss_text,
    teamAPlayers: JSON.parse(row.team_a_players),
    teamBPlayers: JSON.parse(row.team_b_players),
    status: row.status,
    currentCycle: row.current_cycle,
    currentInnings: row.current_innings,
    lastSeq: row.last_seq,
    resultText: row.result_text || null,
    autoSimulate: Boolean(row.auto_simulate),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
