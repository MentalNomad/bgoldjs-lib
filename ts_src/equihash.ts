/**
 * Compact verifier-only port of BTCGPU Core's Equihash validation algorithm.
 * Source reference: BTCGPU Core commit 4ca55feaad7958d24593f0980aca20784eb54ebc,
 * src/crypto/btg_equihash.cpp and src/crypto/btg_equihash.h. Copyright (c) 2016
 * Jack Grigg and The Zcash developers; Copyright (c) 2017-2018 The Bitcoin Gold
 * developers. Distributed under the MIT license; see the project's LICENSE.
 *
 * This uses @noble/hashes only for BLAKE2b. It is deliberately verifier-only.
 */
import { blake2b } from '@noble/hashes/blake2b';
import * as tools from 'uint8array-tools';

export interface EquihashParameters {
  n: number;
  k: number;
  person: 'ZcashPoW' | 'BgoldPoW';
}

export function verifyEquihash(
  header: Uint8Array,
  solution: Uint8Array,
  params: EquihashParameters,
): boolean {
  const { n, k, person } = params;
  if (
    header.length !== 140 ||
    !Number.isInteger(n) ||
    !Number.isInteger(k) ||
    n < 8 ||
    n > 256 ||
    n % 8 !== 0 ||
    k < 1 ||
    k > 9
  )
    return false;
  const collisionBits = n / (k + 1);
  if (!Number.isInteger(collisionBits) || collisionBits < 1) return false;
  const collisionBytes = Math.ceil(collisionBits / 8);
  const hashLength = (k + 1) * collisionBytes;
  const indicesPerHash = Math.floor(512 / n);
  const hashOutputLength = indicesPerHash * (n / 8);
  const solutionLength = ((1 << k) * (collisionBits + 1)) / 8;
  if (!Number.isInteger(solutionLength) || solution.length !== solutionLength)
    return false;

  const indices = decodeIndices(solution, collisionBits + 1, 1 << k);
  if (!indices) return false;
  const personalization = new Uint8Array(16);
  personalization.set(new TextEncoder().encode(person), 0);
  tools.writeUInt32(personalization, 8, n, 'LE');
  tools.writeUInt32(personalization, 12, k, 'LE');
  const digestOptions = { dkLen: hashOutputLength, personalization };
  const digestCache = new Map<number, Uint8Array>();
  let rows: Row[] = [];
  for (const index of indices) {
    const group = Math.floor(index / indicesPerHash);
    let digest = digestCache.get(group);
    if (!digest) {
      const input = new Uint8Array(144);
      input.set(header);
      tools.writeUInt32(input, 140, group, 'LE');
      digest = blake2b(input, digestOptions);
      digestCache.set(group, digest);
    }
    const slot = index % indicesPerHash;
    const chunk = digest.slice(slot * (n / 8), (slot + 1) * (n / 8));
    rows.push({
      hash: expandArray(chunk, hashLength, collisionBits),
      indices: [index],
    });
  }

  let remainingHashLength = hashLength;
  for (let round = 0; round < k; round++) {
    if (rows.length % 2 !== 0) return false;
    const next: Row[] = [];
    for (let i = 0; i < rows.length; i += 2) {
      const left = rows[i];
      const right = rows[i + 1];
      if (!equalPrefix(left.hash, right.hash, collisionBytes)) return false;
      if (lexicographicCompare(left.indices, right.indices) > 0) return false;
      if (intersects(left.indices, right.indices)) return false;
      const hash = new Uint8Array(remainingHashLength - collisionBytes);
      for (let j = collisionBytes; j < remainingHashLength; j++)
        hash[j - collisionBytes] = left.hash[j] ^ right.hash[j];
      next.push({ hash, indices: left.indices.concat(right.indices) });
    }
    rows = next;
    remainingHashLength -= collisionBytes;
  }
  return rows.length === 1 && rows[0].hash.every(byte => byte === 0);
}

interface Row {
  hash: Uint8Array;
  indices: number[];
}

function decodeIndices(
  input: Uint8Array,
  bitLength: number,
  count: number,
): number[] | undefined {
  if (input.length * 8 !== count * bitLength) return undefined;
  const result: number[] = [];
  let bit = 0;
  for (let i = 0; i < count; i++) {
    let value = 0;
    for (let j = 0; j < bitLength; j++, bit++)
      value = value * 2 + ((input[bit >>> 3] >>> (7 - (bit & 7))) & 1);
    result.push(value);
  }
  return result;
}

function expandArray(
  input: Uint8Array,
  outputLength: number,
  bitLength: number,
): Uint8Array {
  const width = Math.ceil(bitLength / 8);
  if ((8 * width * input.length) % bitLength !== 0)
    throw new Error('Invalid Equihash expansion size');
  const expandedLength = (8 * width * input.length) / bitLength;
  if (!Number.isInteger(expandedLength) || outputLength !== expandedLength)
    throw new Error('Invalid Equihash expansion length');
  const out = new Uint8Array(outputLength);
  let acc = 0;
  let accBits = 0;
  let offset = 0;
  const mask = (1 << bitLength) - 1;
  for (const byte of input) {
    acc = (acc * 256 + byte) >>> 0;
    accBits += 8;
    if (accBits < bitLength) continue;
    accBits -= bitLength;
    const value = (acc >>> accBits) & mask;
    for (let j = width - 1; j >= 0; j--)
      out[offset + j] = (value >>> (8 * (width - 1 - j))) & 0xff;
    offset += width;
  }
  return out;
}

function equalPrefix(a: Uint8Array, b: Uint8Array, length: number): boolean {
  for (let i = 0; i < length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function lexicographicCompare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++)
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

function intersects(a: number[], b: number[]): boolean {
  const values = new Set(a);
  return b.some(value => values.has(value));
}
