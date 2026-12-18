import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrackXml} from '../server/products/health/imports.js';
const gpx='<gpx><trkpt lat="12" lon="77"><time>2026-01-01T00:00:00Z</time></trkpt><trkpt lat="12.1" lon="77.1"><time>2026-01-01T00:01:00Z</time></trkpt></gpx>';
const tcx='<TrainingCenterDatabase><Trackpoint><Time>2026-01-01T00:00:00Z</Time><Position><LatitudeDegrees>12</LatitudeDegrees><LongitudeDegrees>77</LongitudeDegrees></Position></Trackpoint><Trackpoint><Time>2026-01-01T00:01:00Z</Time><Position><LatitudeDegrees>12.1</LatitudeDegrees><LongitudeDegrees>77.1</LongitudeDegrees></Position></Trackpoint></TrainingCenterDatabase>';
test('GPX preview extracts track metadata without verification',()=>{const x=parseTrackXml(gpx);assert.equal(x.format,'GPX');assert.equal(x.points,2);assert.equal(x.elapsedSeconds,60)});
test('TCX preview extracts timed trackpoints',()=>{const x=parseTrackXml(tcx);assert.equal(x.format,'TCX');assert.equal(x.points,2)});
test('reject external XML declarations and unsupported files',()=>{assert.throws(()=>parseTrackXml('<!DOCTYPE foo><gpx>'+gpx+'</gpx>'));assert.throws(()=>parseTrackXml('<html><body>not a track</body></html>'))});
test('reject backwards timestamps',()=>{assert.throws(()=>parseTrackXml(gpx.replace('00:01:00Z','00:00:00Z').replace('00:00:00Z</time></trkpt><trkpt','00:02:00Z</time></trkpt><trkpt')))});
