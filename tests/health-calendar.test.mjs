import test from 'node:test';import assert from 'node:assert/strict';
import {validateCalendarEvent,overlaps} from '../server/products/health/calendar.js';
const valid={title:'Easy run',date:'2026-12-19',start:'07:00',end:'08:00',sport:'Run'};
test('calendar validates normal session and defaults repeat',()=>{const p=validateCalendarEvent(valid);assert.equal(p.repeat,'None');assert.equal(p.title,'Easy run')});
test('calendar rejects malformed dates and inverted times',()=>{for(const bad of [{date:'2026-02-30'},{start:'25:00'},{end:'06:00'},{sport:'Teleport'},{title:' '}])assert.throws(()=>validateCalendarEvent({...valid,...bad}))});
test('calendar conflicts only for overlapping times on same date',()=>{assert.equal(overlaps(valid,{...valid,start:'07:30',end:'08:30'}),true);assert.equal(overlaps(valid,{...valid,start:'08:00',end:'09:00'}),false);assert.equal(overlaps(valid,{...valid,date:'2026-12-20'}),false)});
