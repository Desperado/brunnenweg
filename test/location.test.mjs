import assert from 'node:assert/strict';
import test from 'node:test';
import { nearestSpot } from '../location.mjs';

test('a precise position selects the observed section of the route', () => {
  for (const [latitude, longitude, expected] of [
    [52.547889, 13.394443, 'path'],    // The waste site marked on the initiative's aerial.
    [52.547934, 13.395280, 'path'],    // The eastern end of the same path.
    [52.548084, 13.393660, 'bridge']   // The ground-level crossing below the bridge.
  ]) {
    assert.equal(nearestSpot({ latitude, longitude, accuracy: 6 }), expected);
  }
});

test('an ordinary phone fix on the route still selects the spot', () => {
  // Typical outdoor accuracy in a built-up street, and worse beneath the bridge.
  assert.equal(nearestSpot({ latitude: 52.547889, longitude: 13.394443, accuracy: 20 }), 'path');
  assert.equal(nearestSpot({ latitude: 52.547934, longitude: 13.395280, accuracy: 28 }), 'path');
  assert.equal(nearestSpot({ latitude: 52.548084, longitude: 13.393660, accuracy: 20 }), 'bridge');
});

test('a fix coarser than the corridor, or outside it, never selects a spot', () => {
  assert.equal(nearestSpot({ latitude: 52.547934, longitude: 13.395280, accuracy: 29 }), 'uncertain');
  // The street entrance again, now with a fix too vague to call it outside.
  assert.equal(nearestSpot({ latitude: 52.547539, longitude: 13.394669, accuracy: 15 }), 'uncertain');
});

test('overlapping or approximate positions leave the choice to the resident', () => {
  assert.equal(nearestSpot({ latitude: 52.547976, longitude: 13.393994, accuracy: 6 }), 'uncertain');
  assert.equal(nearestSpot({ latitude: 52.548084, longitude: 13.393660, accuracy: 150 }), 'uncertain');
  assert.equal(nearestSpot({ latitude: 52.547889, longitude: 13.394443, accuracy: Infinity }), 'uncertain');
});

test('the street entrance and distant observations are outside both mapped areas', () => {
  assert.equal(nearestSpot({ latitude: 52.547539, longitude: 13.394669, accuracy: 4 }), 'outside');
  assert.equal(nearestSpot({ latitude: 52.5219, longitude: 13.4132, accuracy: 20 }), 'outside');
});
