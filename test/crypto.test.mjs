// Schlüssel und Verschlüsselung. Die festen Prüfwerte stammen aus dem Surface-Programm (Java, Klasse Krypto):
// stimmen sie hier, verstehen sich beide Seiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeKennwort, isKennwort, formatKennwort, masterFromKennwort, keysFromMaster, encrypt, decrypt, toB64, fromB64, ALPHABET } from "../public/lib/crypto.js";

const KW = "0123456789ABCDEFGHJK";
const JAVA_MASTER = "09063fd623f02a71513550adb4b26f9423a080ec95a592bdde93c14c0fe9fed9";
const JAVA_TOKEN = "6cc1c493ad863d9b3074676e9858fde74a758a7b65a750af207235c23ebe3308";
const JAVA_BLOB = "v1.13lbkPm2EUx3lPDvpikWhf9irdUTZPsciN+mvb7bEmhiHYI+rB1XNMqcvZN46S2yoXAwpUC+gkjd84Zt3Ui9Qskbi+HEHQr+";
const JAVA_TEXT = '{"gruß":"Grüße € 1.234,56","n":[1,2,3]}';
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

test("Kennwort: Eingabe vereinheitlichen, prüfen, gruppieren", () => {
  assert.equal(normalizeKennwort(" 0123-4567 89ab_cdef.ghjk "), KW);
  assert.equal(normalizeKennwort("oO-iI-lL"), "001111");
  assert.equal(isKennwort(KW), true);
  assert.equal(isKennwort(KW.slice(1)), false, "zu kurz");
  assert.equal(isKennwort("U" + KW.slice(1)), false, "U kommt im Alphabet nicht vor");
  assert.equal(isKennwort(null), false);
  assert.equal(formatKennwort(KW), "0123-4567-89AB-CDEF-GHJK");
  assert.equal(formatKennwort("01234"), "0123-4");
  assert.equal(ALPHABET.length, 32);
});

test("Ableitung stimmt mit dem Surface-Programm überein (master und Token)", async () => {
  const master = await masterFromKennwort(KW);
  assert.equal(hex(master), JAVA_MASTER);
  const { token } = await keysFromMaster(master);
  assert.equal(token, JAVA_TOKEN);
});

test("vom Surface-Programm verschlüsselter Text wird gelesen", async () => {
  const { aes } = await keysFromMaster(await masterFromKennwort(KW));
  assert.equal(await decrypt(aes, "stand", JAVA_BLOB), JAVA_TEXT);
});

test("Hin und zurück; jedes Mal anderes Chiffrat", async () => {
  const { aes } = await keysFromMaster(await masterFromKennwort(KW, 1000));
  const text = JSON.stringify({ a: "ä€", liste: Array.from({ length: 5000 }, (_, i) => i) });
  const b1 = await encrypt(aes, "plan", text), b2 = await encrypt(aes, "plan", text);
  assert.match(b1, /^v1\.[A-Za-z0-9+/]+=*$/);
  assert.notEqual(b1, b2);
  assert.equal(await decrypt(aes, "plan", b1), text);
  assert.equal(await decrypt(aes, "plan", b2), text);
});

test("falsches Fach, falsches Kennwort, veränderte Daten: Lesen scheitert", async () => {
  const a = await keysFromMaster(await masterFromKennwort(KW, 1000));
  const b = await keysFromMaster(await masterFromKennwort("1" + KW.slice(1), 1000));
  assert.notEqual(a.token, b.token);
  const blob = await encrypt(a.aes, "stand", "geheim");
  await assert.rejects(decrypt(a.aes, "plan", blob));
  await assert.rejects(decrypt(b.aes, "stand", blob));
  const raw = fromB64(blob.slice(3)); raw[raw.length - 1] ^= 1;
  await assert.rejects(decrypt(a.aes, "stand", "v1." + toB64(raw)));
  await assert.rejects(decrypt(a.aes, "stand", "v2." + blob.slice(3)), /Datenformat/);
  await assert.rejects(decrypt(a.aes, "stand", "v1.AAAA"), /unvollständig/);
});

test("Base64 hin und zurück, auch große Mengen", () => {
  const big = new Uint8Array(200000).map((_, i) => (i * 31) % 256);
  assert.deepEqual(fromB64(toB64(big)), big);
});
