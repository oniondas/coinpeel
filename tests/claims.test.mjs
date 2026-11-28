import { test } from 'node:test'; import assert from 'node:assert/strict';
import { parseClaims } from '../js/claims.js';
test('Hindi trap sentence', () => {
  const c = parseClaims('यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये');
  assert.equal(c.category, 'scarf'); assert.equal(c.material, 'silk'); assert.equal(c.material_pure, true);
  assert.equal(c.size, 'XL'); assert.equal(c.colour, 'red'); assert.equal(c.price, 450); assert.deepEqual(c.dims_cm, [200]); assert.equal(c.lang, 'hi');
});
test('English kurta', () => {
  const c = parseClaims('Indigo cotton kurta, size L, 3 pieces, Rs 699');
  assert.equal(c.category, 'kurta'); assert.equal(c.material, 'cotton'); assert.equal(c.material_pure, false); assert.equal(c.size, 'L');
  assert.equal(c.colour, 'blue'); assert.equal(c.price, 699); assert.equal(c.stock, 3);
});
test('Hinglish with word numbers', () => {
  const c = parseClaims('pure cotton t-shirt hai, medium size, kala rang, paanch sau rupaye');
  assert.equal(c.category, 'tshirt'); assert.equal(c.size, 'M'); assert.equal(c.colour, 'black'); assert.equal(c.price, 500);
});
test('dimensions by', () => {
  const c = parseClaims('Hardcover book, 24 by 16 cm, ₹350');
  assert.deepEqual(c.dims_cm, [24, 16]); assert.equal(c.price, 350); assert.equal(c.category, 'book');
});
test('xxl is not xl', () => { assert.equal(parseClaims('shirt size XXL').size, 'XXL'); });
test('blend', () => { const c = parseClaims('cotton blend kurta'); assert.equal(c.material_pure, false); assert.equal(c.material_blend, true); });
test('Bengali', () => { const c = parseClaims('খাঁটি সিল্ক শাড়ি, লাল, ১২০০ টাকা'); assert.equal(c.category, 'saree'); assert.equal(c.material, 'silk'); assert.equal(c.colour, 'red'); });
