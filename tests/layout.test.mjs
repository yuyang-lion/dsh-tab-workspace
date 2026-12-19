import test from 'node:test';
import assert from 'node:assert/strict';
import { findContentColumn, frameOfBar } from '../src/layout.js';

test('findContentColumn prefers the parent of the DSH data-global-panel marker', () => {
  const center = { name: 'center' };
  const panel = { parentElement: center };
  const frame = { children: [], querySelector(selector) { return selector === '[data-global-panel]' ? panel : null; } };
  const anchor = { closest() { return null; } };
  assert.equal(findContentColumn(frame, anchor), center);
});

test('findContentColumn falls back to the second grid column and excludes the bar', () => {
  const view = {
    getComputedStyle(element) {
      return element.__style || {};
    }
  };
  const sidebar = { __style: { gridColumnStart: '1', gridRowStart: '1' } };
  const center = { __style: { gridColumnStart: '2', gridRowStart: '1' } };
  const overlay = { __style: { gridColumnStart: 'auto', gridRowStart: 'auto' } };
  const frame = { children: [sidebar, center, overlay], ownerDocument: { defaultView: view }, querySelector() { return null; } };
  assert.equal(findContentColumn(frame, overlay), center);
});

test('findContentColumn returns null for missing frame or missing column instead of guessing', () => {
  assert.equal(findContentColumn(null, null), null);
  const view = { getComputedStyle() { return { gridColumnStart: '1', gridRowStart: '1' }; } };
  const frame = { children: [], ownerDocument: { defaultView: view }, querySelector() { return null; } };
  assert.equal(findContentColumn(frame, null), null);
});

test('frameOfBar resolves the frame from the DSH shell overlay ancestor', () => {
  const frame = { id: 'frame' };
  const overlay = { parentElement: frame };
  const bar = { closest(selector) { return selector === '[data-shell-overlay]' ? overlay : null; } };
  assert.equal(frameOfBar(bar), frame);
  assert.equal(frameOfBar(null), null);
  assert.equal(frameOfBar({ closest() { return null; } }), null);
});
