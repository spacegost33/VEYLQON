import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const parser=require('@babel/parser');
const traverse=require('@babel/traverse').default;
const layouts=new Set(['View','SafeAreaView','SafeAreaProvider','Pressable','ScrollView','KeyboardAvoidingView','Modal','ImageBackground','ElasticScroll','Animated.View','Animated.ScrollView','TouchableOpacity','FlatList','Fragment']);
// Babel preserves a single space between JSX expressions on the same line.
// React Native's text host rejects raw text outside a native <Text>.
function isRenderedText(value){
 return value.split(/\r\n|\n|\r/).some((line,i,all)=>{
  line=line.replace(/\t/g,' ');
  if(i!==0)line=line.replace(/^ +/,'');
  if(i!==all.length-1)line=line.replace(/ +$/,'');
  return line.length>0;
 });
}
function invalidText(source,file){
 const violations=[];
 const ast=parser.parse(source,{sourceType:'module',plugins:['jsx']});
 traverse(ast,{JSXText(path){
  const node=path.parent.openingElement?.name;
  const tag=node?.name||(node?.type==='JSXMemberExpression'?node.object.name+'.'+node.property.name:'Fragment');
  if(layouts.has(tag)&&isRenderedText(path.node.value))violations.push(file+':'+path.node.loc.start.line+' ('+tag+')');
 }});
 return violations;
}
test('native layout scanner catches inline spaces, even through a fragment',()=>{
 assert.equal(invalidText('<View>{left} {right}</View>','fixture').length,1);
 assert.equal(invalidText('<View><>{left} {right}</></View>','fixture').length,1);
 assert.equal(invalidText('<View>\n  {left}\n  {right}\n</View>','fixture').length,0);
 assert.equal(invalidText('<View><Text>Real spaces are fine.</Text></View>','fixture').length,0);
});
test('all Fitvyn screens contain no raw JSX text in native layouts',()=>{
 const root=new URL('../',import.meta.url);
 const files=['App.js',...readdirSync(new URL('src/',root)).filter(n=>n.endsWith('.js')).map(n=>'src/'+n)];
 const violations=files.flatMap(f=>invalidText(readFileSync(new URL(f,root),'utf8'),f));
 assert.deepEqual(violations,[],violations.join('\n'));
});
