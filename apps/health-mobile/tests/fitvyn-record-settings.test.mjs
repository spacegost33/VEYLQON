import test from 'node:test';
import assert from 'node:assert/strict';
import {recordSettings,recentPace,DEFAULT_RECORD_SETTINGS} from '../src/fitvyn-record-settings.mjs';
test('recorder preferences are bounded and can merge existing supported values',()=>{
 const def=recordSettings();assert.deepEqual(def.metrics,DEFAULT_RECORD_SETTINGS.metrics);
 const next=recordSettings({autoPause:true,countdown:5,metrics:['Elapsed Time','Current Pace','Elevation']},def);
 assert.equal(next.autoPause,true);assert.equal(recordSettings({countdown:0},next).metrics[1],'Current Pace');
 for(const o of [{countdown:100},{autoPause:'true'},{metrics:[]},{metrics:['Elapsed Time','Heart Rate']},{metrics:['Distance']},{metrics:['Elapsed Time','Distance','Distance']},{settings:'x'}])assert.throws(()=>recordSettings(o));
});
test('recent GPS pace uses only contiguous fresh measured points, no synthetic values',()=>{
 const first={lat:12,lon:77,time:10000},last={lat:12,lon:77.0002,time:20000};
 assert.match(recentPace([first,last],21000),/^\d+:\d{2} \/km$/);
 assert.equal(recentPace([first,last],40001),'—');
 assert.equal(recentPace([first,{...last,segment:true}],21000),'—');
 assert.equal(recentPace([first,last],21000,{running:true,paused:true}),'—');
 assert.equal(recentPace([first,last],21000,{running:false}),'—');
});
