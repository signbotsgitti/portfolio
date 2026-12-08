// Datenbank-Schnittstelle (pf_setup / pf_put / pf_get) auf PGlite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { freshDb, rpc, SCHEMA } from "./_pg.mjs";

const T1 = "a".repeat(64), T2 = "b".repeat(64);
const BLOB = "v1." + Buffer.from("x".repeat(60)).toString("base64");
const fails = (p, status) => assert.rejects(p, (e) => { assert.equal(e.status, status, e.message); return true; });

test("ohne Einrichtung: Lesen und Schreiben abgelehnt (412)", async () => {
  const db = await freshDb();
  await fails(rpc(db, "pf_get", { p_token: T1, p_slot: "stand" }), 412);
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB }), 412);
});

test("Einrichten: erster Token gilt, derselbe erneut ist ok, ein anderer wird abgelehnt", async () => {
  const db = await freshDb();
  assert.deepEqual(await rpc(db, "pf_setup", { p_token: T1 }), { ok: true });
  assert.deepEqual(await rpc(db, "pf_setup", { p_token: T1 }), { ok: true });
  await fails(rpc(db, "pf_setup", { p_token: T2 }), 403);
  await fails(rpc(db, "pf_setup", { p_token: "kurz" }), 400);
  const row = (await db.query("select token_hash from public.pf_access")).rows;
  assert.equal(row.length, 1);
  assert.notEqual(row[0].token_hash, T1, "gespeichert wird nur der Hash");
  assert.match(row[0].token_hash, /^[0-9a-f]{64}$/);
});

test("Schreiben und Lesen, Zähler steigt, falscher Token 401", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  assert.deepEqual(await rpc(db, "pf_get", { p_token: T1, p_slot: "stand" }), { rev: 0, data: null });
  const a = await rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB });
  assert.equal(a.rev, 1);
  const b = await rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB + "AAAA" });
  assert.equal(b.rev, 2);
  const g = await rpc(db, "pf_get", { p_token: T1, p_slot: "stand" });
  assert.equal(g.rev, 2); assert.equal(g.data, BLOB + "AAAA"); assert.ok(g.updated_at);
  await fails(rpc(db, "pf_get", { p_token: T2, p_slot: "stand" }), 401);
  await fails(rpc(db, "pf_put", { p_token: T2, p_slot: "stand", p_data: BLOB }), 401);
  await fails(rpc(db, "pf_get", { p_token: null, p_slot: "stand" }), 401);
});

test("bekannter Stand: nur 'unchanged' statt der Daten", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  await rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB });
  const g = await rpc(db, "pf_get", { p_token: T1, p_slot: "stand", p_known_rev: 1 });
  assert.equal(g.unchanged, true); assert.equal(g.data, undefined); assert.equal(g.rev, 1);
  const h = await rpc(db, "pf_get", { p_token: T1, p_slot: "stand", p_known_rev: 0 });
  assert.equal(h.data, BLOB);
});

test("Konfliktprüfung über p_rev (409), Fächer getrennt", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  assert.equal((await rpc(db, "pf_put", { p_token: T1, p_slot: "plan", p_data: BLOB, p_rev: 0 })).rev, 1);
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "plan", p_data: BLOB, p_rev: 0 }), 409);
  assert.equal((await rpc(db, "pf_put", { p_token: T1, p_slot: "plan", p_data: BLOB, p_rev: 1 })).rev, 2);
  assert.deepEqual(await rpc(db, "pf_get", { p_token: T1, p_slot: "stand" }), { rev: 0, data: null });
});

test("Eingaben: nur verschlüsselte Blobs, gültige Fachnamen, Größenlimit", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: '{"klartext":1}' }), 400);
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: "" }), 400);
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "Stand!", p_data: BLOB }), 400);
  await fails(rpc(db, "pf_get", { p_token: T1, p_slot: "../x" }), 400);
  await fails(rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: "v1." + "A".repeat(4000000) }), 413);
});

test("Rechte: anon darf nur die drei Funktionen, nie die Tabellen", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  await rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB });
  await db.exec("set role anon");
  try {
    await assert.rejects(db.query("select * from public.pf_store"), /permission denied/);
    await assert.rejects(db.query("select * from public.pf_access"), /permission denied/);
    await assert.rejects(db.query("select public.pf_check($1)", [T1]), /permission denied/);
    await assert.rejects(db.query("select public.pf_hash($1)", [T1]), /permission denied/);
    const g = (await db.query("select public.pf_get($1, 'stand') as r", [T1])).rows[0].r;
    assert.equal(g.data, BLOB);
  } finally { await db.exec("reset role"); }
});

test("Skript ist mehrfach ausführbar und lässt Daten stehen", async () => {
  const db = await freshDb();
  await rpc(db, "pf_setup", { p_token: T1 });
  await rpc(db, "pf_put", { p_token: T1, p_slot: "stand", p_data: BLOB });
  await db.exec(readFileSync(SCHEMA, "utf8"));
  assert.equal((await rpc(db, "pf_get", { p_token: T1, p_slot: "stand" })).data, BLOB);
});
