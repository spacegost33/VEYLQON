import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../web/mentorslate/',import.meta.url);
const hashes={
'app.png':'8b57f533691919ea0f89ad97f02647cd4c6689215f0912bd7cd5086e5f7d58be',
'app.svg':'226cc1dbb0b5350309810036634b200a41efae924a0024847df083446d8b73f9',
'favicon.ico':'7d3721a36e54ee9dd4c22817e1ad5ea1c201239dc78265904ba584ea538ad021',
'favicon.png':'8a0bf3cf00b0ecd92e6bd371dec722b83ade927b4f8fd6e570f442d86dc8a4fd',
'favicon.svg':'500580fe0d91c7d252538e772255210f11590f9748f0f8a9f5dd44e45606ac4e',
'logo-dark.svg':'1167f62ccbc7599a6e2e374f19a51244592dbc92cafdeead080fa51589e16101',
'logo-light.svg':'2f71d4d555ded0e00e070e427c0ccc9a5e002e8a89b90b9c5fa6960109ff91a2',
'symbol.svg':'e76d76f60755fa9991b4a594394a9bb0ccea4406b60c46c9a766a9e03e88326c',
'trainer.png':'9eeedd324a87d24e75be0bc72ac9fe554ae5af16810bd438146cf822f8c457f1',
'trainer.svg':'9a8c90273e6023ca75d32e2428ed600a02f37e4f740c68667dff4b6d35bc3dcd'
};
test('MentorSlate approved Aperture assets and all original screen tabs',()=>{
 for(const [name,want] of Object.entries(hashes)) assert.equal(createHash('sha256').update(readFileSync(new URL('brand/'+name,root))).digest('hex'),want,name);
 const screens=readdirSync(new URL('s/',root)).filter(x=>x.endsWith('.html'));
 assert.equal(screens.length,244);
 for(const name of screens){
  const html=readFileSync(new URL('s/'+name,root),'utf8');
  assert.match(html,/href="\/mentorslate\/brand\/favicon\.svg"/,name);
  assert.doesNotMatch(html,/\b(?:Skilqon|SKILQON)\b|https:\/\/skilqon\.veylqon\.pages\.dev/,name);
 }
 const manifest=JSON.parse(readFileSync(new URL('app.webmanifest',root)));
 assert.equal(manifest.name,'MentorSlate by VEYLQON');
});
